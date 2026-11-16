import ExpoModulesCore
import UIKit

/// **This class must remain an `ExpoView` and nothing else.** `ExpoView` is an alias for
/// `ExpoFabricView`, whose Obj-C class derives from `RCTViewComponentView`: this view therefore *is*
/// the Fabric component view, and React children mount directly onto it. That is what makes moving
/// the view into the PiP window legal — `RCTViewComponentView.mm:184` compares the child's superview
/// to its React parent, not to an absolute location, so the assertion stays true wherever this view
/// lands. Wrapping the content in a subview, or moving the children instead of the view, hangs the
/// app on the first child unmount in Debug and empties the window silently in Release.
public class ExpoPictureInPictureView: ExpoView {
  /// **The mounted host**, not "the last view built": picked up in both directions on every superview
  /// move. An unmounted view stops being a target for arming, and that is what lets `start()` throw
  /// instead of resolving onto nothing. A `weak` set at init was not enough: Fabric keeps unmounted
  /// views alive in its recycling pool, so it did not fall back to `nil` on unmount.
  static weak var current: ExpoPictureInPictureView?

  let onStart = EventDispatcher()
  let onStop = EventDispatcher()
  let onStartFailed = EventDispatcher()
  let onRestoreRequested = EventDispatcher()

  /// The developer errors only the native side sees, which JS rethrows out of band.
  let onDeveloperError = EventDispatcher()

  /// The prop only **sets the intent**, which lives in the projection: `autoEnter`, `start()` and
  /// `stop()` all designate the same arming.
  ///
  /// The guard on `oldValue` covers the host remounting — Fast Refresh, coming back to a route.
  /// Fabric sets all of the new host's props at mount, `autoEnter: false` included: without it, a
  /// remounting host would disarm what a `start()` had armed.
  var autoEnter = false {
    didSet {
      guard autoEnter != oldValue else { return }
      PipProjection.shared.setArmed(autoEnter)
    }
  }

  /// Held by the projection, like the arming: there is one window, so there is one answer.
  var reviveBackgroundRenderers = false {
    didSet {
      PipProjection.shared.revivesBackgroundRenderers = reviveBackgroundRenderers
    }
  }

  var windowAspectRatio: CGFloat? {
    didSet {
      guard windowAspectRatio != oldValue else { return }
      PipProjection.shared.updateWindowRatio()
    }
  }

  /// The window takes only the **shape** of this size: iOS picks the scale freely.
  var windowContentSize: CGSize {
    guard let windowAspectRatio, windowAspectRatio > 0 else { return bounds.size }
    return CGSize(width: bounds.height * windowAspectRatio, height: bounds.height)
  }

  weak var projectionHost: UIView?

  public override func layoutSubviews() {
    // Yoga keeps setting this view's frame from the original tree. While it is projected, the host on
    // the window side has the last word — and it speaks through bounds, centre and a scale transform
    // (`PipProjectionHost.layoutSubviews`). Assigning `frame` here would be read through that scale:
    // UIKit resizes the bounds behind the projection's back, the Yoga-placed children stay pinned to
    // the top-left, and the picture sits off-centre in the window. Ask the window side to lay out
    // again instead.
    if let projectionHost {
      projectionHost.setNeedsLayout()
    }
    super.layoutSubviews()
    armIfPossible()
    PipProjection.shared.updateWindowRatio()
  }

  /// Says who holds the view on every move — the only instrument that shows the mechanism at work,
  /// and the oracle for an unmount that reached the view while it was still projected.
  ///
  /// It is also the one point both directions of mounting go through, Fabric recycling included,
  /// hence the host tracking kept here. The identity test covers remounting — the new host announces
  /// itself before the old one leaves, and the old one then has nothing to clear.
  ///
  /// **A move always ends on a non-nil superview**, projection included. Whether UIKit announces the
  /// implicit removal before the insertion therefore does not have to be settled: the whole move fits
  /// in one synchronous call on the main thread, and arming, which runs there too, cannot slip in to
  /// read a passing `nil`.
  public override func willMove(toSuperview newSuperview: UIView?) {
    let name = { (view: UIView?) in view.map { String(describing: type(of: $0)) } ?? "nil" }
    PipTrace.shared.log("view/willMove/from=\(name(superview))/to=\(name(newSuperview))")

    if newSuperview != nil {
      ExpoPictureInPictureView.current = self
    } else if ExpoPictureInPictureView.current === self {
      ExpoPictureInPictureView.current = nil
    }

    super.willMove(toSuperview: newSuperview)
  }

  /// **Never arm inside the mount tick**: on the first layout the slot measures 0×0 three times out
  /// of three, and an earlier run even found the view not to exist yet. Arming therefore waits for a
  /// layout pass that has laid down a non-zero rectangle inside a window — which is also the
  /// condition iOS re-reads in order to open the window.
  func armIfPossible() {
    guard PipProjection.shared.isArmed, window != nil, bounds.width > 0, bounds.height > 0 else {
      return
    }
    PipProjection.shared.arm(host: self)
  }
}
