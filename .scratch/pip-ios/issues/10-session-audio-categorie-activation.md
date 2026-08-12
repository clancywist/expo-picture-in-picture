# Session audio : catégorie, activation, et cohabitation avec l'app hôte

Type: grilling
Status: resolved
Blocked by: 05, 09

## Question

Graduation d'un patch de brouillard, rendu spécifiable par le ticket `03` : deux implémentations de référence ont été lues, et elles font **l'inverse l'une de l'autre**.

| | Catégorie / mode | Quand `setActive(true)` |
|---|---|---|
| `expo-video` | `.playback` / `.moviePlayback`, options selon `AudioMixingMode` | **Seulement si du son sort réellement** (`isPlaying && !isMuted`) |
| `UIPiPView` | `.playback` / `.moviePlayback` | **Toujours, au démarrage du PiP** — et la lib ne joue jamais aucun son |

L'écart n'est pas un détail d'implémentation : c'est l'arbitrage central entre tenir le processus vivant et rester défendable devant App Review. La politique d'`UIPiPView` est mot pour mot le motif de rejet documenté au ticket `04` (2.5.4, « declares support for audio […] but still did not include features that require persistent audio »).

À trancher :

1. **La lib pose-t-elle une session audio elle-même, ou délègue-t-elle entièrement à l'app hôte ?** Poser la session, c'est prendre en main le risque de revue à la place de l'utilisateur ; déléguer, c'est livrer une lib qui ne marche pas toute seule.
2. Si la lib la pose : `setActive(true)` **inconditionnel** (route `UIPiPView`, ça tient mais c'est le motif de rejet) ou **conditionné** à du son réellement produit par l'app hôte (route `expo-video`, défendable mais réserve la lib aux apps média) ?
3. **Catégorie et cohabitation.** `.playback` coupe l'audio des autres apps par défaut. Reprendre le précédent `AudioMixingMode` d'`expo-video` (`mixWithOthers` / `duckOthers` / `doNotMix`) en option publique, ou imposer un choix ? Arbitrage sous-jacent : session **mixable** — la musique de l'utilisateur continue — contre **Now Playing** — l'app prend les contrôles de l'écran verrouillé et devient « generally safe from memory termination » sous 100 Mo. Les deux sont incompatibles.
4. Que se passe-t-il si l'app hôte a **déjà** une session audio configurée pour ses propres besoins ? La lib doit-elle la respecter, la surcharger, ou refuser de démarrer ?

Ce ticket est bloqué par `05` et `09` : les deux doivent d'abord établir **si une session réellement active est nécessaire**, et à quel prix. Sans cette réponse, l'arbitrage n'a pas d'objet.

Alimente directement le contrat lib ↔ app hôte (`06`) et la surface d'API (`07`).

## Résolution — sans objet, fermé sans arbitrage

**Les quatre questions tombent : la lib ne pose aucune session audio, n'en délègue aucune, et ne touche à rien.** Le ticket est fermé par disparition de son objet, pas par arbitrage — il n'y a pas de choix `UIPiPView` contre `expo-video` à faire, parce que la prémisse commune aux deux implémentations de référence ne vaut pas sur notre route.

Ce qui l'a vidé, en deux temps :

- **Ticket `05`** — le bras N tient 954 ticks JS **sans aucune session activée et sans le moindre son**. La prémisse de ce ticket (« une session réellement active est nécessaire pour tenir le processus ») est fausse sur `AVPictureInPictureVideoCallViewController`. AVKit ne s'y approprie pas la session, contrairement à ce qui avait été observé sur `AVPlayerViewController` au ticket `09` : le comportement dépend du type de contrôleur PiP.
- **Ticket `06`** — le contrat retenu est « zéro configuration » : aucune clé `Info.plist`, aucun entitlement, aucun background mode, aucune session audio. Vérifié sur le projet natif du prototype, où `UIBackgroundModes` est absent et le fichier d'entitlements vide.

Conséquence à ne pas perdre : **le motif de rejet 2.5.4 s'effondre entièrement sur cette route.** C'était le risque le plus lourd de la carte — l'app qui déclare `audio` sans produire de son. Rien n'est déclaré, donc il n'y a rien à défendre. La politique d'`UIPiPView` relevée au ticket `03`, qui armait une session `.playback` sans jamais jouer de son, reste un contre-exemple à ne pas suivre — mais elle n'est plus un arbitrage ouvert, seulement une note pour la spec.

Le blocage par le ticket `09` est levé sans que `09` ait eu à trancher quoi que ce soit.
