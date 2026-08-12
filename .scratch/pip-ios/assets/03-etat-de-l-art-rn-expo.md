# État de l'art : le PiP dans l'écosystème React Native / Expo

Asset du ticket `03-etat-de-l-art-pip-rn-expo`. Recherche menée le 2026-08-05.

Mêmes niveaux de confiance que l'asset du ticket `01`. **Établi** = lu dans le code source ou cité d'Apple. **Probable** = convergence de sources non-Apple. **À vérifier sur device** = renvoyé au spike.

---

## 0. Note d'outillage — le harnais était sous-estimé

Les Notes de la carte décrivaient un environnement de recherche très contraint. **C'est faux, et ça a changé la profondeur de ce ticket.**

| Outil | État réel | Ce que ça ouvre |
|---|---|---|
| `curl` depuis Bash | **Accès réseau complet** | `raw.githubusercontent.com`, registre npm, API npm downloads — lecture directe du code source de n'importe quel dépôt |
| `gh` CLI | **Authentifié** (compte `clancywist`) | `search/code` sur tout GitHub, lecture des issues et de leurs fils de commentaires |
| WebFetch sur les forums Apple | **Fonctionne** | La note « developer.apple.com revient vide » ne vaut que pour les pages de *documentation* rendues en JS, pas pour `/forums/thread/` |
| `lite.duckduckgo.com` via `curl` | **Captcha** | Ne marche que via WebFetch — l'inverse de ce que la note laissait croire |

Conséquence : ce ticket n'a pas été mené par recherche web mais **par lecture de code source et de fils d'issues**, ce qui est une source d'un tout autre niveau de preuve. À reporter dans les Notes de la carte.

---

## 1. `expo-video` — quelle route, et qu'est-ce qui est réutilisable ?

**Route : la plus haut niveau des trois. — Établi**, lu dans [`VideoView.swift`](https://github.com/expo/expo/blob/main/packages/expo-video/ios/VideoView.swift).

`expo-video` n'instancie **ni** `AVPictureInPictureController`, **ni** `AVPictureInPictureVideoCallViewController`. Il pose un drapeau sur `AVPlayerViewController` et laisse AVKit tout faire :

```swift
playerViewController.allowsPictureInPicturePlayback = allowPictureInPicture
playerViewController.canStartPictureInPictureAutomaticallyFromInline = startPictureInPictureAutomatically
```

**Le code du PiP lui-même n'est donc pas réutilisable** : il n'existe pas. Tout repose sur l'existence d'un `AVPlayer` qui lit une vidéo. Il n'y a rien à en reprendre pour de l'UI arbitraire.

**En revanche, trois précédents s'en dégagent, et ils sont directement exploitables.**

### 1a. Le config plugin — patron à copier presque tel quel

[`withExpoVideo.ts`](https://github.com/expo/expo/blob/main/packages/expo-video/plugin/src/withExpoVideo.ts) fait exactement ce que notre lib devra faire, et le fait de façon idempotente et réversible :

```ts
const shouldEnableBackgroundAudio = supportsBackgroundPlayback || supportsPictureInPicture;
if (shouldEnableBackgroundAudio && !currentBackgroundModes.includes('audio')) {
  config.modResults.UIBackgroundModes = [...currentBackgroundModes, 'audio'];
} else if (!shouldEnableBackgroundAudio) {
  config.modResults.UIBackgroundModes = currentBackgroundModes.filter((mode) => mode !== 'audio');
}
```

Deux enseignements. D'abord, **activer le PiP suffit à déclencher le mode `audio`** — pas besoin d'une option de lecture en fond distincte ; Expo considère les deux comme le même besoin. Ensuite, le plugin **retire** le mode quand l'option est désactivée, et ne fait rien du tout quand elle est `undefined` : c'est la bonne hygiène pour ne pas polluer l'`Info.plist` d'une app qui n'utilise pas la fonctionnalité. Alimente directement le partage de responsabilités du ticket `06`.

### 1b. La politique de session audio — et un écart révélateur

Dans [`VideoManager.swift`](https://github.com/expo/expo/blob/main/packages/expo-video/ios/VideoManager.swift) :

```swift
try audioSession.setCategory(.playback, mode: .moviePlayback, options: audioSessionCategoryOptions)
...
let isOutputtingAudio = videoPlayers.allObjects.contains { $0.isPlaying && !$0.isMuted }
if isOutputtingAudio || doNotMixOverride {
  try audioSession.setActive(true)
}
```

**`expo-video` n'active la session que si du son sort réellement** (`isPlaying && !isMuted`). Une vidéo muette en PiP tourne donc avec une session **configurée mais non activée**. Rapproché de l'amendement du ticket `04` — « le mode `audio` ne maintient éveillé que *while your audio session is active* » — cela fournit un **test décisif à coût nul, sans écrire une ligne de natif** : lire une vidéo **muette** avec `expo-video` en PiP, passer en arrière-plan, et regarder si l'image continue d'avancer. Voir la section « Ce que ça change ».

Le module expose aussi un enum [`AudioMixingMode`](https://github.com/expo/expo/blob/main/packages/expo-video/ios/Enums/AudioMixingMode.swift) (`mixWithOthers` / `duckOthers` / `doNotMix` / auto) — c'est exactement l'arbitrage laissé en brouillard sur la carte, déjà résolu par Expo sous forme d'option utilisateur plutôt que de choix imposé. Précédent à reprendre.

### 1c. Le nommage de l'API publique — précédent fort pour le ticket `07`

D'après [`VideoView.types.ts`](https://github.com/expo/expo/blob/main/packages/expo-video/src/VideoView.types.ts) :

| Surface | Forme |
|---|---|
| Props | `allowsPictureInPicture`, `startsPictureInPictureAutomatically` |
| Événements | `onPictureInPictureStart`, `onPictureInPictureStop` |
| Impératif (ref) | `startPictureInPicture()`, `stopPictureInPicture()` |
| Config plugin | `supportsPictureInPicture` |

S'aligner sur ces noms est gratuit et rend la lib immédiatement familière à tout utilisateur d'Expo. La doc y note aussi, **établi** : « **Only one player can be in Picture in Picture (PiP) mode at a time.** »

---

## 2. Les libs communautaires

Le recensement fait apparaître une ligne de partage que le nom des paquets masque : **le vrai PiP système contre la fausse fenêtre flottante intégrée à l'app.**

| Paquet / dépôt | iOS | Nature | Statut |
|---|---|---|---|
| [`react-native-webrtc`](https://github.com/react-native-webrtc/react-native-webrtc) | **Oui — route A** | PiP système, `AVPictureInPictureVideoCallViewController` | v124.0.8, **322 202 téléchargements/semaine** (28 juil.–3 août 2026). Voir §3 |
| [`expo-pip`](https://github.com/EdgarJMesquita/expo-pip) | Non | **Android uniquement**, assumé dans la description | ★20, v2.1.0, avr. 2026 |
| `react-native-pip-android`, `@videosdk.live/react-native-pip-android`, `react-native-pip-mode` | Non | Android | — |
| [`react-native-pip-view`](https://github.com/arekkubaczkowski/react-native-pip-view) | — | **Faux PiP** : « mimicking the iOS native PiP window behavior – *all within your app* » | ★37, juin 2026 |
| `livekit/client-sdk-react-native` | **Non** | `AVPictureInPicture` : **0 occurrence**. Le `pictureInPicture = false` repéré est un champ de compatibilité de l'interface web `HTMLVideoElement`, pas une fonctionnalité | — |
| `GetStream/stream-video-react-native` | **Non** | `PictureInPicture` : 0 occurrence | — |

Deux corrections à la carte, qui supposait le contraire :

- **Les SDK visio RN ne font pas tous du PiP.** LiveKit et Stream n'en ont **aucun** côté iOS natif. La supposition « les SDK WebRTC embarquent leur propre PiP » n'est vraie que de `react-native-webrtc` — dont LiveKit dépend par ailleurs, ce qui explique peut-être qu'il n'en ait pas besoin en propre.
- **Le nom npm `expo-pip` est déjà pris** — par une lib Android, active, mise à jour en avril 2026. Le répertoire de travail de cette carte porte pourtant ce nom. À trancher au moment du nommage.

---

## 3. Existe-t-il une tentative de PiP d'UI React Native arbitraire ?

**Comme lib publiée : non, aucune. Comme mécanisme en production : oui, et il fonctionne. — Établi**, lu dans le code.

C'est la découverte centrale du ticket. `react-native-webrtc` expose une « fallback view » — la vue montrée quand la caméra est coupée — et la façon dont elle est câblée est exactement ce que notre librairie doit faire.

[`RTCVideoViewManager.m:154`](https://github.com/react-native-webrtc/react-native-webrtc/blob/master/ios/RCTWebRTC/RTCVideoViewManager.m) :

```objc
- (void)insertReactSubview:(UIView *)subview atIndex:(NSInteger)atIndex {
    // All subviews are treated as fallback views
    [_pipController insertFallbackView:subview];
}
```

Et [`PIPController.m`](https://github.com/react-native-webrtc/react-native-webrtc/blob/master/ios/RCTWebRTC/PIPController.m), 234 lignes, route A intégrale :

```objc
_pipCallViewController = [[AVPictureInPictureVideoCallViewController alloc] init];
[self addToCallViewController:_fallbackView];        // -> [_pipCallViewController.view addSubview:view]
_contentSource = [[AVPictureInPictureControllerContentSource alloc]
    initWithActiveVideoCallSourceView:sourceView
                contentViewController:_pipCallViewController];
_pipController = [[AVPictureInPictureController alloc] initWithContentSource:_contentSource];
_pipController.canStartPictureInPictureAutomaticallyFromInline = YES;
```

**Les enfants React Native d'un `<RTCPIPView>` sont donc versés tels quels, en tant qu'`UIView` ordinaires, dans la hiérarchie du view controller PiP.** Côté JS, [`RTCPIPView.tsx`](https://github.com/react-native-webrtc/react-native-webrtc/blob/master/src/RTCPIPView.tsx) en fait une simple prop :

```tsx
<RTCPIPView iosPIP={{ startAutomatically: true, preferredSize: {...}, fallbackView: <MonComposant /> }} />
```

### Preuve que ça s'affiche vraiment

L'API pourrait exister et ne rien afficher — c'était précisément la crainte du ticket `01`. Deux témoignages de tiers l'écartent.

**[Issue #1673](https://github.com/react-native-webrtc/react-native-webrtc/issues/1673)** (fév. 2025, fermée) — un utilisateur se plaint que sa fallback view se dimensionne mal :

> « the width and height of fallback view is not relative to the PiP frame […] **the view is not visible unless I give a numeric width and height** »

Une plainte de *mise en page* est la meilleure preuve possible de *rendu* : on ne débat pas des pourcentages d'une vue qui ne s'afficherait pas. Et elle livre au passage une contrainte de conception exploitable : **le sous-arbre RN perd son contexte de layout Yoga** en passant dans le view controller PiP, donc les dimensions relatives ne résolvent plus. Des dimensions numériques explicites sont nécessaires. À verser au ticket `07`.

**[Issue #1675](https://github.com/react-native-webrtc/react-native-webrtc/issues/1675)** (fév. 2025, fermée) — un développeur pousse le mécanisme jusqu'à notre cas d'usage : il désactive complètement la vue vidéo pour n'afficher **que** la fallback view, et y compose plusieurs flux « comme dans une app React Native, à la Google Meet / Zoom ». Il conclut : « **I made it work.** »

### Les deux réserves, qui comptent autant

**Le mainteneur ne soutient pas cet usage.** Réponse de `saghul` dans ce même fil :

> « Just render the PiP view and pass the correct streamURL. **We don't support arbitrary compositions there.** »

La fallback view est conçue comme un carton statique (un avatar quand la caméra est coupée), pas comme une surface de composition. Notre librairie consisterait donc à **produire industriellement un usage que le seul précédent en production qualifie de non supporté**. C'est simultanément sa raison d'être — le trou est réel — et son risque de maintenance : ce mécanisme n'a aucune garantie de stabilité, ni d'Apple, ni de `react-native-webrtc`.

**Rien ne prouve encore que du contenu *UIKit* se mette à jour en arrière-plan.** Le problème initial de l'issue #1675 était de la **vidéo** figée, et le correctif fut de remplacer `CAMetalLayer` par une vue adossée à `AVSampleBufferDisplayLayer`. L'auteur en tire :

> « there's no way `CAMetalLayer` will render video when app is in the background »

**Cette affirmation est à prendre avec précaution.** Il l'étaie par le [fil Apple 756206](https://developer.apple.com/forums/thread/756206), que j'ai lu : **ce fil ne dit pas cela.** Il porte sur l'usage GPU comparé de `CAMetalLayer` et `AVSampleBufferDisplayLayer`, et la réponse de l'ingénieur DTS d'Apple ne traite que de performance — le comportement en arrière-plan n'y est **abordé nulle part**. La seule mention voisine est une prémisse de l'auteur du fil, non d'Apple : « Since MTKView (CAMetalLayer) cannot be used in PiP mode… » (mai 2024, donc avant l'autorisation de `MTKView` en iOS 18 relevée au ticket `01`).

Le constat empirique du développeur tient — il a résolu son problème en changeant de couche. La *source* qu'il invoque ne le soutient pas. **Confiance : probable, non établi.** Et surtout : personne, dans tout ce qui a été lu, n'a démontré une vue **UIKit ordinaire qui continue de se mettre à jour** pendant que l'app est en arrière-plan. C'est le trou de preuve qui reste, et il coïncide exactement avec le mur du ticket `02`.

---

## 4. Implémentations natives iOS (hors React Native)

| Projet | Route | Ce qu'on en retire |
|---|---|---|
| [`UIPiPView`](https://github.com/uakihir0/UIPiPView) ★254 (dernier commit févr. 2023) | **Rastérisation** | La référence de la route B. Voir ci-dessous |
| [`swiftui-pipify`](https://github.com/getsidetrack/swiftui-pipify) ★210 | Rastérisation | **Archivé** (nov. 2024). Déjà relevé au ticket `04` |
| [`GlobalRefresh-PiP`](https://github.com/Yoroin/GlobalRefresh-PiP) ★124 (juil. 2026) | **Route A** | Overlay à contenu arbitraire, activement maintenu. Voir ci-dessous |
| [`baju0218/swiftui-picture-in-picture`](https://github.com/baju0218/swiftui-picture-in-picture) ★1 | — | Trop jeune et trop peu adopté pour faire foi |

### `UIPiPView` — la mécanique de la route B, chiffrée

Le README est explicite sur le coût, et c'est la donnée la plus utile :

> « The screen refresh is a relatively heavy process because the `UIView` is converted to a `CMSampleBuffer` **via a `UIImage`**. Therefore, if the `UIView` is complex, the update processing **may not be able to keep up**, or it may affect other processing. »

Chaîne `UIView` → `UIImage` → `CMSampleBuffer`, poussée par un `Timer` à l'intervalle demandé (60 im/s par défaut), avec une variante `startPictureInPictureWithManualCallRender()` pour piloter le rafraîchissement à la main. Deux contraintes **établies** énoncées noir sur blanc : le **background mode `audio` est requis**, et **le PiP ne fonctionne pas sur simulateur, uniquement sur device réel** — ce dernier point tranche par avance une partie de l'item « stratégie de test » laissé en brouillard sur la carte.

**Le point le plus important est dans le code, pas dans le README** ([`UIPiPView.swift:60`](https://github.com/uakihir0/UIPiPView/blob/main/UIPiPView/Classes/UIPiPView.swift)) :

```swift
let session = AVAudioSession.sharedInstance()
try! session.setCategory(.playback, mode: .moviePlayback)
try! session.setActive(true)
```

**La lib de référence active une session audio `.playback` et ne joue jamais le moindre son.** C'est mot pour mot le motif de rejet documenté au ticket `04` (« declares support for audio […] but still did not include features that require persistent audio », guideline 2.5.4). Autrement dit : **la seule technique connue pour tenir le PiP vivant est précisément celle qu'Apple rejette quand elle la voit.** Le contraste avec `expo-video` — qui n'active la session que si du son sort réellement — est la donnée la plus structurante de ce ticket.

### `GlobalRefresh-PiP` — la route A pour du contenu arbitraire, maintenue

Outil de la communauté chinoise, en développement actif, qui utilise `AVPictureInPictureVideoCallViewController` pour un overlay flottant à contenu arbitraire — le dépôt contient un téléprompteur défilant et un chronomètre. Il se présente comme « a reference for developers who want to build a custom-height PiP overlay using `AVPictureInPictureVideoCallViewController` ».

Trois faits exploitables :

- **Hauteur minimale : 0,1 pt en route A, contre 1 pt en route `PlayerLayer`** — la fenêtre peut être rendue quasi invisible sur la route A seulement. Contrainte concrète de dimensionnement pour le ticket `07`.
- Il revendique explicitement le **« PiP background keep-alive »** — le « cercle 3 » que le ticket `04` recommande d'exclure de la doc et de ne pas faciliter par l'API. Cet usage existe donc bel et bien dans la nature, ce qui renforce l'argument de ne pas y contribuer.
- Son avertissement d'honnêteté est une donnée en soi : « Background keep-alive is **not a permanent system-level background permission**. It may still be affected by memory pressure, system policy, **or other PiP apps**. » — confirmation indépendante qu'il n'y a **qu'un seul PiP à la fois** sur tout le système, ce que la doc `expo-video` affirme aussi.

**Ce n'est pas une preuve d'acceptation par App Review** : distribué hors App Store. À ne pas verser au dossier du ticket `04`.

---

## 5. Apps de l'App Store faisant du PiP non-vidéo

**Déjà traité, et mieux, par le ticket `04`** — qui a identifié *Pop Out Timer Stopwatch Clock* et *Picture in Picture Notes*, toutes deux en vente et remises à jour en octobre 2025, et qui alimente le ticket `09`. Rien à ajouter ici ; ce point du ticket `03` est absorbé.

Seule précision : `GlobalRefresh-PiP` (§4) **ne compte pas** comme témoin App Store.

---

## Ce que ça change pour la carte

**1. La question ouverte n°1 du ticket `01` reçoit une réponse forte, mais partielle.** « Les `UIView` UIKit ordinaires s'affichent-elles réellement en PiP ? » — **oui**, et pas sur la foi d'un fil de forum sans réponse : sur du code en production téléchargé 322 000 fois par semaine, plus deux tiers qui s'en servent et n'en rapportent que des soucis de mise en page. Confiance : **probable, fort**.

Mais la question s'est **scindée**, et la seconde moitié reste entière : *s'afficher* n'est pas *continuer à se mettre à jour en arrière-plan*. Aucune source lue ne démontre une vue UIKit qui s'anime pendant que l'app est en fond. C'est exactement le mur du ticket `02`.

**2. Le premier test du spike `05` doit changer.** L'asset du ticket `01` prescrivait « un `UILabel` qui s'incrémente, ajouté en subview » — c'est désormais du terrain balisé. Le spike doit partir directement de la question restée sans réponse : ce `UILabel` **continue-t-il de s'incrémenter une fois l'app en arrière-plan**, et à quelle condition de session audio.

**3. Le spike `05` dispose d'une implémentation de référence.** `PIPController.m` fait 234 lignes et couvre la route A complète : content source, délégué, `preferredContentSize`, redémarrage au retour en avant-plan, observation KVO de `pictureInPictureActive`. Il n'y a plus à concevoir le spike, seulement à le transposer. Réduction de risque et de durée considérable.

**4. Un test à coût nul apparaît, qui pourrait trancher avant tout code natif.** `expo-video` n'active la session audio que si du son sort. Donc : **lire une vidéo muette en PiP avec `expo-video` et passer en arrière-plan.** Si l'image continue d'avancer, la thèse « il faut une session réellement active » tombe pour le PiP ; si elle se fige, elle est confirmée par une expérience contrôlée, sans device jailbreaké ni code natif. À adosser au ticket `09`, dont c'est le complément parfait : le témoin observe une app tierce en boîte noire, ce test-ci pilote la variable directement.

**5. L'arbitrage de session audio est désormais posable précisément** — deux implémentations de référence, deux politiques opposées (`expo-video` : activer seulement si audible ; `UIPiPView` : activer toujours, en silence), un précédent d'API pour la cohabitation (`AudioMixingMode`). Le brouillard se dissipe assez pour un ticket, encore bloqué par le spike.

**6. Le trou est confirmé et localisé au millimètre.** Aucune lib publiée, npm ou GitHub, ne projette de l'UI React Native arbitraire dans le PiP iOS. Le mécanisme existe, en production, mais **enfermé dans un SDK WebRTC** et **explicitement désavoué par son mainteneur** pour cet usage. C'est la meilleure configuration possible pour la carte : la faisabilité est démontrée par des tiers, et la place est libre.

---

## Sources

Toutes lues directement (code source ou fil d'issue), sauf mention contraire.

**Expo**
- [`expo-video/ios/VideoView.swift`](https://github.com/expo/expo/blob/main/packages/expo-video/ios/VideoView.swift) — route `AVPlayerViewController`
- [`expo-video/ios/VideoManager.swift`](https://github.com/expo/expo/blob/main/packages/expo-video/ios/VideoManager.swift) — politique de session audio
- [`expo-video/plugin/src/withExpoVideo.ts`](https://github.com/expo/expo/blob/main/packages/expo-video/plugin/src/withExpoVideo.ts) — config plugin
- [`expo-video/src/VideoView.types.ts`](https://github.com/expo/expo/blob/main/packages/expo-video/src/VideoView.types.ts) — surface d'API publique

**react-native-webrtc**
- [`ios/RCTWebRTC/PIPController.m`](https://github.com/react-native-webrtc/react-native-webrtc/blob/master/ios/RCTWebRTC/PIPController.m) — route A complète, 234 lignes
- [`ios/RCTWebRTC/RTCVideoViewManager.m`](https://github.com/react-native-webrtc/react-native-webrtc/blob/master/ios/RCTWebRTC/RTCVideoViewManager.m) — `insertReactSubview:` → fallback view
- [`src/RTCPIPView.tsx`](https://github.com/react-native-webrtc/react-native-webrtc/blob/master/src/RTCPIPView.tsx) — API JS
- [Issue #1673](https://github.com/react-native-webrtc/react-native-webrtc/issues/1673) — la fallback view s'affiche, mais perd le layout Yoga
- [Issue #1675](https://github.com/react-native-webrtc/react-native-webrtc/issues/1675) — composition arbitraire réussie ; « We don't support arbitrary compositions there » (mainteneur)

**Natif iOS**
- [`UIPiPView`](https://github.com/uakihir0/UIPiPView) et [`UIPiPView.swift`](https://github.com/uakihir0/UIPiPView/blob/main/UIPiPView/Classes/UIPiPView.swift) — rastérisation, session audio silencieuse
- [`GlobalRefresh-PiP`](https://github.com/Yoroin/GlobalRefresh-PiP) — route A, contenu arbitraire, hauteur 0,1 pt
- [`swiftui-pipify`](https://github.com/getsidetrack/swiftui-pipify) — archivé

**Apple**
- [Forums, thread 756206](https://developer.apple.com/forums/thread/756206) — lu via WebFetch. **Ne soutient pas** la thèse du rendu en arrière-plan qu'on lui prête ; ne traite que de l'usage GPU

**Écosystème** — registre npm (`expo-pip`, `react-native-pip-view`, `rn-pip`, `react-native-pip-mode`), API npm downloads, `gh search code` sur `livekit/client-sdk-react-native` et `GetStream/stream-video-react-native`
