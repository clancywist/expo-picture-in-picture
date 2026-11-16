import ExpoModulesCore
import AVKit

public class ExpoPictureInPictureModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ExpoPictureInPicture")

    Events("onStateChange")

    // `[weak self]`: the projection is a singleton that outlives the module, and retaining the module
    // here would keep it alive past a JS context reload.
    OnCreate {
      PipProjection.shared.onStateChange = { [weak self] flags in
        self?.sendEvent("onStateChange", flags.payload)
      }
    }

    Function("isPictureInPictureSupported") { () -> Bool in
      AVPictureInPictureController.isPictureInPictureSupported()
    }

    // Synchronous, and read from the JS thread: it returns the last **published** state, never the
    // controller's, which may only be read on the main thread. This is the seed for a reader that
    // mounts after a transition — subsequent ones reach it through the event.
    Function("getState") { () -> [String: Any] in
      PipProjection.shared.state.payload
    }

    // Imperative arming targets the single host, without the app having any ref to pass. The only
    // thing that rejects is the developer error — arming with no host mounted.
    AsyncFunction("start") {
      try PipProjection.shared.armImperatively()
    }.runOnQueue(.main)

    AsyncFunction("stop") {
      PipProjection.shared.setArmed(false)
    }.runOnQueue(.main)

    // On the module and not on the view: the view that matters is the projected one, and the app has
    // no ref to it.
    AsyncFunction("finishRestore") {
      PipProjection.shared.finishRestore()
    }.runOnQueue(.main)

    // Async, and that is established: the layout cleanup that calls it runs before Fabric queues its
    // unmount transaction on this same queue, so this block gets there ahead of it.
    AsyncFunction("prepareUnmount") {
      PipProjection.shared.prepareUnmount()
    }.runOnQueue(.main)

    View(ExpoPictureInPictureView.self) {
      Events("onStart", "onStop", "onStartFailed", "onRestoreRequested", "onDeveloperError")

      Prop("autoEnter") { (view: ExpoPictureInPictureView, autoEnter: Bool) in
        view.autoEnter = autoEnter
      }

      Prop("reviveBackgroundRenderers") { (view: ExpoPictureInPictureView, revive: Bool) in
        view.reviveBackgroundRenderers = revive
      }

      Prop("windowAspectRatio") { (view: ExpoPictureInPictureView, ratio: Double?) in
        view.windowAspectRatio = ratio.map { CGFloat($0) }
      }
    }

    // Trace harness — maintainer surface, off by default. See `PipTrace.swift`.

    AsyncFunction("traceEnable") { () -> String in
      PipTrace.shared.enable()
      PipTraceSampler.shared.start()
      return PipTrace.shared.path
    }.runOnQueue(.main)

    AsyncFunction("traceDisable") {
      PipTraceSampler.shared.stop()
      PipTrace.shared.disable()
    }.runOnQueue(.main)

    AsyncFunction("traceReset") {
      PipTrace.shared.reset()
    }.runOnQueue(.main)

    AsyncFunction("traceMark") { (message: String) in
      PipTrace.shared.log(message, origin: "j")
    }

    // Drive a run by taps and not by a deferred sequence: a `setTimeout` freezes along with the
    // process, exactly the case these runs instrument. The tap counter sits here so the analysis only
    // takes as a step what was actually tapped.
    AsyncFunction("traceTap") { (name: String) in
      PipTrace.shared.log("tap/\(PipTrace.shared.nextTap())/\(name)", origin: "j")
    }

    Function("tracePath") { () -> String in
      PipTrace.shared.path
    }
  }
}
