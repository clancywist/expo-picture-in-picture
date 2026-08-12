import ExpoModulesCore

/// L'hôte de la projection.
///
/// **Cette classe doit rester une `ExpoView` et rien d'autre.** `ExpoView` est un alias de
/// `ExpoFabricView`, dont la classe Obj-C dérive de `RCTViewComponentView` : cette vue *est* donc
/// la vue-composant Fabric, et les enfants React s'y montent directement. C'est ce qui rend le
/// déplacement de la vue vers la fenêtre PiP légal — `RCTViewComponentView.mm:184` compare le
/// superview de l'enfant à son parent React, pas à un emplacement absolu, donc l'assertion reste
/// vraie où que cette vue atterrisse. Envelopper le contenu dans une sous-vue, ou déplacer les
/// enfants au lieu de la vue, bloque l'app au premier démontage en Debug et vide la fenêtre en
/// silence en Release.
public class ExpoPictureInPictureView: ExpoView {
  static weak var current: ExpoPictureInPictureView?

  public required init(appContext: AppContext? = nil) {
    super.init(appContext: appContext)
    ExpoPictureInPictureView.current = self
  }
}
