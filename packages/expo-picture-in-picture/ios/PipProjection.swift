import AVKit
import ExpoModulesCore
import UIKit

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

/// Ce qu'AVKit sait de la projection, et rien de plus. Le support du device n'en fait pas partie :
/// c'est une capacité qui se lit une fois, pas un état qui change.
struct PipStateFlags: Equatable {
  let isPossible: Bool
  let isActive: Bool

  var payload: [String: Any] {
    ["isPossible": isPossible, "isActive": isActive]
  }
}

/// L'armement impératif sans hôte monté est une **erreur de développeur** : la lib ne sait pas quoi
/// armer, et aucune attente ne le réparera. Les indisponibilités d'environnement, elles, ne lèvent
/// jamais — elles se lisent dans l'état.
final class MissingHostException: Exception {
  override var reason: String {
    "start() n'a trouvé aucun hôte <PictureInPicture> monté. Monter l'hôte avant d'armer — "
      + "au-dessus de la navigation, occupant un rectangle non nul à l'écran."
  }
}

/// Un seul hôte par app, donc une seule projection : la cible d'un armement est sans ambiguïté.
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

  private let stateLock = NSLock()
  private var published = PipStateFlags(isPossible: false, isActive: false)

  /// L'état publié, et non celui d'AVKit : le JS le lit de façon synchrone depuis son propre thread,
  /// alors qu'un contrôleur ne se lit que sur le thread principal.
  var state: PipStateFlags {
    stateLock.lock()
    defer { stateLock.unlock() }
    return published
  }

  var onStateChange: ((PipStateFlags) -> Void)?

  /// **Une seule intention d'armement pour toute l'app.** `autoEnter`, `start()` et `stop()` la
  /// posent tous les trois, parce qu'il n'y a qu'un seul mécanisme natif dessous. La tenir ici, et
  /// non sur la vue, est ce qui rend les trois surfaces indissociables : laissée sur la prop, elle
  /// ferait défaire un `stop()` par la passe de layout suivante — l'hôte dit encore `autoEnter` — et
  /// le désarmement ne durerait pas jusqu'à la sortie suivante, qui est la seule chose qu'il promet.
  ///
  /// Thread principal uniquement : elle n'est lue que depuis le layout et les fonctions du module,
  /// qui y courent toutes.
  private(set) var isArmed = false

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

    callViewController.preferredContentSize = Self.windowContentSize(for: host)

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

    // **KVO, jamais de sondage** : ces deux booléens changent sans que la lib ait la main —
    // l'ancre qui revient dans le viewport relève `isPictureInPicturePossible` toute seule. Les
    // observer est le seul moyen de tenir l'état de l'app à jour sans payer une boucle.
    //
    // `.initial` publie l'état du contrôleur neuf sans qu'un second chemin ait à le faire ; il tire
    // pendant l'`observe`, donc **après** l'affectation ci-dessus et jamais avant.
    possibleObservation = controller.observe(
      \.isPictureInPicturePossible, options: [.initial, .new]
    ) { [weak self] _, _ in self?.publishState() }
    activeObservation = controller.observe(
      \.isPictureInPictureActive, options: [.initial, .new]
    ) { [weak self] _, _ in self?.publishState() }

    PipTrace.shared.log(String(
      format: "pip/arme/slot=%.0fx%.0f/possible=%d",
      host.bounds.width, host.bounds.height,
      controller.isPictureInPicturePossible ? 1 : 0))
  }

  /// Pose ou défait l'intention d'armement, d'où qu'elle vienne.
  ///
  /// Armer prend effet sur-le-champ quand l'hôte est déjà posé : attendre la passe de layout
  /// suivante ferait dépendre l'armement d'un événement qui n'a aucune raison de venir. Quand il ne
  /// l'est pas — ancre encore à 0×0, hors fenêtre — l'armement n'échoue pas pour autant : il est
  /// simplement repris à la première passe qui pose un rectangle.
  func setArmed(_ armed: Bool) {
    guard armed != isArmed else { return }
    isArmed = armed

    if armed {
      ExpoPictureInPictureView.current?.armIfPossible()
    } else {
      disarm()
    }
  }

  /// L'armement impératif. **Il arme, il ne projette pas** : AVKit n'ouvre la fenêtre que pendant la
  /// transition vers l'arrière-plan, jamais au premier plan. Un `start()` qui ne fait rien à l'écran
  /// est le comportement attendu, et c'est le premier malentendu que rencontrera un utilisateur.
  ///
  /// La seule chose qui lève ici est l'erreur de développeur. **Une indisponibilité d'environnement
  /// ne lève jamais** — device incapable, ancre disqualifiée : elles se lisent dans l'état, et un
  /// armement qu'elles refusent se rattrape tout seul dès que la condition revient.
  func armImperatively() throws {
    guard ExpoPictureInPictureView.current != nil else { throw MissingHostException() }
    setArmed(true)
  }

  /// Désarme — c'est-à-dire défait l'abonnement, et non ferme la fenêtre.
  ///
  /// **`stopPictureInPicture()` ne désarme pas.** Il ferme la fenêtre en cours, en passant par le
  /// délégué de restitution, et elle **se rouvre à la sortie suivante** : un armement rouvre la
  /// fenêtre à chaque passage en arrière-plan, indéfiniment, et survit à une fermeture demandée par
  /// l'utilisateur. Sans ce chemin-ci, l'utilisateur qui dépingle ne peut plus s'en débarrasser.
  /// **Détruire le contrôleur est le seul désarmement réel établi**, et c'est ce que fait ce code.
  ///
  /// **`onStop` n'est pas tiré d'ici, et c'est une décision.** Cet événement dit qu'iOS a fermé la
  /// fenêtre ; désarmer est l'acte de l'app elle-même, et elle n'a pas à s'en apprendre la nouvelle.
  /// En tirer un ici doublerait par ailleurs celui qu'un `didStop` de fin de vie du contrôleur
  /// pourrait encore livrer — ce que la fenêtre devient à sa destruction n'est pas établi.
  private func disarm() {
    guard controller != nil else { return }

    // La vue rentre **avant** que le contrôleur ne meure : `didStop` ne viendrait plus la chercher,
    // et elle resterait orpheline dans une fenêtre morte. Le chemin est idempotent, et ce second
    // appelant est la raison pour laquelle il doit le rester.
    restoreProjectedView()

    // Un retour demandé et resté sans réponse retiendrait iOS et, une fois le contrôleur détruit, sa
    // continuation survivrait à ce qu'elle devait fermer.
    finishRestore()

    controller?.canStartPictureInPictureAutomaticallyFromInline = false
    possibleObservation = nil
    activeObservation = nil
    controller = nil
    callViewController = nil
    projectionHost = nil
    self.host = nil

    // Les observations meurent avec le contrôleur : sans cette publication, l'app resterait sur le
    // dernier état d'un contrôleur qui n'existe plus.
    publishState()

    PipTrace.shared.log("pip/desarme")
  }

  /// `AVPictureInPictureVideoCallViewController` est un `UIViewController` nu, sans API propre :
  /// `preferredContentSize` est le seul levier de taille de la fenêtre. Et la fenêtre n'en emporte
  /// que la **forme** — iOS choisit librement l'échelle, de 145 à 418 px de large sur les relevés —
  /// mais il ne clampe pas : 5,417 demandé rend 5,429, et 0,400 rend 0,399.
  ///
  /// Le repli du slot nul n'existe pas, et son absence est délibérée : l'armement attend une passe
  /// de layout qui pose un rectangle non nul, donc aucun chemin n'arrive ici avec un slot à zéro.
  private static func windowContentSize(for host: ExpoPictureInPictureView) -> CGSize {
    let slot = host.bounds.size
    guard let ratio = host.windowAspectRatio, ratio > 0 else { return slot }
    return CGSize(width: slot.height * ratio, height: slot.height)
  }

  /// Relit la forme demandée — le slot a pu être redimensionné, l'app a pu imposer un ratio.
  ///
  /// **Jamais pendant la projection** : `bounds` est alors celui de la fenêtre PiP et non du slot,
  /// et en dériver le ratio le ferait se poursuivre lui-même à chaque passe.
  func updateWindowRatio() {
    guard let callViewController, let host, host.projectionHost == nil else { return }

    let size = Self.windowContentSize(for: host)
    guard size != callViewController.preferredContentSize else { return }
    callViewController.preferredContentSize = size

    PipTrace.shared.log(String(format: "pip/ratio/%.0fx%.0f", size.width, size.height))
  }

  /// Publie l'état vers l'app — **thread principal uniquement**, c'est là que KVO et AVKit vivent.
  ///
  /// Un état inchangé n'écrit ni n'émet rien : l'observable est événementiel, et republier à
  /// l'identique ferait re-rendre l'arbre de l'app pour rien.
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
      "pip/etat/poss=\(flags.isPossible ? 1 : 0)/act=\(flags.isActive ? 1 : 0)")
    onStateChange?(flags)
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
    projection = Projection(parent: parent, index: index, frame: host.frame)
    host.projectionHost = projectionHost
    projectionHost.addSubview(host)
    PipTrace.shared.log("pip/projection/idx=\(index)/enfants=\(host.subviews.count)")
  }

  /// Rend la vue à son parent React, à l'index d'origine — garantie 3.
  ///
  /// **Idempotent, et il doit le rester** : `didStop` en est aujourd'hui le seul appelant, mais il
  /// arrive aussi quand `project()` a renoncé sur `ORPHELINE`, et le désarmement l'appellera à son
  /// tour.
  ///
  /// Le prototype ne restituait que dans son propre désarmement ; la fermeture étant
  /// déclenchable par l'utilisateur à tout instant sans que la lib ait la main, la vue est restée
  /// orpheline dans un contrôleur fermé pendant 2 min 24 s, l'arbre React troué tout ce temps.
  func restoreProjectedView() {
    guard let projection, let host else { return }
    self.projection = nil
    host.projectionHost = nil

    // Fabric ne repose le frame que lorsque l'arbre d'ombre bouge, et il n'a pas bougé : la
    // projection l'a écrasé côté natif, dans son dos. Sans cette reprise la vue revient à sa place
    // aux dimensions de la fenêtre PiP, et l'écran de l'app n'est pas « intact ».
    host.frame = projection.frame

    guard let parent = projection.parent else {
      PipTrace.shared.log("pip/restitution/PARENT-ABSENT")
      return
    }

    // La fratrie a pu changer pendant la projection : l'index d'origine peut désormais dépasser.
    let index = min(projection.index, parent.subviews.count)
    parent.insertSubview(host, at: index)
    PipTrace.shared.log("pip/restitution/idx=\(index)")
  }

  /// La garde de démontage — garantie 4. React s'apprête à détruire l'hôte : la vue projetée rentre
  /// d'abord, et le démontage se poursuit ensuite sur une vue rangée à sa place.
  ///
  /// L'entrée est tracée pour l'œil qui lit la trace brute, entre les deux `willMove` qui montrent
  /// la vue rentrer puis mourir. Le dépouillement, lui, ne la lit pas : il juge l'ordre de ces
  /// mouvements-là, et c'est ce qui lui permet de rendre un verdict sur une lib sans garde.
  func prepareUnmount() {
    PipTrace.shared.log("pip/demontage/garde")
    restoreProjectedView()
  }

  /// Répond au système. La lib répond **toujours** « restauré », après le callback de l'app : le
  /// booléen est sans effet observable sur cette route — `false` et `true` sont séparés de 7 ms sur
  /// le `didStop` qui suit — et répondre n'est jamais à la charge de l'app.
  func finishRestore() {
    guard let completion = restoreCompletion else { return }
    restoreCompletion = nil
    PipTrace.shared.log("pip/restauration/repondue")
    completion(true)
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

  /// L'utilisateur a tapé la fenêtre pour revenir dans l'app. **Il n'y a aucun bouton « revenir à
  /// l'app » dans la fenêtre : la fenêtre entière est ce bouton**, et ce délégué est le seul avis
  /// que l'app en reçoive. Elle s'en sert pour naviguer ; c'est la lib qui répond au système.
  ///
  /// Tant que la réponse n'est pas venue, iOS ne ferme pas — donc `didStop` ne vient pas, donc la
  /// vue reste hors de l'arbre React. Sans app à prévenir, on répond sur-le-champ.
  func pictureInPictureController(
    _ controller: AVPictureInPictureController,
    restoreUserInterfaceForPictureInPictureStopWithCompletionHandler completionHandler: @escaping (Bool) -> Void
  ) {
    PipTrace.shared.log("pip/restauration/demandee")
    guard let host else {
      completionHandler(true)
      return
    }
    restoreCompletion = completionHandler
    host.onRestoreRequested()
  }

  /// La restitution est ici, et pas seulement sur le chemin de fermeture que la lib déclenche :
  /// c'est le seul délégué que tous les chemins traversent.
  func pictureInPictureControllerDidStopPictureInPicture(_ controller: AVPictureInPictureController) {
    PipTrace.shared.log("pip/didStop")
    restoreProjectedView()
    host?.onStop()
  }
}
