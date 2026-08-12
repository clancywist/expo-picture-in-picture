import ExpoModulesCore
import AVKit

public class ExpoPictureInPictureModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ExpoPictureInPicture")

    Function("isPictureInPictureSupported") { () -> Bool in
      AVPictureInPictureController.isPictureInPictureSupported()
    }

    // Sur le module et non sur la vue : la vue qui compte est celle qui est projetée, et l'app n'a
    // pas de ref dessus.
    AsyncFunction("finishRestore") {
      PipProjection.shared.finishRestore()
    }.runOnQueue(.main)

    // Asynchrone, et c'est établi : le cleanup de layout qui l'appelle court avant que Fabric
    // n'empile sa transaction de démontage sur cette même queue, donc ce bloc y arrive avant elle.
    AsyncFunction("prepareUnmount") {
      PipProjection.shared.prepareUnmount()
    }.runOnQueue(.main)

    View(ExpoPictureInPictureView.self) {
      Events("onStart", "onStop", "onRestoreRequested")

      Prop("autoEnter") { (view: ExpoPictureInPictureView, autoEnter: Bool) in
        view.autoEnter = autoEnter
      }
    }

    // Harnais de trace — surface de mainteneur, éteinte par défaut. Voir `PipTrace.swift`.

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

    // Piloter une course par appuis et non par une séquence différée : un `setTimeout` gèle avec
    // le processus, exactement le cas que ces courses instruisent. Le compteur d'appuis est posé
    // ici pour que le dépouillement ne prenne pour étape que ce qui a été réellement tapé.
    AsyncFunction("traceTap") { (name: String) in
      PipTrace.shared.log("tap/\(PipTrace.shared.nextTap())/\(name)", origin: "j")
    }

    Function("tracePath") { () -> String in
      PipTrace.shared.path
    }
  }
}
