# État de l'art : le PiP dans l'écosystème React Native / Expo

Type: research
Status: resolved
Blocked by: —

## Question

Avant de concevoir quoi que ce soit, savoir ce qui existe déjà et où se situe précisément le trou.

À recenser :

1. `expo-video` expose déjà du PiP pour la vidéo — quelle route native emploie-t-il, et son code est-il réutilisable ou instructif pour nous ?
2. Les libs communautaires : `react-native-pip-android`, les wrappers PiP iOS, les implémentations PiP des SDK visio (LiveKit, Stream, Twilio). Lesquelles font du PiP **non-vidéo** ?
3. Existe-t-il déjà, sur npm ou GitHub, une tentative de PiP d'UI React Native arbitraire ? Si oui : abandonnée, rejetée par Apple, ou fonctionnelle ?
4. Y a-t-il des implémentations natives iOS (hors RN) de PiP à contenu arbitraire — projets open source, articles techniques — dont on peut reprendre la mécanique ?
5. Quelles apps de l'App Store font du PiP non-vidéo aujourd'hui ? Leur existence est la meilleure preuve qu'Apple l'accepte.

Le point 5 alimente directement le ticket App Review (`04`).

Produire un résumé markdown lié à ce ticket, avec les liens vers les sources et le code lu.

## Answer

Asset : [État de l'art : le PiP dans l'écosystème React Native / Expo](../assets/03-etat-de-l-art-rn-expo.md)

**Le trou est confirmé et localisé au millimètre — et le mécanisme qui le comble tourne déjà en production, enfermé dans un SDK WebRTC.**

Note préalable : les Notes de la carte sous-estimaient le harnais. **`curl` depuis Bash a un accès réseau complet et `gh` est authentifié** — ce ticket a donc été mené par lecture de code source et de fils d'issues, pas par recherche web. Niveau de preuve tout autre. Détail en §0 de l'asset.

**1. `expo-video` : code du PiP non réutilisable, trois précédents précieux.** Il ne fait qu'armer `AVPlayerViewController.allowsPictureInPicturePlayback` — tout repose sur un `AVPlayer` lisant une vidéo, il n'y a aucun code de PiP à reprendre. Mais son **config plugin** (`supportsPictureInPicture` → ajoute *et retire* `UIBackgroundModes: audio`, no-op si non défini) est le patron à copier ; son **nommage d'API** (`allowsPictureInPicture`, `startsPictureInPictureAutomatically`, `onPictureInPictureStart/Stop`) est à reprendre tel quel au ticket `07` ; et son enum `AudioMixingMode` résout déjà, en option utilisateur, l'arbitrage de cohabitation audio laissé en brouillard.

**2. Les libs communautaires — deux corrections à la carte.** Les SDK visio ne font **pas** tous du PiP : `livekit/client-sdk-react-native` et `stream-video-react-native` en ont **zéro** côté iOS natif ; seul `react-native-webrtc` en a. Et `react-native-pip-view` (★37) est un **faux** PiP — une fenêtre flottante *dans* l'app. Enfin, **le nom npm `expo-pip` est déjà pris** par une lib Android active, alors que le répertoire de travail porte ce nom.

**3. Aucune lib publiée ne fait ce qu'on veut — mais `react-native-webrtc` en a le mécanisme exact, en production.** Son `insertReactSubview:` verse **les enfants React Native tels quels** dans `AVPictureInPictureVideoCallViewController` via sa « fallback view », en route A complète (`PIPController.m`, 234 lignes), pour 322 000 téléchargements/semaine. **Ça s'affiche vraiment** : l'[issue #1673](https://github.com/react-native-webrtc/react-native-webrtc/issues/1673) se plaint que la vue se dimensionne mal — une plainte de mise en page est la meilleure preuve de rendu — et l'[issue #1675](https://github.com/react-native-webrtc/react-native-webrtc/issues/1675) montre un développeur composant plusieurs flux dans la seule fallback view : « I made it work. » Deux réserves de poids : le mainteneur désavoue l'usage (« **We don't support arbitrary compositions there** »), et **rien ne prouve encore qu'un contenu UIKit se *mette à jour* en arrière-plan** — l'affirmation « `CAMetalLayer` ne rend pas en arrière-plan » s'appuie sur un [fil Apple](https://developer.apple.com/forums/thread/756206) que j'ai lu et qui **ne dit pas cela** (il ne traite que d'usage GPU).

**4. Natif iOS : `UIPiPView` (★254) livre la mécanique chiffrée de la route B** — `UIView` → `UIImage` → `CMSampleBuffer` par `Timer`, « relatively heavy », **device réel obligatoire** (tranche par avance une part de l'item « stratégie de test »). Surtout, **son code active une session `.playback` et ne joue jamais un son** — mot pour mot le motif de rejet du ticket `04`, à l'exact opposé d'`expo-video` qui n'active que si du son sort. `GlobalRefresh-PiP` (★124, actif) confirme la route A pour du contenu arbitraire, donne la hauteur minimale (**0,1 pt** en route A contre 1 pt en `PlayerLayer`), revendique le « background keep-alive » que le ticket `04` recommande d'exclure, et confirme qu'il n'y a **qu'un seul PiP à la fois** sur tout le système. Distribué hors App Store : ne compte pas comme témoin de revue.

**5. Apps App Store : absorbé par le ticket `04`**, qui l'a traité plus complètement.

### Ce que ça change

- **La question ouverte n°1 du ticket `01` est répondue à moitié, et se scinde.** « Les `UIView` ordinaires s'affichent-elles ? » → **oui, confiance forte**, sur du code en production plutôt qu'un fil de forum. Mais *s'afficher* n'est pas *continuer à se mettre à jour en arrière-plan*, et cette seconde moitié reste entière — c'est le mur du ticket `02`.
- **Le premier test du spike `05` change** : plus « un `UILabel` qui s'incrémente s'affiche-t-il », c'est acquis, mais « continue-t-il de s'incrémenter **en arrière-plan**, et sous quelle condition de session audio ». Amendement porté sur le ticket `05`.
- **Le spike `05` a une implémentation de référence à transposer** (`PIPController.m`) plutôt qu'à concevoir. Réduction de risque et de durée considérable.
- **Un test à coût nul apparaît, sans une ligne de natif** : `expo-video` n'active la session audio que si du son sort réellement → **lire une vidéo muette en PiP et passer en arrière-plan** tranche la thèse « il faut une session réellement active » par une expérience contrôlée. Ajouté au ticket `09`, dont c'est le complément exact.
- **L'arbitrage de session audio devient posable** — deux implémentations de référence aux politiques opposées → nouveau ticket `10`, bloqué par `05` et `09`.
