import ExpoModulesCore
import QuartzCore
import UIKit

/// Device trace harness. Off by default: none of this runs in a shipped app.
///
/// **The channel is a file written inside the app container, never a network stream.** An HTTP trace
/// dies with the Wi-Fi, and a trace that stops dead is a perfect imitation of a hang: both streams
/// cease on the same second and nothing tells them apart. The file survives losing the network and
/// survives a hung app, as long as every line is synchronised as it is written.
///
/// Every line carries a strictly increasing number, the wall clock and a monotonic clock: the number
/// makes the ordering unambiguous and lost writes visible, and the gap between the two clocks
/// reveals that the device went to sleep.
final class PipTrace {
  static let shared = PipTrace()

  private let queue = DispatchQueue(label: "expo.pip.trace")
  private let lock = NSLock()
  private let mediaStart = CACurrentMediaTime()
  private let clock: DateFormatter = {
    let formatter = DateFormatter()
    formatter.dateFormat = "HH:mm:ss.SSS"
    return formatter
  }()

  private var handle: FileHandle?
  private var seq: UInt64 = 0
  private var enabled = false
  private var taps = 0

  var path: String {
    FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)
      .first?.appendingPathComponent("trace.log").path ?? "—"
  }

  var isEnabled: Bool {
    lock.lock()
    defer { lock.unlock() }
    return enabled
  }

  func enable() {
    lock.lock()
    let alreadyOn = enabled
    if !alreadyOn {
      if !FileManager.default.fileExists(atPath: path) {
        FileManager.default.createFile(atPath: path, contents: nil)
      }
      handle = try? FileHandle(forWritingTo: URL(fileURLWithPath: path))
      handle?.seekToEndOfFile()
      enabled = handle != nil
    }
    let opened = enabled && !alreadyOn
    lock.unlock()

    if opened { logHeader() }
  }

  /// To be rewritten after every truncation: without it the trace loses device, OS and pid — that
  /// is, everything that ties a run to a machine.
  private func logHeader() {
    let device = UIDevice.current
    log("trace/open/pid=\(ProcessInfo.processInfo.processIdentifier)"
      + "/app=\(Bundle.main.bundleIdentifier ?? "?")"
      + "/os=\(device.systemVersion)/model=\(device.model)")
  }

  func disable() {
    log("trace/close")
    queue.sync {}
    lock.lock()
    enabled = false
    try? handle?.close()
    handle = nil
    lock.unlock()
  }

  func reset() {
    queue.sync {
      lock.lock()
      handle?.truncateFile(atOffset: 0)
      try? handle?.synchronize()
      seq = 0
      taps = 0
      lock.unlock()
    }
    logHeader()
  }

  func nextTap() -> Int {
    lock.lock()
    defer { lock.unlock() }
    taps += 1
    return taps
  }

  /// `origin` separates what the native side wrote from what the JS thread wrote. Both land in the
  /// same file, on the same clock: a JS marker carried by another channel would disappear at exactly
  /// the moment that channel gives out.
  func log(_ message: String, origin: String = "n") {
    guard isEnabled else { return }
    let wall = clock.string(from: Date())
    let mono = CACurrentMediaTime() - mediaStart

    queue.async { [weak self] in
      guard let self else { return }
      self.lock.lock()
      defer { self.lock.unlock() }
      guard let handle = self.handle else { return }
      self.seq += 1
      let line = String(format: "%06llu %@ %10.3f %@ %@\n", self.seq, wall, mono, origin, message)
      handle.write(Data(line.utf8))
      // A hang must not cost more than a single line of trace.
      try? handle.synchronize()
    }
  }
}

private func cpuSeconds() -> Double {
  var live = task_thread_times_info()
  var liveCount = mach_msg_type_number_t(
    MemoryLayout<task_thread_times_info>.size / MemoryLayout<natural_t>.size)
  let liveResult = withUnsafeMutablePointer(to: &live) {
    $0.withMemoryRebound(to: integer_t.self, capacity: Int(liveCount)) {
      task_info(mach_task_self_, task_flavor_t(TASK_THREAD_TIMES_INFO), $0, &liveCount)
    }
  }

  var dead = task_basic_info()
  var deadCount = mach_msg_type_number_t(
    MemoryLayout<task_basic_info>.size / MemoryLayout<natural_t>.size)
  let deadResult = withUnsafeMutablePointer(to: &dead) {
    $0.withMemoryRebound(to: integer_t.self, capacity: Int(deadCount)) {
      task_info(mach_task_self_, task_flavor_t(TASK_BASIC_INFO), $0, &deadCount)
    }
  }

  guard liveResult == KERN_SUCCESS, deadResult == KERN_SUCCESS else { return -1 }
  let seconds = { (t: time_value_t) in Double(t.seconds) + Double(t.microseconds) / 1_000_000 }
  return seconds(live.user_time) + seconds(live.system_time)
    + seconds(dead.user_time) + seconds(dead.system_time)
}

private func footprintMB() -> Double {
  var info = task_vm_info_data_t()
  var count = mach_msg_type_number_t(
    MemoryLayout<task_vm_info_data_t>.size / MemoryLayout<integer_t>.size)
  let result = withUnsafeMutablePointer(to: &info) {
    $0.withMemoryRebound(to: integer_t.self, capacity: Int(count)) {
      task_info(mach_task_self_, task_flavor_t(TASK_VM_INFO), $0, &count)
    }
  }
  guard result == KERN_SUCCESS else { return -1 }
  return Double(info.phys_footprint) / 1_048_576
}

private func thermalLabel() -> String {
  switch ProcessInfo.processInfo.thermalState {
  case .nominal: return "nominal"
  case .fair: return "fair"
  case .serious: return "serious"
  case .critical: return "critical"
  @unknown default: return "?"
  }
}

/// The harness's three instruments, independent by construction.
///
/// - the sampler lives on **its own queue**. Sitting on the main run loop it would be starved by the
///   very saturation it is meant to measure, and would fall silent while leaving a normal-looking
///   trace — a perfect false negative. An instrument does not contaminate its own measurement.
/// - the native tick lives on the **main run loop**: its silence says the main thread is blocked,
///   where the sampler would see nothing.
/// - the JS tick lives on the **JS thread** and comes from the TypeScript layer.
///
/// The analysis cross-checks all three. A silence from the sampler alone is the admission that the
/// instrument was starved; a silence from all three is a suspended process.
final class PipTraceSampler {
  static let shared = PipTraceSampler()

  private let queue = DispatchQueue(label: "expo.pip.sampler")
  private let lock = NSLock()
  private var timer: DispatchSourceTimer?
  private var displayLink: CADisplayLink?
  private var nativeTick: Timer?

  private var frames = 0
  private var sampleCount = 0
  private var tickCount = 0
  private var mainLag: Double = 0
  private var lastCPU = cpuSeconds()
  private var lastAt = CACurrentMediaTime()
  private var lastFrameAt = CACurrentMediaTime()
  private var environment = ""
  private var environmentAt = CACurrentMediaTime()

  func start() {
    guard timer == nil else { return }
    UIDevice.current.isBatteryMonitoringEnabled = true

    let link = CADisplayLink(target: self, selector: #selector(countFrame))
    link.add(to: .main, forMode: .common)
    displayLink = link

    // `.common` so the tick keeps going during a scroll: without it, its silence would say "main
    // thread blocked" where the user is merely scrolling.
    let tick = Timer(timeInterval: 1, repeats: true) { [weak self] _ in
      guard let self else { return }
      self.tickCount += 1
      PipTrace.shared.log("tick/\(self.tickCount)")
    }
    RunLoop.main.add(tick, forMode: .common)
    nativeTick = tick

    let sampler = DispatchSource.makeTimerSource(queue: queue)
    sampler.schedule(deadline: .now() + 1, repeating: 1)
    sampler.setEventHandler { [weak self] in self?.sample() }
    sampler.resume()
    timer = sampler
  }

  func stop() {
    timer?.cancel()
    timer = nil
    nativeTick?.invalidate()
    nativeTick = nil
    displayLink?.invalidate()
    displayLink = nil
  }

  @objc private func countFrame() {
    lock.lock()
    frames += 1
    lastFrameAt = CACurrentMediaTime()
    lock.unlock()
  }

  private func sample() {
    let now = CACurrentMediaTime()
    let cpu = cpuSeconds()
    let elapsed = now - lastAt
    let load = elapsed > 0 ? (cpu - lastCPU) / elapsed * 100 : 0

    lock.lock()
    sampleCount += 1
    let n = sampleCount
    let fps = elapsed > 0 ? Double(frames) / elapsed : 0
    let lag = mainLag
    let frameAge = now - lastFrameAt
    let snapshot = environment
    let snapshotAge = now - environmentAt
    frames = 0
    lock.unlock()

    PipTrace.shared.log(String(
      format: "s/n=%d/lag=%.0f/fps=%.1f/cpu=%.1f/cpuTotal=%.2f/mem=%.1f/therm=%@"
        + "/frameAge=%.1f/envAge=%.1f",
      n, lag * 1000, fps, load, cpu, footprintMB(), thermalLabel(),
      frameAge, snapshotAge) + snapshot)

    // A round trip to the main thread measures its saturation directly, where the frame count only
    // says what the system was willing to grant. It also carries the UIKit readings, which can only
    // be taken from there — `envAge` says whether they have gone stale.
    let sentAt = CACurrentMediaTime()
    DispatchQueue.main.async { [weak self] in
      guard let self else { return }
      let delay = CACurrentMediaTime() - sentAt
      let readings = Self.mainThreadSnapshot()
      self.lock.lock()
      self.mainLag = delay
      self.environment = readings
      self.environmentAt = CACurrentMediaTime()
      self.lock.unlock()
    }

    lastCPU = cpu
    lastAt = now
  }

  /// Anchor and environment readings, available from the main thread only.
  ///
  /// The anchor is read **on every sample** and not once at arming time: the operator's gesture must
  /// not be able to move the variable being measured, and two runs have already measured "off
  /// screen" while believing they measured "on screen" for want of this continuous reading.
  private static func mainThreadSnapshot() -> String {
    let app = UIApplication.shared
    let scene = app.connectedScenes.compactMap { $0 as? UIWindowScene }.first
    let environment = String(
      format: "/bright=%.2f/scene=%d/pdata=%d/lpm=%d/batt=%.0f",
      scene?.screen.brightness ?? -1,
      scene?.activationState.rawValue ?? -1,
      app.isProtectedDataAvailable ? 1 : 0,
      ProcessInfo.processInfo.isLowPowerModeEnabled ? 1 : 0,
      UIDevice.current.batteryLevel * 100)

    guard let anchor = ExpoPictureInPictureView.current else { return environment + "/awin=-1" }
    guard let window = anchor.window else { return environment + "/awin=0" }
    let rect = window.convert(anchor.bounds, from: anchor)
    return environment + String(
      format: "/awin=1/avis=%d/ahid=%d/aalpha=%.2f/aw=%.0f/ah=%.0f",
      window.bounds.intersects(rect) ? 1 : 0,
      anchor.isHidden ? 1 : 0, anchor.alpha, rect.width, rect.height)
  }
}
