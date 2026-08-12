# Routes PiP iOS : capacités réelles, sources et niveaux de confiance

Asset du ticket `01-capacites-videocall-viewcontroller`. Recherche menée le 2026-08-05.

Chaque conclusion porte son niveau de confiance. **Établi** = cité de la doc Apple. **Probable** = convergence de plusieurs sources non-Apple. **À vérifier sur device** = renvoyé au spike.

---

## 1. Peut-on ajouter des `UIView` arbitraires ?

**Mécaniquement : oui. — Établi.**

`AVPictureInPictureVideoCallViewController` hérite directement de `UIViewController` (relations de la doc Apple). L'étape documentée est littéralement un `addSubview` :

```swift
let pipVideoCallViewController = AVPictureInPictureVideoCallViewController()
pipVideoCallViewController.preferredContentSize = CGSize(width: 1080, height: 1920)
pipVideoCallViewController.view.addSubview(sampleBufferVideoCallView)
```

L'API est publique et accepte n'importe quelle `UIView`. Aucune contrainte de type n'est exprimée dans la signature.

**Que ce contenu s'affiche réellement : non garanti. — À vérifier sur device.**

Apple oriente explicitement vers un jeu fermé de vues :

> « You need to add a `UIView` to `AVPictureInPictureVideoCallViewController`, so use `AVCaptureVideoPreviewLayer` or `AVSampleBufferDisplayLayer` depending on your need. In iOS 18 and later, you may also use `MTKView` as your source view. »

Le fait que `MTKView` ait dû être **explicitement autorisé en iOS 18** est le signal le plus inquiétant : si n'importe quelle `UIView` composait correctement, aucune autorisation ne serait nécessaire. Cela suggère que la fenêtre PiP est composée hors-processus et que seules les couches partageables entre processus (IOSurface : `AVSampleBufferDisplayLayer`, `AVCaptureVideoPreviewLayer`, `CAMetalLayer`) s'affichent.

**Contre-indice, en faveur du rendu UIKit ordinaire.** Un fil des forums Apple ([thread 792440](https://developer.apple.com/forums/thread/792440), juillet 2025) affirme :

> « In previous versions of iOS (up to iOS 17), it's possible to show a custom UIView inside the PiP window — for example, a UILabel, UITableView, or other standard UI elements. This works well even when switching between apps. »

Des développeurs mettent donc bien de l'UIKit ordinaire en PiP, et ça marche. Mais ce fil est une source faible : un seul message, **aucune réponse d'Apple**, aucune API nommée, aucun code, et il rapporte justement une régression iOS 18 — les vues custom disparaissent quand une *autre* app démarre un appel vidéo, laissant la fenêtre PiP vide. Statut non résolu.

**Conclusion.** La question ne se tranche pas sur pièces. C'est exactement l'objet du spike : le premier test à faire est un `UILabel` qui s'incrémente, rien d'autre.

---

## 2. Prérequis d'activation

| Prérequis | Verdict | Confiance |
|---|---|---|
| `AVPictureInPictureController.isPictureInPictureSupported()` | Obligatoire. L'init renvoie `nil` si non supporté. | Établi |
| Entitlement `com.apple.developer.avfoundation.multitasking-camera-access` | **Non requis pour nous.** Concerne uniquement l'usage de la *caméra* en PiP, et seulement pour une cible < iOS 16. Marqué déprécié. | Établi |
| Appel actif requis | **Non documenté comme requis.** Apple dit seulement l'inverse — éviter de démarrer le PiP par inadvertance en mettant `contentSource` à `nil` quand l'appel se termine. | Établi |
| Session audio configurée | Nécessaire d'après une source tierce : sans session en lecture de film, « the PiP window won't open when the app moves to the background ». Absent de la doc Apple. | Probable |
| `UIBackgroundModes` | **Non mentionné** dans l'article visio d'Apple. Le PiP de lecture classique exige le mode `audio`. Non confirmé pour cette route. | À vérifier |

Les deux dernières lignes sont le territoire du ticket **Survie du thread JS en arrière-plan sur iOS**, qui est déjà sur la carte et débloqué.

Bonne nouvelle nette : **aucun entitlement soumis à approbation manuelle d'Apple n'est requis** tant qu'on ne touche pas à la caméra. Ça retire le risque le plus lourd que je soupçonnais à la cartographie.

---

## 3. Le contenu est-il interactif ?

**Non. Catégoriquement. — Établi**, cité mot pour mot d'Apple :

> « The PiP window doesn't receive touch events when you use `AVPictureInPictureVideoCallViewController`, so you can't customize the window's user interface by adding buttons. »

Aucun tap, aucun geste ne parvient au contenu. Seuls les contrôles système de la fenêtre PiP répondent. Un composant React Native projeté sera **strictement décoratif** : on le regarde, on ne le touche pas.

Ceci ferme la question restée en brouillard sur la carte.

---

## 4. Que devient la vue côté app ?

**Rien — et c'est la découverte architecturale majeure. — Établi.**

Le modèle d'Apple met en jeu **deux vues distinctes**, pas une vue déplacée :

- `activeVideoCallSourceView` — reste dans l'app, à sa place. Apple : « The system uses the source view to determine the source frame for the PiP animation, and the restore target for either when the user returns to the app or PiP stops. » C'est une **ancre**, pas le contenu.
- La vue du `contentViewController` — c'est *elle* qui s'affiche en PiP, et c'est un objet séparé qu'on construit soi-même.

**Conséquence pour la librairie.** La promesse « projeter n'importe quel élément » ne correspond pas au modèle d'Apple. iOS ne téléporte pas une vue existante dans la fenêtre PiP : il affiche une vue *dédiée*, en s'servant d'une seconde vue comme point d'ancrage pour l'animation et la restauration.

Deux designs d'API en découlent, et il faudra trancher :

- **Projection** — la lib duplique ou réplique l'élément désigné dans la vue PiP. Tient la promesse d'origine, mais impose de résoudre la synchronisation des deux hiérarchies.
- **Vue dédiée** — l'utilisateur déclare explicitement ce qui s'affiche en PiP, l'élément in-app servant d'ancre. Aligné sur iOS, bien plus simple, mais c'est une promesse différente de celle formulée au départ.

Ça reformule le point 5 du ticket **Forme de l'API publique**, qui pose déjà exactement cette question — elle est désormais documentée plutôt que spéculative.

---

## 5. Fréquence de rafraîchissement

**Non documenté. — À vérifier sur device.** Découle directement de la question 1 : si UIKit compose réellement, le rafraîchissement suit le cycle de rendu normal ; s'il faut passer par des sample buffers, c'est nous qui pilotons la cadence et payons la facture CPU.

Fait connexe **établi** : `canStartPictureInPictureAutomaticallyFromInline = true` déclenche le PiP au passage en arrière-plan. En avant-plan, `startPictureInPicture()`. Alimente la question du déclenchement dans le ticket **Contrat entre la librairie et l'app hôte**.

---

## Comparaison des deux routes

| | Route A — `VideoCallViewController` | Route B — `SampleBufferDisplayLayer` |
|---|---|---|
| Contenu arbitraire | Public et direct, mais rendu UIKit non garanti | Oui par construction — on rastérise ce qu'on veut |
| Accès public au conteneur | **Oui**, on instancie le VC soi-même | **Non** — pas de VC exposé |
| Prérequis | Pas d'entitlement (hors caméra) | Idem, plus un `playbackDelegate` |
| Interactivité | Aucune (établi) | Aucune |
| Rafraîchissement | Cycle UIKit, si ça compose | Piloté par nous : boucle de rendu, coût CPU/batterie |
| Effort | Faible si UIKit compose | Élevé : capture, `CVPixelBuffer`, `CMSampleBuffer`, timing |

**Piège documenté sur la route B.** Le guide DEV.to obtient de l'UI arbitraire en poussant un buffer transparent *bidon* dans la couche, puis en injectant les vraies vues dans le view controller de la fenêtre PiP — auquel il accède **par réflexion sur une propriété privée**. L'auteur avertit lui-même que cela « may affect App Store approval ». **Cette voie est disqualifiée pour une librairie OpenSource** : on ne peut pas faire porter un risque de rejet en API privée aux apps de nos utilisateurs.

Autre échec connu de la route B : un rapport Stack Overflow où le rendu marche dans la couche mais où le PiP n'affiche qu'un indicateur de chargement — problème de timing du `playbackDelegate`.

---

## Ce que ça implique pour la suite

1. **Route A d'abord.** Seule route sans API privée offrant un accès public au conteneur.
2. **Le tout premier test du spike** doit être minimal : un `UILabel` qui s'incrémente, ajouté en subview du `AVPictureInPictureVideoCallViewController`. S'il s'affiche et vit, toute la lib devient simple. Sinon, on bascule sur la rastérisation en route B, avec un coût très supérieur.
3. **Le PiP n'est pas interactif** — c'est acquis, à inscrire dans le contrat de la lib.
4. **Aucun entitlement à faire approuver** hors caméra — le risque App Review se déplace vers le seul usage des background modes.

## Sources

- [AVPictureInPictureVideoCallViewController](https://developer.apple.com/documentation/avkit/avpictureinpicturevideocallviewcontroller) — via l'API JSON
- [Adopting Picture in Picture for video calls](https://developer.apple.com/documentation/avkit/adopting-picture-in-picture-for-video-calls) — via l'API JSON ; source de toutes les citations Apple
- [AVPictureInPictureController.ContentSource](https://developer.apple.com/documentation/avkit/avpictureinpicturecontroller/contentsource) — les trois initialiseurs
- [Forums Apple, thread 792440](https://developer.apple.com/forums/thread/792440) — vues custom en PiP, régression iOS 18, sans réponse
- [iOS PiP Implementation Guide, DEV Community](https://dev.to/sylar/ios-picture-in-picture-pip-implementation-guide-3b56) — voie hybride par API privée, session audio
- [PiP from AVSampleBufferDisplayLayer not loading, Stack Overflow](https://stackoverflow.com/questions/69799535/picture-in-picture-from-avsamplebufferdisplaylayer-not-loading) — échec du spinner en route B
