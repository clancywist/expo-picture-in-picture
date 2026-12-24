import AVKit
import ExpoModulesCore
import UIKit

/// Holds the projected view inside the window. The view arrives while the bounds are still zero, so
/// its geometry is set on every layout pass rather than on insertion.
final class PipProjectionHost: UIView {
  /// The view's size in the app. Its children keep the frames Yoga computed for that size and cannot be
  /// laid out again from here, so the view is scaled and centered. Resizing it would crop the content.
  private var naturalSize: CGSize?

  override func didAddSubview(_ subview: UIView) {
    super.didAddSubview(subview)
    naturalSize = subview.bounds.size
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    guard bounds.width > 0, bounds.height > 0 else { return }

    for subview in subviews {
      let natural = naturalSize.map { $0.width > 0 && $0.height > 0 ? $0 : bounds.size } ?? bounds.size
      let scale = min(bounds.width / natural.width, bounds.height / natural.height)

      // Reset first, or the scale compounds on every pass.
      subview.transform = .identity
      subview.bounds = CGRect(origin: .zero, size: natural)
      subview.transform = CGAffineTransform(scaleX: scale, y: scale)
      subview.center = CGPoint(x: bounds.midX, y: bounds.midY)
    }
  }
}

/// The state AVKit can change. Device support is separate because it never changes.
struct PipStateFlags: Equatable {
  let isPossible: Bool
  let isActive: Bool

  var payload: [String: Any] {
    ["isPossible": isPossible, "isActive": isActive]
  }
}

/// Thrown when `start()` is called with no host mounted: waiting cannot fix it. Unavailable Picture in
/// Picture never throws; the app reads it from the state.
final class MissingHostException: Exception {
  override var reason: String {
    "start() found no mounted <PictureInPicture> host. Mount the host before arming — above the "
      + "navigation, occupying a non-zero rectangle on screen."
  }
}

/// The single projection of the app. There is one host, so arming needs no target.
final class PipProjection: NSObject, AVPictureInPictureControllerDelegate {
  static let shared = PipProjection()

  private var controller: AVPictureInPictureController?
  private var callViewController: AVPictureInPictureVideoCallViewController?
  private var projectionHost: PipProjectionHost?
  private weak var host: ExpoPictureInPictureView?

  private struct Projection {
    weak var parent: UIView?
    let index: Int
    let frame: CGRect
    let parentSize: CGSize
  }

  private var projection: Projection?
  private var isMovingHost = false
  private var restoreCompletion: ((Bool) -> Void)?

  private var possibleObservation: NSKeyValueObservation?
  private var activeObservation: NSKeyValueObservation?

  private var revivalTimer: Timer?
  private var revivedViews = -1

  /// Set by the `reviveBackgroundRenderers` prop. Off by default: it turns GPU work back on that a
  /// renderer stopped on purpose, in any projected view that implements `applicationStateChanged:`.
  /// Main thread only.
  var revivesBackgroundRenderers = false {
    didSet {
      guard revivesBackgroundRenderers != oldValue else { return }
      if !revivesBackgroundRenderers {
        stopRevival()
      } else if projection != nil {
        startRevival()
      }
    }
  }

  private let stateLock = NSLock()
  private var published = PipStateFlags(isPossible: false, isActive: false)

  /// A copy of the AVKit state that JS can read from its own thread.
  var state: PipStateFlags {
    stateLock.lock()
    defer { stateLock.unlock() }
    return published
  }

  var onStateChange: ((PipStateFlags) -> Void)?

  /// Shared by `autoEnter`, `start()` and `stop()`. It lives here rather than on the view, where the next
  /// layout pass would undo a `stop()`. Main thread only.
  private(set) var isArmed = false

  /// A device capability: it never changes, so read it once.
  private lazy var isSupported: Bool = {
    let supported = AVPictureInPictureController.isPictureInPictureSupported()
    if !supported {
      PipTrace.shared.log("pip/arm/UNSUPPORTED")
    }
    return supported
  }()

  /// Safe to call on every layout pass.
  ///
  /// Never touches the audio session, on purpose: AVKit does not take it over for a video-call content
  /// source, and activating one could interrupt the user's music.
  func arm(host: ExpoPictureInPictureView) {
    guard isSupported else { return }

    // Compare hosts rather than checking for a controller: a remounted host is a new view, and a
    // controller tied to the old one would never open again.
    guard self.host !== host else { return }

    let callViewController = AVPictureInPictureVideoCallViewController()
    let projectionHost = PipProjectionHost()
    let root = callViewController.view!
    root.backgroundColor = .black
    projectionHost.translatesAutoresizingMaskIntoConstraints = false
    root.addSubview(projectionHost)
    NSLayoutConstraint.activate([
      projectionHost.leadingAnchor.constraint(equalTo: root.leadingAnchor),
      projectionHost.trailingAnchor.constraint(equalTo: root.trailingAnchor),
      projectionHost.topAnchor.constraint(equalTo: root.topAnchor),
      projectionHost.bottomAnchor.constraint(equalTo: root.bottomAnchor)
    ])

    // The only way to influence the window's size.
    callViewController.preferredContentSize = host.windowContentSize

    let source = AVPictureInPictureController.ContentSource(
      activeVideoCallSourceView: host,
      contentViewController: callViewController
    )
    let controller = AVPictureInPictureController(contentSource: source)
    controller.delegate = self

    // Do not add a call to `startPictureInPicture()`. It proved unreliable when the source view is not the
    // root view, which is always the case here, and it cannot open the window in the foreground anyway.
    controller.canStartPictureInPictureAutomaticallyFromInline = true

    self.callViewController = callViewController
    self.projectionHost = projectionHost
    self.controller = controller
    self.host = host

    // `.initial` publishes the new controller's state right away, once the properties above are set.
    possibleObservation = controller.observe(
      \.isPictureInPicturePossible, options: [.initial, .new]
    ) { [weak self] _, _ in self?.publishState() }
    activeObservation = controller.observe(
      \.isPictureInPictureActive, options: [.initial, .new]
    ) { [weak self] _, _ in self?.publishState() }

    PipTrace.shared.log(String(
      format: "pip/armed/slot=%.0fx%.0f/possible=%d",
      host.bounds.width, host.bounds.height,
      controller.isPictureInPicturePossible ? 1 : 0))
  }

  /// Arms at once if the host already has a size; otherwise its next layout pass does it.
  func setArmed(_ armed: Bool) {
    guard armed != isArmed else { return }
    isArmed = armed

    if armed {
      ExpoPictureInPictureView.current?.armIfPossible()
    } else {
      disarm()
    }
  }

  func armImperatively() throws {
    guard ExpoPictureInPictureView.current != nil else { throw MissingHostException() }
    setArmed(true)
  }

  /// Destroys the controller. `stopPictureInPicture()` is not enough: it closes the window, which then
  /// opens again the next time the app goes to the background.
  ///
  /// Does not send `onStop`, which reports a close by iOS. The app already knows it disarmed.
  private func disarm() {
    guard controller != nil else { return }

    stopRevival()

    // Before the controller goes away: `didStop` may never come, and the view would stay in a dead window.
    restoreProjectedView()

    // iOS may still be waiting for an answer.
    finishRestore()

    // A late callback must not act on the next controller.
    controller?.delegate = nil
    controller?.canStartPictureInPictureAutomaticallyFromInline = false
    possibleObservation = nil
    activeObservation = nil
    controller = nil
    callViewController = nil
    projectionHost = nil
    self.host = nil

    // The observations are gone, so nothing else would publish this change.
    publishState()

    PipTrace.shared.log("pip/disarmed")
  }

  /// Skipped while projecting: `bounds` is then the window's size, not the slot's.
  func updateWindowRatio() {
    guard let callViewController, let host, host.projectionHost == nil else { return }

    let size = host.windowContentSize
    guard size != callViewController.preferredContentSize else { return }
    callViewController.preferredContentSize = size

    PipTrace.shared.log(String(format: "pip/ratio/%.0fx%.0f", size.width, size.height))
  }

  /// Emits only on change, to avoid re-rendering the app for nothing. Main thread only.
  private func publishState() {
    let flags = PipStateFlags(
      isPossible: controller?.isPictureInPicturePossible ?? false,
      isActive: controller?.isPictureInPictureActive ?? false)

    stateLock.lock()
    let changed = flags != published
    published = flags
    stateLock.unlock()

    guard changed else { return }

    PipTrace.shared.log(
      "pip/state/poss=\(flags.isPossible ? 1 : 0)/act=\(flags.isActive ? 1 : 0)")
    onStateChange?(flags)
  }

  /// Wakes renderers that stop drawing when the app leaves the foreground.
  ///
  /// Written for VLC 3.0's `VLCOpenGLES2VideoView` (`modules/video_output/ios.m`), which drops every
  /// frame once it is notified of the background while its audio keeps playing. Both notifications are
  /// needed, in this order: the first restores its GL flag, the second its active flag.
  ///
  /// Sent directly to the projected views, never posted: a real notification would tell `AppState` and
  /// every other observer that the app is active.
  ///
  /// Repeated because the renderer's own background notification arrives after projection and undoes a
  /// single pass. It cannot help a VLC view created in the background, whose initializer returns `nil`.
  private func reviveBackgroundRenderers() {
    guard let host else { return }

    let selector = NSSelectorFromString("applicationStateChanged:")
    let names: [Notification.Name] = [
      UIApplication.willEnterForegroundNotification,
      UIApplication.didBecomeActiveNotification
    ]

    var revived = 0
    func walk(_ view: UIView) {
      if view.responds(to: selector) {
        for name in names {
          view.perform(selector, with: NSNotification(name: name, object: nil))
        }
        revived += 1
      }
      view.subviews.forEach(walk)
    }
    walk(host)

    guard revived != revivedViews else { return }
    revivedViews = revived
    PipTrace.shared.log("pip/revive/views=\(revived)")
  }

  private func startRevival() {
    guard revivalTimer == nil else { return }
    revivedViews = -1

    // `.common` keeps the timer firing during scrolling.
    let timer = Timer(timeInterval: 0.5, repeats: true) { [weak self] _ in
      self?.reviveBackgroundRenderers()
    }
    RunLoop.main.add(timer, forMode: .common)
    revivalTimer = timer
    reviveBackgroundRenderers()
  }

  private func stopRevival() {
    revivalTimer?.invalidate()
    revivalTimer = nil
  }

  /// Moves the component view itself, never its children. See `ExpoPictureInPictureView`.
  private func project() {
    guard let host, let projectionHost else { return }
    guard let parent = host.superview else {
      PipTrace.shared.log("pip/projected/ORPHANED")
      host.onDeveloperError([
        "message": "The Picture in Picture window opened while the <PictureInPicture> host was no "
          + "longer in the view tree: it will stay empty. Keep the host mounted while projecting — "
          + "to stop, call PictureInPicture.stop() or set autoEnter back to false, rather than "
          + "unmounting the host."
      ])
      return
    }

    let index = parent.subviews.firstIndex(of: host) ?? 0
    projection = Projection(parent: parent, index: index, frame: host.frame, parentSize: parent.bounds.size)
    host.projectionHost = projectionHost
    moveHost { projectionHost.addSubview(host) }
    PipTrace.shared.log("pip/projected/idx=\(index)/children=\(host.subviews.count)")
  }

  /// Returns the view to its React parent, at its original index. Must stay idempotent: `didStop`,
  /// disarming and the unmount guard all call it.
  func restoreProjectedView() {
    guard let projection, let host else { return }
    self.projection = nil
    host.projectionHost = nil

    // Fabric will not set the frame again, since its shadow tree did not change. Reset the transform
    // first, because `frame` is computed through it.
    host.transform = .identity
    host.frame = projection.frame
    // The slot was resized in the meantime, for example by a rotation. The host always fills it.
    if let slot = projection.parent?.bounds, slot.size != projection.parentSize {
      host.frame = slot
    }

    guard let parent = projection.parent else {
      PipTrace.shared.log("pip/restored/PARENT-GONE")
      return
    }

    // Siblings may have been removed in the meantime.
    let index = min(projection.index, parent.subviews.count)
    moveHost { parent.insertSubview(host, at: index) }
    PipTrace.shared.log("pip/restored/idx=\(index)")
  }

  /// Keeps `hostDidUnmount` from mistaking the library's own moves for an unmount.
  private func moveHost(_ move: () -> Void) {
    isMovingHost = true
    move()
    isMovingHost = false
  }

  /// Destroys the controller of an unmounted host. iOS would otherwise open an empty window the next
  /// time the app goes to the background.
  ///
  /// `autoEnter` leaves with its host, or a next host with `autoEnter: false` would be armed: its prop
  /// equals the default, so it is never applied. An arming by `start()` is kept.
  func hostDidUnmount(_ view: ExpoPictureInPictureView) {
    guard !isMovingHost else { return }
    if view.autoEnter, ExpoPictureInPictureView.current == nil {
      isArmed = false
    }
    guard view === host else { return }
    // Or `disarm()` would put the unmounted view back in the app.
    projection = nil
    view.projectionHost = nil
    disarm()
  }

  /// React is about to unmount the host: move the view back first.
  func prepareUnmount() {
    PipTrace.shared.log("pip/unmount/guard")
    restoreProjectedView()
  }

  /// Always answers `true`: AVKit closes the window the same way with `false`.
  func finishRestore() {
    guard let completion = restoreCompletion else { return }
    restoreCompletion = nil
    PipTrace.shared.log("pip/restore/answered")
    completion(true)
  }

  /// Project only now, not in `willStart`: projecting moves the source view, and only a window that is
  /// already open is known to survive that.
  func pictureInPictureControllerDidStartPictureInPicture(_ controller: AVPictureInPictureController) {
    PipTrace.shared.log("pip/didStart")
    project()
    if revivesBackgroundRenderers {
      startRevival()
    }
    host?.onStart()
  }

  /// Not called when the host is unmounted, has no size or is off screen: iOS then reports nothing.
  func pictureInPictureController(
    _ controller: AVPictureInPictureController,
    failedToStartPictureInPictureWithError error: Error
  ) {
    PipTrace.shared.log("pip/FAILED/\(error.localizedDescription)")
    host?.onStartFailed(["message": error.localizedDescription])
  }

  /// The user tapped the window to return to the app. iOS keeps the window open until it gets an answer,
  /// so answer at once when there is no host to notify.
  func pictureInPictureController(
    _ controller: AVPictureInPictureController,
    restoreUserInterfaceForPictureInPictureStopWithCompletionHandler completionHandler: @escaping (Bool) -> Void
  ) {
    PipTrace.shared.log("pip/restore/requested")
    guard let host else {
      completionHandler(true)
      return
    }
    restoreCompletion = completionHandler
    host.onRestoreRequested()
  }

  /// Every way of closing the window ends here.
  func pictureInPictureControllerDidStopPictureInPicture(_ controller: AVPictureInPictureController) {
    PipTrace.shared.log("pip/didStop")
    stopRevival()
    restoreProjectedView()
    host?.onStop()
  }
}
