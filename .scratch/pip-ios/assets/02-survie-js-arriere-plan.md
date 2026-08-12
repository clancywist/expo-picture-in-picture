# Survie du thread JS en arrière-plan : ce qui maintient une app iOS en vie

Asset du ticket `02-survie-thread-js-arriere-plan`. Recherche menée le 2026-08-05.

Mêmes niveaux de confiance que l'asset précédent. **Établi** = cité d'Apple. **Probable** = source tierce crédible, non confirmée par Apple. **À vérifier sur device**.

---

## 1. Combien de temps avant la suspension ?

**Cinq secondes. — Établi**, cité mot pour mot :

> « When your app moves to the background, the system calls your app delegate's `applicationDidEnterBackground(_:)` method. **That method has five seconds to perform any tasks and return.** Shortly after that method returns, the system puts your app into the suspended state. »

`beginBackgroundTask(withName:expirationHandler:)` prolonge ce délai, mais Apple **ne documente aucune durée** — il faut lire `backgroundTimeRemaining` à l'exécution. Et l'avertissement est net : « If you don't end your tasks in a timely manner, the system terminates your app. »

Et la règle générale, **établie** :

> « Typically, an app is in a suspended state when it's in the background. However, there are a limited number of background execution modes your app can support that enable it to run when in the background. »

**Conséquence directe sur l'hypothèse de la carte.** Le thread JS de React Native est un thread ordinaire du processus de l'app. Processus suspendu = tous ses threads gelés, JS compris. Il n'existe aucune échappatoire propre à React Native : `HeadlessJS` est Android seulement. **L'hypothèse posée à la cartographie est donc confirmée** — sans background mode, le contenu PiP se fige en quelques secondes.

---

## 2. Quel mode, et faut-il jouer réellement du son ?

**Le mode `audio` est requis pour le PiP. — Établi**, cité d'Apple :

> « Your app also needs this capability to enable advanced playback features like AirPlay streaming and **Picture in Picture playback** on supported platforms. »

Il n'existe **aucun mode `UIBackgroundModes` dédié au PiP**. La liste complète en compte treize et le PiP n'y figure pas : c'est `audio`, que Xcode présente sous le libellé « Audio, AirPlay, and Picture in Picture ».

**Session audio.** Catégorie `.playback`, mode `.moviePlayback`, puis `setActive(_:options:)`. Apple :

> « Enabling this category means your app can play background audio if you're using the Audio, AirPlay, and Picture in Picture background mode. »

**Faut-il émettre du son audible ? Non. — Probable.** La description du mode par Apple dit « The app plays audible content in the background », mais aucune source ne pose l'émission effective comme condition technique. La source production traite l'exigence comme purement déclarative : cocher la capability et régler la session. Symptôme si on l'oublie — et il est traître :

> « If this step is missed, PiP will silently fail to start — no runtime error, just nothing happens. »

Pièges de catégorie, **probable** : `.ambient` et `.soloAmbient` produisent un PiP silencieux ou noir. Pour un appel, `.playAndRecord` + `.videoChat`.

**Le mode `voip` nous est interdit.** Il lèverait certes l'entitlement caméra depuis iOS 18, mais le déclarer sans téléphonie réelle est décrit comme « an automatic reject ». À écarter.

---

## 3. Comment font les libs RN existantes

Couvert seulement en surface ici — c'est le territoire du ticket *État de l'art*, encore ouvert. Ce qui est ressorti au passage :

- Les SDK visio (LiveKit, GetStream, Agora) encapsulent tout le pipeline de frames et déclarent `audio` + `voip`, ce qui est légitime pour eux : ils *font* de la téléphonie.
- Agora documente côté React Native que le système suspend la capture caméra en arrière-plan et que le PiP est requis pour que la vidéo continue.

Aucun de ces cas ne ressemble au nôtre : ils ont tous une justification métier native pour leurs background modes.

---

## 4. Une voie où le contenu reste vivant *sans* JS ?

C'était la question la plus importante du ticket. **Réponse : non, pas pour du contenu piloté par la donnée.**

- **Route B** — il faut activement empiler des `CMSampleBuffer` dans la couche. Cela exige du code qui tourne, donc un processus non suspendu. Aucune ambiguïté.
- **Route A** — notre hiérarchie de vues appartient à notre processus. Suspendu, elle ne se met plus à jour.

**Une échappatoire étroite, non vérifiée.** Les animations Core Animation validées auprès du render server *avant* la suspension peuvent en principe continuer à être évaluées hors du processus : un spinner, une barre de progression à durée connue, une animation en keyframes. Mais cela ne couvre que de l'animation **pré-programmée** — jamais un contenu dont les *valeurs* viennent de la logique applicative. Un chronomètre affichant une durée réelle, un score, un état de livraison : impossible sans processus vivant.

Je n'ai pas pu confirmer ce comportement dans le contexte spécifique du PiP. **À vérifier sur device**, et à ne pas inscrire au contrat de la lib tant que ce n'est pas prouvé.

**Il n'y a donc pas de repas gratuit.** « Contenu vivant » ⇒ processus vivant ⇒ mode `audio` déclaré par l'app hôte.

---

## 5. Ce que ça impose au contrat de la librairie

L'app hôte devra :

1. Déclarer le background mode **Audio, AirPlay, and Picture in Picture**. La lib peut le faire automatiquement via son config plugin.
2. Configurer et activer une session audio `.playback` / `.moviePlayback`. Automatisable côté natif par la lib.
3. **Assumer la déclaration devant App Review** — et ça, aucune lib ne peut le faire à la place de l'utilisateur.

Le point 3 restreint le marché réel bien plus que prévu. Les candidats naturellement légitimes sont les apps qui possèdent *déjà* le mode `audio` — lecteurs média, podcasts, apps d'appel. Pour une app de e-commerce voulant afficher un suivi de livraison en PiP, la déclaration est difficile à justifier.

---

## ⚠️ Découverte hors périmètre de ce ticket, à traiter d'urgence

La source production classe le PiP parmi « the top three causes of App Store rejections we see on video apps », et énumère cinq motifs. Le second vise **exactement notre cas d'usage v1** :

> « **Non-video content** — floating widgets, tickers, note overlays, game HUDs are rejected; `ActivityKit` Live Activities is suggested instead. »

Or la v1 visait « UI React Native arbitraire : timer, lecteur, carte, score de match, suivi de livraison » — c'est mot pour mot la liste des contenus décrits comme rejetés.

C'est une source tierce, pas Apple, et ce sont des retours d'expérience et non une règle citable. Mais c'est spécifique, et cela converge avec le positionnement d'Apple qui traite le PiP comme une fonctionnalité vidéo.

**Cela ne relève pas de ce ticket** — c'est le ticket *Contraintes App Review pour un PiP non-vidéo*, débloqué et sur la frontière. Mais l'enjeu n'est plus une contrainte à documenter : c'est la viabilité de la destination. La piste `ActivityKit` / Live Activities mérite d'y être examinée comme alternative sérieuse.

---

## Autres faits utiles récoltés au passage

- **Référence forte obligatoire** : « `AVPictureInPictureController` deallocates silently if it is a local variable or a weak property » — le PiP ne démarre pas, aucun délégué ne se déclenche. Bug classique, à éviter dès le spike.
- **`MTKView` et `GLKView` décrits comme non supportés**, à mirrorer dans `AVSampleBufferDisplayLayer` — en tension avec l'annonce Apple d'un `MTKView` autorisé en iOS 18. À trancher sur device si on va sur cette voie.
- **Back-pressure route B** : sans vérifier `isReadyForMoreMediaData` ni utiliser un pool de pixel buffers, la mémoire enfle jusqu'au kill ou au gel de la fenêtre.
- **Restauration** : l'absence de `restoreUserInterface` est un motif de rejet sous la guideline 4.0.

## Sources

- [Extending your app's background execution time](https://developer.apple.com/documentation/uikit/extending-your-app-s-background-execution-time) — les cinq secondes, `beginBackgroundTask`
- [Configuring background execution modes](https://developer.apple.com/documentation/xcode/configuring-background-execution-modes) — les treize modes et leurs descriptions
- [UIBackgroundModes](https://developer.apple.com/documentation/bundleresources/information-property-list/uibackgroundmodes) — liste des valeurs
- [Configuring your app for media playback](https://developer.apple.com/documentation/AVFoundation/configuring-your-app-for-media-playback) — mode `audio` requis pour le PiP, session `.playback`
- [Picture-in-Picture on iOS, Fora Soft](https://www.forasoft.com/blog/article/picture-in-picture-mode-on-ios-implementation-and-peculiarities-1662) — source production : motifs de rejet, pièges de session audio, back-pressure
