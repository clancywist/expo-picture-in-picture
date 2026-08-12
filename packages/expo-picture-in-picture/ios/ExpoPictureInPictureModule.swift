import ExpoModulesCore
import AVKit

public class ExpoPictureInPictureModule: Module {
  public func definition() -> ModuleDefinition {
    Name("ExpoPictureInPicture")

    Events("onStateChange")

    // `[weak self]` : la projection est un singleton qui survit au module, et retenir celui-ci ici
    // le ferait vivre après le rechargement du contexte JS.
    OnCreate {
      PipProjection.shared.onStateChange = { [weak self] flags in
        self?.sendEvent("onStateChange", flags.payload)
      }
    }

    Function("isPictureInPictureSupported") { () -> Bool in
      AVPictureInPictureController.isPictureInPictureSupported()
    }

    // Synchrone, et lue depuis le thread JS : elle rend le dernier état **publié**, jamais celui du
    // contrôleur, qui ne se lit que sur le thread principal. C'est l'amorce d'un lecteur qui monte
    // après une transition — les suivantes lui arrivent par l'événement.
    Function("getState") { () -> [String: Any] in
      PipProjection.shared.state.payload
    }

    // L'armement impératif vise l'hôte unique, sans que l'app ait de ref à passer. La seule chose
    // qui rejette est l'erreur de développeur — un armement sans hôte monté.
    AsyncFunction("start") {
      try PipProjection.shared.armImperatively()
    }.runOnQueue(.main)

    AsyncFunction("stop") {
      PipProjection.shared.setArmed(false)
    }.runOnQueue(.main)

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
      Events("onStart", "onStop", "onStartFailed", "onRestoreRequested", "onDeveloperError")

      Prop("autoEnter") { (view: ExpoPictureInPictureView, autoEnter: Bool) in
        view.autoEnter = autoEnter
      }

      Prop("windowAspectRatio") { (view: ExpoPictureInPictureView, ratio: Double?) in
        view.windowAspectRatio = ratio.map { CGFloat($0) }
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
