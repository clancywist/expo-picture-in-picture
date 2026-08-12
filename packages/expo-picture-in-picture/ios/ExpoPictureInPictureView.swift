import ExpoModulesCore
import UIKit

/// **Cette classe doit rester une `ExpoView` et rien d'autre.** `ExpoView` est un alias de
/// `ExpoFabricView`, dont la classe Obj-C dérive de `RCTViewComponentView` : cette vue *est* donc
/// la vue-composant Fabric, et les enfants React s'y montent directement. C'est ce qui rend le
/// déplacement de la vue vers la fenêtre PiP légal — `RCTViewComponentView.mm:184` compare le
/// superview de l'enfant à son parent React, pas à un emplacement absolu, donc l'assertion reste
/// vraie où que cette vue atterrisse. Envelopper le contenu dans une sous-vue, ou déplacer les
/// enfants au lieu de la vue, bloque l'app au premier démontage en Debug et vide la fenêtre en
/// silence en Release.
public class ExpoPictureInPictureView: ExpoView {
  /// **L'hôte monté**, et non « la dernière vue construite » : reprise dans les deux sens à chaque
  /// mouvement de superview. Une vue démontée cesse d'être une cible d'armement, et c'est ce qui
  /// permet à `start()` de lever au lieu de résoudre sur du vide. Une `weak` posée à l'init ne
  /// suffisait pas : Fabric garde les vues démontées en vie dans son pool de recyclage, donc elle ne
  /// retombait pas à `nil` au démontage.
  static weak var current: ExpoPictureInPictureView?

  let onStart = EventDispatcher()
  let onStop = EventDispatcher()
  let onStartFailed = EventDispatcher()
  let onRestoreRequested = EventDispatcher()

  /// Les erreurs de développeur que seul le natif voit, et que le JS relance hors bande.
  let onDeveloperError = EventDispatcher()

  /// La prop ne fait que **poser l'intention**, qui vit dans la projection : `autoEnter`, `start()`
  /// et `stop()` désignent le même armement.
  ///
  /// Le garde sur `oldValue` porte le remontage de l'hôte — Fast Refresh, retour sur une route.
  /// Fabric repose toutes les props du nouvel hôte au montage, `autoEnter: false` comprise : sans
  /// lui, un hôte qui remonte désarmerait ce qu'un `start()` avait armé.
  var autoEnter = false {
    didSet {
      guard autoEnter != oldValue else { return }
      PipProjection.shared.setArmed(autoEnter)
    }
  }

  var windowAspectRatio: CGFloat? {
    didSet {
      guard windowAspectRatio != oldValue else { return }
      PipProjection.shared.updateWindowRatio()
    }
  }

  /// La fenêtre n'emporte de cette taille que sa **forme** : iOS choisit librement l'échelle.
  var windowContentSize: CGSize {
    guard let windowAspectRatio, windowAspectRatio > 0 else { return bounds.size }
    return CGSize(width: bounds.height * windowAspectRatio, height: bounds.height)
  }

  weak var projectionHost: UIView?

  public override func layoutSubviews() {
    // Yoga continue de poser le frame de cette vue depuis l'arbre d'origine. Tant qu'elle est
    // projetée, c'est l'hôte côté fenêtre qui a le dernier mot.
    if let projectionHost, frame != projectionHost.bounds {
      frame = projectionHost.bounds
    }
    super.layoutSubviews()
    armIfPossible()
    PipProjection.shared.updateWindowRatio()
  }

  /// Dit qui détient la vue à chaque mouvement — le seul instrument qui montre le mécanisme à
  /// l'œuvre, et l'oracle d'un démontage qui aurait atteint la vue encore projetée.
  ///
  /// C'est aussi le seul point que traversent les deux sens du montage, recyclage Fabric compris,
  /// d'où le suivi de l'hôte tenu ici. Le test d'identité porte le remontage — le nouvel hôte
  /// s'annonce avant que l'ancien ne parte, et l'ancien n'a alors rien à effacer.
  ///
  /// **Un déplacement finit toujours sur une superview non nulle**, projection comprise. Que UIKit
  /// annonce ou non le retrait implicite avant l'insertion n'a donc pas à être tranché : le
  /// mouvement entier tient dans un appel synchrone sur le thread principal, et l'armement, qui y
  /// court aussi, ne peut pas s'intercaler pour lire un `nil` de passage.
  public override func willMove(toSuperview newSuperview: UIView?) {
    let name = { (view: UIView?) in view.map { String(describing: type(of: $0)) } ?? "nil" }
    PipTrace.shared.log("view/willMove/de=\(name(superview))/vers=\(name(newSuperview))")

    if newSuperview != nil {
      ExpoPictureInPictureView.current = self
    } else if ExpoPictureInPictureView.current === self {
      ExpoPictureInPictureView.current = nil
    }

    super.willMove(toSuperview: newSuperview)
  }

  /// **Ne jamais armer dans le tick du montage** : au premier layout le slot est mesuré à 0×0 trois
  /// fois sur trois, et un run antérieur a même trouvé la vue inexistante. L'armement attend donc
  /// une passe de layout qui a posé un rectangle non nul dans une fenêtre — ce qui est aussi la
  /// condition qu'iOS relit pour ouvrir la fenêtre.
  func armIfPossible() {
    guard PipProjection.shared.isArmed, window != nil, bounds.width > 0, bounds.height > 0 else {
      return
    }
    PipProjection.shared.arm(host: self)
  }
}
