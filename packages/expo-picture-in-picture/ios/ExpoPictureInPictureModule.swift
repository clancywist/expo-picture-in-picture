import ExpoModulesCore
import AVKit

public class ExpoPictureInPictureModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ExpoPictureInPicture")

    Events("onStateChange")

    // `weak`: the projection is a singleton and would keep the module alive after a JS reload.
    OnCreate {
      PipProjection.shared.onStateChange = { [weak self] flags in
        self?.sendEvent("onStateChange", flags.payload)
      }
    }

    Function("isPictureInPictureSupported") { () -> Bool in
      AVPictureInPictureController.isPictureInPictureSupported()
    }

    // Called on the JS thread, so it returns the last published state: the controller itself may only be
    // read on the main thread.
    Function("getState") { () -> [String: Any] in
      PipProjection.shared.state.payload
    }

    AsyncFunction("start") {
      try PipProjection.shared.armImperatively()
    }.runOnQueue(.main)

    AsyncFunction("stop") {
      PipProjection.shared.setArmed(false)
    }.runOnQueue(.main)

    // On the module because the app has no ref to the projected view.
    AsyncFunction("finishRestore") {
      PipProjection.shared.finishRestore()
    }.runOnQueue(.main)

    // The JS layout cleanup calls this before Fabric queues its unmount on the same queue, so this block
    // runs first.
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

    // Trace harness for maintainers, off by default. See `PipTrace.swift`.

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

    // Test steps are driven by taps because a `setTimeout` freezes when iOS suspends the process.
    AsyncFunction("traceTap") { (name: String) in
      PipTrace.shared.log("tap/\(PipTrace.shared.nextTap())/\(name)", origin: "j")
    }

    Function("tracePath") { () -> String in
      PipTrace.shared.path
    }
  }
}
