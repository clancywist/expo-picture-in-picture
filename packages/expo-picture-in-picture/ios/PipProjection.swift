import AVKit
import ExpoModulesCore
import UIKit

/// La vue qui accueille la vue projetée à l'intérieur de la fenêtre.
///
/// Elle reçoit la vue projetée **avant** la moindre passe de layout, quand ses propres bounds sont
/// encore nulles : un frame posé une fois à l'insertion resterait à zéro et la fenêtre paraîtrait
/// vide. D'où le recadrage à chaque passe et non à l'insertion.
final class PipProjectionHost: UIView {
  override func layoutSubviews() {
    super.layoutSubviews()
    for subview in subviews where subview.frame != bounds {
      subview.frame = bounds
    }
  }
}

/// L'armement et la projection.
///
/// Un seul hôte par app, donc une seule projection : la cible d'un armement est sans ambiguïté.
final class PipProjection: NSObject, AVPictureInPictureControllerDelegate {
  static let shared = PipProjection()

  private var controller: AVPictureInPictureController?
  private var callViewController: AVPictureInPictureVideoCallViewController?
  private var projectionHost: PipProjectionHost?
  private weak var host: ExpoPictureInPictureView?

  /// Une capacité de device, pas une condition passagère : elle se lit une fois, et l'armement est
  /// retenté à chaque passe de layout tant qu'il n'a pas abouti.
  private lazy var isSupported: Bool = {
    let supported = AVPictureInPictureController.isPictureInPictureSupported()
    if !supported {
      PipTrace.shared.log("pip/arm/NON-SUPPORTE")
    }
    return supported
  }()

  /// Arme l'auto-inline. Appelable à répétition, y compris à chaque passe de layout.
  ///
  /// **La lib ne pose, ne délègue et ne lit aucune session audio, et c'est une décision.** AVKit ne
  /// s'approprie pas la session sur `AVPictureInPictureVideoCallViewController` — contrairement à
  /// `AVPlayerViewController`, où il coupe la musique de l'utilisateur et prend Now Playing sans
  /// qu'un son soit émis. En activer une n'ajouterait aucune capacité et rouvrirait le seul motif
  /// de rejet App Store documenté sur ce terrain : déclarer de l'audio sans produire de son.
  func arm(host: ExpoPictureInPictureView) {
    guard isSupported else { return }

    // Un hôte remonté — Fast Refresh, retour sur une route — est une **autre vue**. Le contrôleur
    // déjà armé garderait pour ancre celle qui vient de mourir, et n'ouvrirait plus jamais rien
    // sans que rien ne le signale. Comparer l'hôte plutôt que tester la seule présence d'un
    // contrôleur est ce qui rend l'armement idempotent sans le figer sur une vue morte.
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

    // `AVPictureInPictureVideoCallViewController` est un `UIViewController` nu, sans API propre :
    // `preferredContentSize` est le seul levier de taille de la fenêtre.
    callViewController.preferredContentSize = host.bounds.size

    let source = AVPictureInPictureController.ContentSource(
      activeVideoCallSourceView: host,
      contentViewController: callViewController
    )
    let controller = AVPictureInPictureController(contentSource: source)
    controller.delegate = self

    // **Décision motivée, à ne pas défaire en croyant simplifier : `startPictureInPicture()` n'est
    // jamais appelé.** La lib pose ce drapeau et rien d'autre.
    //
    // L'appel explicite n'a été prouvé que sur une ancre racine, configuration que la lib n'a
    // jamais — l'hôte est structurellement le slot. Sur ancre = slot, une course a vu l'appel
    // explicite seul n'ouvrir aucune fenêtre, sans explication. Et il n'offre aucune capacité de
    // plus : ni ouverture au premier plan, ni commande à un coup. Un chemin de code sans bénéfice
    // et à preuve incomplète se supprime, il ne se teste pas.
    controller.canStartPictureInPictureAutomaticallyFromInline = true

    self.callViewController = callViewController
    self.projectionHost = projectionHost
    self.controller = controller
    self.host = host

    PipTrace.shared.log(String(
      format: "pip/arme/slot=%.0fx%.0f/possible=%d",
      host.bounds.width, host.bounds.height,
      controller.isPictureInPicturePossible ? 1 : 0))
  }

  /// Déplace la **vue-composant elle-même** dans la fenêtre, jamais ses enfants — voir
  /// `ExpoPictureInPictureView` pour ce qui rend ce déplacement légal.
  private func project() {
    guard let host, let projectionHost else { return }
    guard let parent = host.superview else {
      PipTrace.shared.log("pip/projection/ORPHELINE")
      return
    }

    let index = parent.subviews.firstIndex(of: host) ?? 0
    host.projectionHost = projectionHost
    projectionHost.addSubview(host)
    PipTrace.shared.log("pip/projection/idx=\(index)/enfants=\(host.subviews.count)")
  }

  /// La projection a lieu ici et non à l'ouverture pressentie, parce qu'elle **retire l'ancre de
  /// l'app** : l'hôte est à la fois la vue projetée et la vue source de l'auto-inline. Une fenêtre
  /// déjà ouverte survit à la disparition de son ancre — mesuré, 51 s de contenu vivant sans
  /// fermeture. Une fenêtre en train de s'ouvrir n'a jamais été observée y survivre.
  func pictureInPictureControllerDidStartPictureInPicture(_ controller: AVPictureInPictureController) {
    PipTrace.shared.log("pip/didStart")
    project()
    host?.onStart()
  }

  func pictureInPictureController(
    _ controller: AVPictureInPictureController,
    failedToStartPictureInPictureWithError error: Error
  ) {
    PipTrace.shared.log("pip/ECHEC/\(error.localizedDescription)")
  }

  func pictureInPictureControllerDidStopPictureInPicture(_ controller: AVPictureInPictureController) {
    PipTrace.shared.log("pip/didStop")
  }
}
