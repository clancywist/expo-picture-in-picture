import AVKit
import ExpoModulesCore
import UIKit

/// It receives the projected view **before** any layout pass, while its own bounds are still zero: a
/// frame set once at insertion time would stay at zero and the window would look empty. Hence the
/// reframing on every pass rather than at insertion.
final class PipProjectionHost: UIView {
  /// The projected view's size in the app, taken before the window imposes its own.
  ///
  /// **Resizing the projected view is not enough, and that is the whole of
  /// [#1673](https://github.com/react-native-webrtc/react-native-webrtc/issues/1673).** Its children
  /// hold the frames Yoga computed against the app's geometry, and no shadow tree can be relaid out
  /// from here — so a view merely resized to the window shows the top-left corner of its content at
  /// full size. The subtree is therefore **scaled and centred** rather than resized, which needs the
  /// size it was laid out against.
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

      // Reset first: `bounds` is read through the current transform, so setting one over another
      // compounds the scale on every pass.
      subview.transform = .identity
      subview.bounds = CGRect(origin: .zero, size: natural)
      subview.transform = CGAffineTransform(scaleX: scale, y: scale)
      subview.center = CGPoint(x: bounds.midX, y: bounds.midY)
    }
  }
}

/// What AVKit knows about the projection, and nothing more. Device support is not part of it: that is
/// a capability read once, not a state that changes.
struct PipStateFlags: Equatable {
  let isPossible: Bool
  let isActive: Bool

  var payload: [String: Any] {
    ["isPossible": isPossible, "isActive": isActive]
  }
}

/// Imperative arming with no host mounted is a **developer error**: the library does not know what to
/// arm, and no amount of waiting will fix it. Environment unavailability, by contrast, never throws —
/// it is read from the state.
final class MissingHostException: Exception {
  override var reason: String {
    "start() found no mounted <PictureInPicture> host. Mount the host before arming — above the "
      + "navigation, occupying a non-zero rectangle on screen."
  }
}

/// One host per app, therefore one projection: the target of an arming call is unambiguous.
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
  }

  private var projection: Projection?
  private var restoreCompletion: ((Bool) -> Void)?

  private var possibleObservation: NSKeyValueObservation?
  private var activeObservation: NSKeyValueObservation?

  private var revivalTimer: Timer?
  private var revivedViews = -1

  /// **Opt-in, off by default** — the `reviveBackgroundRenderers` prop. Waking renderers that switch
  /// themselves off in the background re-enables GPU work they disable on purpose, and it wakes
  /// anything in the projected subtree that answers `applicationStateChanged:`, not VLC alone. An app
  /// whose projected content is such a renderer (a VLC player) turns it on knowingly; nobody else pays
  /// for it. Main thread only, like everything the view props reach.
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

  /// The published state, not AVKit's: JS reads it synchronously from its own thread, whereas a
  /// controller may only be read on the main thread.
  var state: PipStateFlags {
    stateLock.lock()
    defer { stateLock.unlock() }
    return published
  }

  var onStateChange: ((PipStateFlags) -> Void)?

  /// **One arming intent for the whole app.** `autoEnter`, `start()` and `stop()` all three set it,
  /// because there is only one native mechanism underneath. Holding it here rather than on the view
  /// is what makes the three surfaces inseparable: left on the prop, the next layout pass would undo
  /// a `stop()` — the host still says `autoEnter` — and disarming would not last until the next
  /// backgrounding, which is the only thing it promises.
  ///
  /// Main thread only: it is read from layout and from the module functions, all of which run there.
  private(set) var isArmed = false

  /// A device capability, not a passing condition: it is read once, and arming is retried on every
  /// layout pass until it succeeds.
  private lazy var isSupported: Bool = {
    let supported = AVPictureInPictureController.isPictureInPictureSupported()
    if !supported {
      PipTrace.shared.log("pip/arm/UNSUPPORTED")
    }
    return supported
  }()

  /// Arms auto-inline. Callable repeatedly, including on every layout pass.
  ///
  /// **The library sets, delegates and reads no audio session, and that is a decision.** AVKit does
  /// not appropriate the session on `AVPictureInPictureVideoCallViewController` — unlike
  /// `AVPlayerViewController`, where it cuts the user's music and takes over Now Playing without a
  /// single sound being emitted. Activating one would add no capability and would reopen the only
  /// App Store rejection reason actually documented in this area: declaring audio without producing
  /// sound.
  func arm(host: ExpoPictureInPictureView) {
    guard isSupported else { return }

    // A remounted host — Fast Refresh, coming back to a route — is a **different view**. An already
    // armed controller would keep as its anchor the one that just died, and would never open
    // anything again without anything signalling it. Comparing the host rather than merely testing
    // for the presence of a controller is what makes arming idempotent without freezing it onto a
    // dead view.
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

    // `AVPictureInPictureVideoCallViewController` is a bare `UIViewController` with no API of its
    // own: `preferredContentSize` is the only lever on the window's size.
    callViewController.preferredContentSize = host.windowContentSize

    let source = AVPictureInPictureController.ContentSource(
      activeVideoCallSourceView: host,
      contentViewController: callViewController
    )
    let controller = AVPictureInPictureController(contentSource: source)
    controller.delegate = self

    // **Reasoned decision, not to be undone in the belief it is a simplification:
    // `startPictureInPicture()` is never called.** The library sets this flag and nothing else.
    //
    // The explicit call has only ever been proven on a root anchor, a configuration the library
    // never has — the host is structurally the slot. With anchor = slot, one run saw the explicit
    // call on its own open no window at all, unexplained. And it offers no extra capability: no
    // foreground opening, no one-shot command. A code path with no benefit and incomplete evidence
    // gets deleted, not tested.
    controller.canStartPictureInPictureAutomaticallyFromInline = true

    self.callViewController = callViewController
    self.projectionHost = projectionHost
    self.controller = controller
    self.host = host

    // **KVO, never polling**: these two booleans change without the library having any say — an
    // anchor coming back into the viewport raises `isPictureInPicturePossible` on its own. Observing
    // them is the only way to keep the app's state current without paying for a loop.
    //
    // `.initial` publishes the fresh controller's state without a second code path having to do it;
    // it fires during `observe`, therefore **after** the assignments above and never before.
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

  /// Sets or clears the arming intent, wherever it comes from.
  ///
  /// Arming takes effect immediately when the host is already laid out: waiting for the next layout
  /// pass would make arming depend on an event that has no reason to come. When it is not — anchor
  /// still 0×0, outside a window — arming does not fail for it: it is simply picked up again on the
  /// first pass that lays down a rectangle.
  func setArmed(_ armed: Bool) {
    guard armed != isArmed else { return }
    isArmed = armed

    if armed {
      ExpoPictureInPictureView.current?.armIfPossible()
    } else {
      disarm()
    }
  }

  /// Imperative arming — `MissingHostException` carries what throws here, and what never throws.
  func armImperatively() throws {
    guard ExpoPictureInPictureView.current != nil else { throw MissingHostException() }
    setArmed(true)
  }

  /// Disarms — that is, undoes the subscription, and does not close the window.
  ///
  /// **`stopPictureInPicture()` does not disarm.** It closes the current window, by way of the
  /// restore delegate, and the window **reopens on the next backgrounding**: one arming reopens the
  /// window on every backgrounding, indefinitely, and survives a close requested by the user.
  /// Without this path, the user who unpins can never be rid of it. **Destroying the controller is
  /// the only real disarming established**, and that is what this code does.
  ///
  /// **`onStop` is not fired from here, and that is a decision.** That event says iOS closed the
  /// window; disarming is the app's own act, and it does not need to be told the news. Firing one
  /// here would also double up with whatever a controller's end-of-life `didStop` might still
  /// deliver — what becomes of the window when it is destroyed is not established.
  private func disarm() {
    guard controller != nil else { return }

    stopRevival()

    // The view goes home **before** the controller dies: `didStop` would no longer come for it, and
    // it would be left orphaned in a dead window. This path is idempotent, and this second caller is
    // the reason it has to stay that way.
    restoreProjectedView()

    // A restore request left unanswered would hold iOS up and, once the controller is destroyed, its
    // continuation would outlive the thing it was meant to close.
    finishRestore()

    controller?.canStartPictureInPictureAutomaticallyFromInline = false
    possibleObservation = nil
    activeObservation = nil
    controller = nil
    callViewController = nil
    projectionHost = nil
    self.host = nil

    // The observations die with the controller: without this publication, the app would be left on
    // the last state of a controller that no longer exists.
    publishState()

    PipTrace.shared.log("pip/disarmed")
  }

  /// Reads the requested shape again — the slot may have been resized, the app may have imposed a
  /// ratio.
  ///
  /// **Never while projecting**: `bounds` is then the PiP window's and not the slot's, and deriving
  /// the ratio from it would make it chase itself on every pass.
  func updateWindowRatio() {
    guard let callViewController, let host, host.projectionHost == nil else { return }

    let size = host.windowContentSize
    guard size != callViewController.preferredContentSize else { return }
    callViewController.preferredContentSize = size

    PipTrace.shared.log(String(format: "pip/ratio/%.0fx%.0f", size.width, size.height))
  }

  /// Publishes the state to the app — **main thread only**, which is where KVO and AVKit live.
  ///
  /// An unchanged state writes nothing and emits nothing: the observable is event-driven, and
  /// republishing an identical value would re-render the app's tree for nothing.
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

  /// Re-arms renderers that switch themselves off when the app leaves the foreground.
  ///
  /// VLC's `VLCOpenGLES2VideoView` (VLC 3.0, `modules/video_output/ios.m`) sets `_appActive = NO` on
  /// `willResignActive` and on `didEnterBackground`, and `makeCurrent:withGL:` then returns `NO`
  /// straight away. That becomes `VLC_EGENERIC`, so `vout_display_opengl_Prepare` and
  /// `vout_display_opengl_Display` are both skipped: **the frame is decoded and thrown away undrawn**.
  /// The clock, the demuxer and the audio output are untouched, which is exactly the shape of the
  /// symptom — a still picture over running sound. Projection causes none of it; the view is
  /// defending itself against the rule on background GPU work, without knowing a PiP window is open.
  ///
  /// The gate is fed only by notifications, and the two "on" branches are plain assignments, so it
  /// can be re-armed from outside. **Both are needed, in this order**: `willEnterForeground` restores
  /// `_eaglEnabled`, which `didEnterBackground` cleared along with the GL context, and only
  /// `didBecomeActive` puts `_appActive` back — the foreground branch deliberately does not.
  ///
  /// Sent to the projected subtree only, never posted app-wide: posting these for real would tell
  /// React Native's `AppState`, and every other observer in the app, that a backgrounded app is
  /// active.
  ///
  /// Repeating rather than one-shot, because the app's own `didEnterBackground` observer runs after
  /// projection and would undo a single pass — and because a renderer created while backgrounded
  /// needs the same treatment. VLC's initialiser returns `nil` outright in that case, so a player
  /// started from inside the window has no video view at all; that one this cannot repair.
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

    // `.common` so it survives a scroll in whatever is on screen above the window.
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

  /// Moves the **component view itself** into the window, never its children — see
  /// `ExpoPictureInPictureView` for what makes that move legal.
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
    projection = Projection(parent: parent, index: index, frame: host.frame)
    host.projectionHost = projectionHost
    projectionHost.addSubview(host)
    PipTrace.shared.log("pip/projected/idx=\(index)/children=\(host.subviews.count)")
  }

  /// Returns the view to its React parent, at its original index — guarantee 3.
  ///
  /// **Idempotent, and it must stay that way**: `didStop` is its only caller today, but it also
  /// arrives when `project()` gave up on `ORPHANED`, and disarming will call it in turn.
  ///
  /// The prototype only restored inside its own disarming; since closing can be triggered by the
  /// user at any moment without the library having any say, the view was left orphaned in a closed
  /// controller for 2 min 24 s, the React tree holed the whole time.
  func restoreProjectedView() {
    guard let projection, let host else { return }
    self.projection = nil
    host.projectionHost = nil

    // Fabric only sets the frame again when the shadow tree moves, and it has not moved: the
    // projection overwrote it on the native side, behind its back. Without restoring it here the
    // view comes home with the PiP window's dimensions, and the app's screen is not "intact".
    //
    // The transform goes first: `frame` is derived through it, so assigning one under the window's
    // scale would land the view home at the window's size.
    host.transform = .identity
    host.frame = projection.frame

    guard let parent = projection.parent else {
      PipTrace.shared.log("pip/restored/PARENT-GONE")
      return
    }

    // The siblings may have changed during the projection: the original index can now overshoot.
    let index = min(projection.index, parent.subviews.count)
    parent.insertSubview(host, at: index)
    PipTrace.shared.log("pip/restored/idx=\(index)")
  }

  /// The unmount guard — guarantee 4. React is about to destroy the host: the projected view goes
  /// home first, and the unmount then proceeds on a view back in its place.
  ///
  /// Entry is traced for the eye reading the raw trace, between the two `willMove` lines that show
  /// the view coming home and then dying. The analysis does not read it: it judges the order of those
  /// moves, and that is what lets it return a verdict on a library with no guard at all.
  func prepareUnmount() {
    PipTrace.shared.log("pip/unmount/guard")
    restoreProjectedView()
  }

  /// Answers the system. The library **always** answers "restored", after the app's callback: the
  /// boolean has no observable effect on this route — `false` and `true` are 7 ms apart on the
  /// `didStop` that follows — and answering is never the app's job.
  func finishRestore() {
    guard let completion = restoreCompletion else { return }
    restoreCompletion = nil
    PipTrace.shared.log("pip/restore/answered")
    completion(true)
  }

  /// Projection happens here and not at the first hint of an opening, because it **removes the app's
  /// anchor**: the host is both the projected view and the auto-inline source view. An already open
  /// window survives its anchor disappearing — measured, 51 s of live content with no close. A window
  /// in the middle of opening has never been observed to survive it.
  func pictureInPictureControllerDidStartPictureInPicture(_ controller: AVPictureInPictureController) {
    PipTrace.shared.log("pip/didStart")
    project()
    if revivesBackgroundRenderers {
      startRevival()
    }
    host?.onStart()
  }

  /// AVKit tried to open and failed. **It does not come through here when it is the anchor that
  /// disqualifies** — a limit stated on the prop, in `PictureInPicture.tsx`.
  func pictureInPictureController(
    _ controller: AVPictureInPictureController,
    failedToStartPictureInPictureWithError error: Error
  ) {
    PipTrace.shared.log("pip/FAILED/\(error.localizedDescription)")
    host?.onStartFailed(["message": error.localizedDescription])
  }

  /// The user tapped the window to come back into the app. **There is no "back to the app" button in
  /// the window: the whole window is that button**, and this delegate is the only notice the app
  /// gets. The app uses it to navigate; the library is what answers the system.
  ///
  /// Until the answer comes, iOS does not close — so `didStop` does not come, so the view stays out
  /// of the React tree. With no app to notify, we answer straight away.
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

  /// Restoration lives here, and not only on the closing path the library triggers itself: this is
  /// the one delegate every path goes through.
  func pictureInPictureControllerDidStopPictureInPicture(_ controller: AVPictureInPictureController) {
    PipTrace.shared.log("pip/didStop")
    stopRevival()
    restoreProjectedView()
    host?.onStop()
  }
}
