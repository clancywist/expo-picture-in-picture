# Capacités réelles de `AVPictureInPictureVideoCallViewController`

Type: research
Status: resolved
Blocked by: —

## Question

La route A consiste à re-parenter une vraie `UIView` (donc un sous-arbre React Native) dans la fenêtre PiP, via :

```swift
init(activeVideoCallSourceView: UIView,
     contentViewController: AVPictureInPictureVideoCallViewController)
```

Cet initialiseur est confirmé (iOS 15+, vérifié sur l'API JSON d'Apple). Ce qui ne l'est pas :

1. Peut-on ajouter des `UIView` **arbitraires** à la hiérarchie de ce view controller, ou Apple attend-il strictement une couche vidéo ?
2. Quelles sont les **exigences d'activation** : `UIBackgroundModes` (`audio` ? `voip` ?), entitlement (`com.apple.developer.avfoundation.multitasking-camera-access` ?), catégorie de session audio, présence d'un appel actif ?
3. Le contenu affiché est-il **interactif** (taps et gestes délivrés à la vue) ou inerte sous les seuls contrôles système ?
4. Que devient la vue côté app pendant qu'elle est dans le PiP — reste-t-elle dans la hiérarchie d'origine, ou est-elle réellement déplacée ?
5. À quelle fréquence la fenêtre PiP est-elle rafraîchie, et le rendu suit-il les mutations de la vue en temps réel ?

Comparer avec la route B (`init(sampleBufferDisplayLayer:playbackDelegate:)`) sur ces mêmes cinq points, pour pouvoir trancher plus tard en connaissance de cause.

Produire un résumé markdown lié à ce ticket. Sourcer via l'API JSON d'Apple (voir les Notes de la carte) et la session WWDC « Adopting Picture in Picture for video calls ».

## Answer

Asset : [Routes PiP iOS : capacités réelles, sources et niveaux de confiance](../assets/01-routes-pip-ios.md)

**La route A est retenue comme candidate, mais son point décisif reste ouvert et bascule sur le spike.**

1. **UIView arbitraires** — l'API les accepte : `AVPictureInPictureVideoCallViewController` hérite de `UIViewController` et l'étape documentée est un `addSubview`. Mais Apple oriente vers un jeu fermé (`AVSampleBufferDisplayLayer`, `AVCaptureVideoPreviewLayer`, `MTKView` en iOS 18+), et le fait que `MTKView` ait dû être *explicitement autorisé* suggère une composition hors-processus limitée aux couches partageables. À l'inverse, des développeurs rapportent afficher `UILabel` et `UITableView` en PiP jusqu'à iOS 17. Non tranchable sur pièces → premier test du spike.

2. **Prérequis** — `isPictureInPictureSupported()` obligatoire. **Aucun entitlement soumis à approbation d'Apple** tant qu'on ne touche pas à la caméra : celui que je soupçonnais ne concerne que la caméra et est déprécié. Aucun appel actif requis. Session audio probablement nécessaire, background modes non documentés sur cette route → relève du ticket *Survie du thread JS en arrière-plan sur iOS*.

3. **Interactivité — non, définitivement.** Apple : « The PiP window doesn't receive touch events when you use `AVPictureInPictureVideoCallViewController` ». Le contenu projeté est strictement décoratif.

4. **La vue côté app ne bouge pas.** Le modèle d'Apple met en jeu **deux vues** : une vue source qui reste en place et ne sert que d'ancre à l'animation et à la restauration, et la vue du content view controller, seule affichée en PiP. iOS ne téléporte donc pas une vue existante — ce qui heurte de front la formulation « projeter n'importe quel élément » et reformule l'arbitrage projection / vue dédiée du ticket *Forme de l'API publique*.

5. **Rafraîchissement** — non documenté, découle de (1). `canStartPictureInPictureAutomaticallyFromInline` déclenche le PiP au passage en arrière-plan.

**Route B écartée dans sa variante « UI arbitraire ».** La seule technique connue pour y injecter de vraies vues passe par une **API privée atteinte par réflexion** — inacceptable pour une librairie dont les utilisateurs porteraient le risque de rejet. La route B reste valide en repli, mais alors par rastérisation (`CVPixelBuffer` / `CMSampleBuffer`), à coût nettement supérieur.
