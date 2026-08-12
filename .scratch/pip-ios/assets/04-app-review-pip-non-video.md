# App Review et PiP non-vidéo : la règle citable, la jurisprudence, et les apps témoins

Asset du ticket `04-contraintes-app-review`. Recherche menée le 2026-08-05.

Mêmes niveaux de confiance que l'asset `01`. **Établi** = cité d'Apple (guidelines publiées, doc, ou ingénieur DTS). **Probable** = convergence de sources non-Apple. **Falsifié** = contredit par une observation directe.

---

## 0. Note d'outillage : la recherche web fonctionne

Les Notes de la carte indiquent « `WebSearch` est en erreur dans cet environnement ». C'est toujours vrai, mais le diagnostic était incomplet : l'outil échoue sur une erreur de configuration du harness (`output_config.effort 'xhigh' is not supported when thinking is disabled`), pas sur un problème de réseau. Trois contournements testés, tous fonctionnels :

| Voie | État | Usage |
|---|---|---|
| `https://lite.duckduckgo.com/lite/?q=<requête>` | **Fonctionne** | Recherche web générale. C'est ce qui a débloqué ce ticket. |
| `https://itunes.apple.com/lookup?id=<id>` et `/search?term=` | **Fonctionne** | Vérifier qu'une app est vivante sur l'App Store, sa version, sa date de mise à jour. |
| `https://api.github.com/search/repositories?q=` | **Fonctionne** | Recensement de l'écosystème (utile au ticket `03`). |
| `https://html.duckduckgo.com/html/?q=` | Bloqué | Renvoie « No results found » — détection de bot. Utiliser `lite`. |
| `stackoverflow.com`, `api.stackexchange.com`, `web.archive.org`, `r.jina.ai` | Bloqués | Refusés par WebFetch. Contourner par les forums Apple ou GitHub. |

À reporter dans les Notes de la carte : les sessions suivantes n'ont plus à travailler à l'aveugle.

---

## 1. Ce que disent réellement les guidelines

**Le PiP n'est nommé nulle part dans les App Store Review Guidelines. — Établi.**

Lecture intégrale de la page des guidelines : aucune occurrence de « Picture in Picture », « PiP », ni aucune règle dédiée. Il n'existe donc **aucune règle citable interdisant le PiP non-vidéo**. Trois règles génériques s'appliquent par ricochet :

**2.5.4** — la règle des background modes, celle que tout le monde cite :

> « Multitasking apps may only use background services for their intended purposes: VoIP, audio playback, location, task completion, local notifications, etc. »

**2.5.1** — la règle de l'usage conforme des API, plus dangereuse pour nous car elle vise l'usage détourné d'un framework :

> « Apps may only use public APIs and must run on the currently shipping OS. […] Apps should use APIs and frameworks for their intended purposes and indicate that integration in their app description. For example, the HomeKit framework should provide home automation services; and HealthKit should be used for health and fitness purposes and integrate with the Health app. »

C'est la règle sous laquelle « AVKit sert à la vidéo, vous affichez un chronomètre » se plaide. Noter la seconde exigence, souvent oubliée : **« and indicate that integration in their app description »** — la description App Store doit mentionner l'usage. Les deux apps témoins de la section 3 le font, toutes les deux.

**Section 4 (Design)** — Fora Soft cite « Guideline 4.0 (Design) ». **La guideline 4.0 n'existe pas** dans le texte publié : la section 4 s'ouvre sur une introduction non numérotée puis passe directement à 4.1. Les lettres de rejet d'Apple citent bien « Guideline 4.0 – Design » en pratique, mais il n'y a derrière aucun texte opposable — c'est un fourre-tout d'appréciation. À noter pour ce que ça vaut : contre un rejet 4.0, on n'a pas de texte à opposer.

**2.5.2** ne nous concerne pas, et aucune guideline n'emploie les mots « private API » — l'interdiction des API privées est portée par 2.5.1 (« may only use public APIs »). Cela confirme au passage la décision du ticket `01` d'écarter l'injection par réflexion.

---

## 2. La jurisprudence de rejet : réelle, mais pas là où on la cherchait

Le motif de rejet documenté n'est **pas** « vous faites du PiP non-vidéo ». C'est **« vous déclarez le background mode `audio` sans produire de son »**. Formulation type d'Apple, citée dans un rejet réel ([cordova-plugin-background-mode #480](https://github.com/katzer/cordova-plugin-background-mode/issues/480)) :

> « Your app declares support for audio in the UIBackgroundModes key in your Info.plist but still did not include features that require persistent audio. »

Avec le remède proposé par Apple :

> « The audio key is intended for use by apps that provide audible content to the user while in the background, such as music player or streaming audio apps. »

**Confiance : Établi** — c'est du texte de rejet Apple, et le motif est reproduit à l'identique dans plusieurs rapports.

Le point qui nous vise directement : une question StackOverflow ([41753020](https://stackoverflow.com/questions/41753020/apple-rejected-app-because-uibackgroundmodes-audio-enabled-in-info-plist)) décrit un développeur ayant besoin du mode **pour le PiP**, rejeté parce que le testeur, sur iPhone, n'a trouvé aucun contenu audible. La page elle-même est inaccessible depuis cet environnement (StackOverflow et son API sont bloqués) : seul le résumé de résultat de recherche a pu être lu. **Confiance : Probable**, à re-vérifier depuis un navigateur.

Deux sources supplémentaires, faibles mais instructives par leur silence :

- [Forum Apple 672329](https://developer.apple.com/forums/thread/672329) (janv. 2021) — un développeur d'app de streaming musical demande explicitement si jouer un fichier audio **silencieux** pour prolonger son temps de fond tombe sous 2.5.4. Il cite la guideline, argumente que son usage est légitime, et anticipe l'objection : « Apple may very well say that this does not qualify as legitimate audio playback, since the silent audio is not actually audible to the user. » **Zéro réponse. 542 vues.** Apple n'a jamais tranché publiquement la question de l'audio silencieux.
- Le rejet cité par la lib `swiftui-pipify` renvoie à un tweet ([palmin/1440719449468772361](https://twitter.com/palmin/status/1440719449468772361)) — inaccessible : Twitter et web.archive.org sont tous deux bloqués ici. **Non vérifié**, mentionné pour mémoire.

---

## 3. L'affirmation Fora Soft est falsifiée comme règle absolue

Rappel de ce qui a déclenché ce ticket, remonté par le ticket `02` :

> « Non-video content — floating widgets, tickers, note overlays, game HUDs are rejected; `ActivityKit` Live Activities is suggested instead. »

**Provenance de la source.** [Fora Soft](https://www.forasoft.com/blog/article/picture-in-picture-mode-on-ios-implementation-and-peculiarities-1662) est une agence de développement spécialisée **visio et WebRTC**. L'article présente sa liste comme un retour d'expérience — « Five patterns cause the bulk of rejections *we see* » — et son périmètre déclaré est « the top three causes of App Store rejections we see **on video apps** ». Aucune citation d'Apple, aucun lien vers les guidelines, et l'une des deux références de guideline (« 4.0 ») ne correspond à aucun texte publié. C'est une observation de praticien sur une population d'apps vidéo, pas une règle.

**Deux contre-exemples vivants, tous deux remis à jour en octobre 2025** (vérifiés via `itunes.apple.com/lookup`, `resultCount: 1`) :

| App | Éditeur | Catégorie | En ligne depuis | Dernière version |
|---|---|---|---|---|
| [Pop Out Timer Stopwatch Clock](https://apps.apple.com/us/app/pop-out-timer-stopwatch-clock/id1352722326) | Think Tap Work, LLC | Utilities | 2018-04-30 | 5.0.6 — **2025-10-17** |
| [Picture in Picture Notes - PiP](https://apps.apple.com/us/app/picture-in-picture-notes-pip/id1618652473) | FugaPiyo Inc. | Productivity | 2022-04-14 | 1.0.6 — **2025-10-19** |

La première est **littéralement un widget flottant** : sa description dit qu'elle utilise le picture-in-picture pour offrir « an always on-screen, floating timer, stopwatch, pomodoro, or clock », repositionnable et redimensionnable au pincement. C'est une app à abonnement, donc une app dont Apple prend une commission, en ligne depuis sept ans. La seconde est **littéralement un « note overlay »** — le deuxième terme de la liste de motifs de rejet.

Deux des quatre catégories déclarées « rejetées » sont donc en vente, et ont passé la revue à deux jours d'intervalle en octobre 2025.

**Verdict — Falsifié comme règle, conservé comme risque.** Le PiP non-vidéo n'est pas interdit et n'est pas systématiquement rejeté. Mais l'article décrit un risque réel : sans texte opposable, un rejet 4.0 « Design » reste à la discrétion du testeur, et le motif 2.5.4 sur le background mode est, lui, parfaitement documenté. Le risque est **variable et non éliminable**, pas rédhibitoire.

Précision d'honnêteté : la lib `swiftui-pipify` citait comme preuve d'acceptation l'app *MiniSpeech – Live Transcribe* (`id1576069409`). Elle **n'est plus sur l'App Store** — `resultCount: 0`. On ne peut pas savoir si elle a été retirée par son éditeur ou par Apple ; l'absence de cause connue interdit d'en tirer une conclusion dans un sens comme dans l'autre. Le dépôt `swiftui-pipify` est lui-même archivé sur GitHub.

---

## 4. Découverte majeure, hors périmètre du ticket : le mode `audio` ne suffit pas

C'est le résultat le plus lourd de cette session, et il amende le ticket `02`.

Le ticket `02` a conclu que le mode `audio` est **requis** pour le PiP et que le déclarer (plus configurer une session) était le prix à payer. Un ingénieur DTS d'Apple, Kevin Elliott (CoreOS/Hardware), sur le [forum 764096](https://developer.apple.com/forums/thread/764096) (sept. 2024), à la question « le mode audio garantit-il que l'app ne sera pas suspendue ? » :

> « Strictly speaking, no. The "audio" background category allows your app to remain awake **while your audio session is active**, which isn't quite the same as guaranteeing it will not be suspended. »

Et parmi les causes de suspension qu'il énumère :

> « At some point, your app stopped playing audio (went silent) for "too long", so the system triggered an interruption and never resumed. »

**Confiance : Établi** — ingénieur Apple identifié, sur le forum officiel.

**Conséquence.** Déclarer le mode ne maintient pas le processus en vie ; c'est la **session audio active** qui le fait, et le silence prolongé déclenche une interruption dont le système ne revient pas. Or le ticket `02` a établi que le contenu PiP vivant exige un thread JS vivant, donc un processus vivant. La chaîne complète devient :

> contenu PiP vivant → processus vivant → session audio **réellement active** → l'app hôte doit produire du son en continu

Ce qui referme le piège de la section 2 : jouer du **silence** pour tenir le processus est exactement le motif de rejet documenté, et c'est la question restée sans réponse depuis 2021 sur le forum Apple.

Deux réserves, à ne pas escamoter :
- La déclaration de Kevin Elliott porte sur le maintien en vie **en général**, pas spécifiquement sur une app en PiP. Il est plausible qu'AVKit tienne lui-même la session tant que la fenêtre PiP est ouverte. **Non vérifié, à tester au spike.**
- Les deux apps témoins de la section 3 semblent contredire l'exigence : un chronomètre flottant qui continue de compter sans jouer de son. Trois explications possibles — elles jouent du son silencieux, ou leur contenu est une animation Core Animation pré-programmée qui survit à la suspension (l'échappatoire déjà entrevue au ticket `02`), ou le PiP se rafraîchit sans que le processus soit éveillé. **On ne peut pas trancher sur pièces : c'est l'objet du nouveau ticket `09`.**

Il ajoute aussi un arbitrage de conception, relevé par le même ingénieur : session **mixable** (l'audio de l'utilisateur continue) contre **Now Playing** (l'app prend les contrôles de l'écran verrouillé, et devient « generally safe from memory termination » sous 100 Mo). Les deux sont incompatibles, et le choix engage l'app hôte.

---

## 5. `ActivityKit` / Live Activities est-il la bonne réponse ?

**Pour une grande part des cas d'usage annoncés en v1 : oui, et de loin. Pour la capacité qui définit la librairie : non.**

Contraintes de Live Activities, toutes citées de la doc Apple — **Établi** :

| Contrainte | Texte |
|---|---|
| Durée | « active for up to eight hours unless its app or a person ends it » ; puis retiré de la Dynamic Island, et de l'écran verrouillé après 4 h de plus — « a maximum of 12 hours » |
| Taille des données | « can't exceed a combined size of 4 KB » (statique + dynamique) |
| Réseau | « it can't access the network or receive location updates » |
| Mise à jour | Depuis l'app via ActivityKit, ou **depuis le serveur** par push — pas de timeline |
| Rendu | SwiftUI déclaratif via WidgetKit. « the system ignores any animation modifiers » |
| Hauteur | « may truncate a Live Activity if its height exceeds 160 points » |
| Interactivité | Boutons et toggles via App Intents — **réelle**, là où le PiP n'en a aucune |
| Surfaces | Écran verrouillé, Dynamic Island, écran d'accueil, Smart Stack, barre de menus Mac, CarPlay |
| Plancher | iOS 16.1+ ; visionOS non supporté |

**La différence structurante n'est aucune de ces lignes — c'est la surface d'affichage.** Une Live Activity ne flotte **pas** au-dessus de l'app que vous êtes en train d'utiliser. En plein écran dans une autre app, il n'en reste que la pilule de la Dynamic Island : quelques dizaines de points, un gabarit imposé. Le PiP, lui, flotte au-dessus de tout, repositionnable et redimensionnable.

Symétriquement, Live Activities gagne sur un point où le PiP est structurellement perdant : **elle n'a pas besoin que le processus soit vivant.** Les mises à jour arrivent par push serveur, app suspendue ou tuée. C'est exactement le mur du ticket `02`, contourné par conception.

D'où la ligne de partage :

- **Donnée structurée, tenant dans 4 Ko, rythme lent, ≤ 8 h** → Live Activities, sans discussion. C'est le cas du **score de match** et du **suivi de livraison** — les deux exemples canoniques d'Apple, et deux des cinq cas d'usage annoncés en v1. Le **lecteur audio** est déjà couvert par le Now Playing système.
- **Pixels arbitraires, rendu vivant, flottant au-dessus de l'app courante, sans limite de durée** → le PiP est le seul mécanisme. Aucune API Apple ne fait cela.

**Conclusion du point 7 : la destination n'est pas invalidée, mais la promesse doit être réécrite.** La liste de cas d'usage v1 (« timer, lecteur audio, carte, score de match, suivi de livraison ») était mal choisie : trois de ces cinq sont mieux servis par Live Activities, et un praticien qui connaît la plateforme le dira. Ce qui reste et justifie la librairie, c'est ce que Live Activities ne sait pas faire — **projeter une UI React Native quelconque en superposition de l'app active**. Le cas d'usage honnête n'est plus « voir une donnée de mon app quand j'en suis sorti » (Live Activities le fait mieux) mais « garder un morceau vivant de mon UI sous les yeux **pendant que j'utilise une autre app** ».

À noter pour la rédaction de la spec : cette comparaison doit figurer en tête du document. Une lib qui n'explique pas pourquoi elle n'est pas Live Activities sera accusée de ne pas connaître la plateforme.

---

## 6. Périmètre défendable

Le PiP non-vidéo étant démontré acceptable mais risqué, il reste un périmètre, et il se resserre en trois cercles de risque croissant :

1. **Apps ayant déjà une justification `audio` légitime** — média, podcast, radio, téléphonie. Le mode est déjà déclaré et défendu ; la lib n'ajoute aucun risque de revue, et la session audio réellement active satisfait la contrainte technique de la section 4. **C'est le seul cercle sans risque ajouté, et c'est la cible v1 à recommander.**
2. **Apps sans audio, contenu vivant** — doivent déclarer `audio` sans en avoir l'usage. Risque 2.5.4 documenté, et contrainte technique probablement non satisfaite. C'est le cercle où vivent les deux apps témoins : faisable, mais on ne sait pas encore à quel prix.
3. **PiP comme simple moyen de survie en arrière-plan** — le motif du dépôt `GlobalRefresh-PiP` (« background keep-alive »). C'est l'usage détourné que 2.5.1 vise exactement. **À exclure explicitement de la documentation de la lib**, et à ne pas faciliter par l'API.

Le partage de responsabilité (point 5 du ticket) tombe naturellement :

| | Porté par la lib | Porté par l'app hôte |
|---|---|---|
| Poser `UIBackgroundModes` dans l'`Info.plist` | Config plugin | — |
| Configurer et activer la session audio | Code natif | Choix mixable / Now Playing |
| **Produire du contenu audible** | Impossible | **Oui — et c'est la contrainte dure** |
| Justifier le mode devant App Review | Documentation seulement | **Oui — signature de l'éditeur** |
| Mentionner l'intégration dans la description App Store (2.5.1) | Modèle de texte à fournir | Oui |

---

## Sources

- [App Store Review Guidelines](https://developer.apple.com/app-store/review/guidelines/) — 2.5.1, 2.5.2, 2.5.4, section 4
- [Apple, ActivityKit](https://developer.apple.com/documentation/activitykit) et [Displaying live data with Live Activities](https://developer.apple.com/documentation/activitykit/displaying-live-data-with-live-activities)
- [Forum Apple 764096](https://developer.apple.com/forums/thread/764096) — Kevin Elliott, DTS, sur le mode `audio` et la suspension
- [Forum Apple 672329](https://developer.apple.com/forums/thread/672329) — audio silencieux et 2.5.4, question sans réponse
- [cordova-plugin-background-mode #480](https://github.com/katzer/cordova-plugin-background-mode/issues/480) — texte de rejet Apple
- [Fora Soft, PiP on iOS](https://www.forasoft.com/blog/article/picture-in-picture-mode-on-ios-implementation-and-peculiarities-1662) — la source de l'alerte
- [swiftui-pipify](https://github.com/getsidetrack/swiftui-pipify) (archivé) et [UIPiPView](https://github.com/uakihir0/UIPiPView) — les deux libs de référence, **toutes deux par rastérisation**, pas par re-parentage de vue
- `itunes.apple.com/lookup` pour `1352722326`, `1618652473`, `1576069409`
