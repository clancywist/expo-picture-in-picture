import ExpoModulesCore
import UIKit

/// Must stay an `ExpoView`. That makes it the Fabric component view itself, with the React children
/// mounted directly on it, so the whole view can move to the window and still satisfy Fabric's check on
/// each child's parent (`RCTViewComponentView.mm`). Moving the children, or wrapping them in a subview,
/// crashes in Debug on the first child unmount and silently empties the window in Release.
public class ExpoPictureInPictureView: ExpoView {
  /// The mounted host. Updated on every superview change, because Fabric's recycling pool keeps unmounted
  /// views alive and a `weak` reference alone would never become `nil`.
  static weak var current: ExpoPictureInPictureView?

  let onStart = EventDispatcher()
  let onStop = EventDispatcher()
  let onStartFailed = EventDispatcher()
  let onRestoreRequested = EventDispatcher()

  /// Developer errors that JS rethrows, since no promise is waiting for them.
  let onDeveloperError = EventDispatcher()

  /// The armed state lives in the projection, shared with `start()` and `stop()`.
  ///
  /// Without the `oldValue` check, a remounting host would set `autoEnter: false` and undo an earlier
  /// `start()`.
  var autoEnter = false {
    didSet {
      guard autoEnter != oldValue else { return }
      PipProjection.shared.setArmed(autoEnter)
    }
  }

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

  /// iOS uses only the aspect ratio of this size and picks the scale itself.
  var windowContentSize: CGSize {
    guard let windowAspectRatio, windowAspectRatio > 0 else { return bounds.size }
    return CGSize(width: bounds.height * windowAspectRatio, height: bounds.height)
  }

  weak var projectionHost: UIView?

  public override func layoutSubviews() {
    // Yoga keeps laying this view out while it is in the window. Do not set `frame` here: the window host
    // applies a scale transform, and a frame set through it changes the bounds and shifts the content.
    if let projectionHost {
      projectionHost.setNeedsLayout()
    }
    super.layoutSubviews()
    armIfPossible()
    PipProjection.shared.updateWindowRatio()
  }

  /// Tracks the mounted host for both mounting and unmounting, Fabric recycling included. On a remount
  /// the new host arrives before the old one leaves, hence the identity check.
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

  /// The host left the view tree. Checked after the move, because moving to or from the window also
  /// changes the superview.
  public override func didMoveToSuperview() {
    super.didMoveToSuperview()
    if superview == nil {
      PipProjection.shared.hostDidUnmount(self)
    }
  }

  /// The first layout pass measures 0×0, so wait for a real size inside a window. iOS requires the same
  /// before it opens Picture in Picture.
  func armIfPossible() {
    guard PipProjection.shared.isArmed, window != nil, bounds.width > 0, bounds.height > 0 else {
      return
    }
    PipProjection.shared.arm(host: self)
  }
}
