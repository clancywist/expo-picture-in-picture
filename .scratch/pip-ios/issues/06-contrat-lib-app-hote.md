# Contrat entre la librairie et l'app hôte, et périmètre de la v1

Type: grilling
Status: resolved
Blocked by: 04, 05

## Question

Une fois la faisabilité établie et le risque App Review mesuré, il faut trancher ce que la librairie **garantit** et ce qu'elle **exige**.

À décider :

1. Que doit fournir l'app hôte ? Background mode déclaré, session audio active, justification App Store — jusqu'où la lib peut-elle automatiser via son config plugin, et où commence la responsabilité de l'utilisateur ? Le ticket `04` fournit le tableau de partage des responsabilités, à reprendre et à trancher. Sa ligne dure : **produire du contenu audible est impossible à porter par la lib**, et si le spike `05` confirme que c'est nécessaire au contenu vivant, alors la cible v1 se réduit aux apps ayant déjà une justification `audio`. Ajouter l'exigence oubliée de la guideline 2.5.1 : l'app hôte doit **mentionner l'intégration dans sa description App Store** — la lib doit-elle fournir un modèle de texte ?
2. Comment la lib se comporte-t-elle quand ces prérequis manquent : échec bruyant au démarrage, avertissement en dev, ou dégradation silencieuse ?
3. Quelles limites du contenu sont assumées et documentées (interactivité, fréquence de rafraîchissement, taille, coût batterie) ?
4. Le déclenchement du PiP est-il automatique au passage en arrière-plan, manuel via appel explicite, ou les deux ?
5. Que promet-on précisément par « n'importe quel élément » — tout composant RN sans restriction, ou un sous-ensemble avec des exclusions nommées ?
6. Quelles versions cibles : iOS minimum, SDK Expo, New Architecture obligatoire ou non ?

7. **Positionnement face à Live Activities, ouvert par le ticket `04`.** La liste de cas d'usage posée à la cartographie — timer, lecteur audio, carte, score de match, suivi de livraison — ne survit pas à l'analyse : score de match et suivi de livraison sont les deux exemples canoniques d'Apple pour `ActivityKit`, et le lecteur audio est déjà couvert par le Now Playing système. Live Activities gagne partout où la donnée est structurée, tient dans 4 Ko et se met à jour lentement, **et n'exige aucun processus vivant**. Le PiP ne garde qu'un avantage, mais il est exclusif : flotter au-dessus de l'app en cours d'utilisation, avec des pixels arbitraires. Quels cas d'usage la lib revendique-t-elle donc, une fois retirés ceux que Live Activities sert mieux ? Cette réponse conditionne les points 5 et 6, et la spec devra l'exposer en tête.

Le point 5 est le cœur : c'est la promesse marketing de la lib, et elle doit désormais être écrite en termes que le code peut tenir.

## Amendement du spike `05` — le point 1 est vide

Le bras N sans mode d'arrière-plan établit qu'**un PiP actif maintient à lui seul le processus et le thread JS vivants** : aucun `UIBackgroundModes` déclaré, aucune session audio activée, aucun son émis, et rien de perturbé chez l'utilisateur. La lib n'exige donc rien de l'app hôte — ni background mode, ni justification à porter devant App Review, ni cible v1 restreinte aux apps ayant déjà un motif `audio`.

Ce qui reste du point 1 : la seule question de la description App Store (2.5.1), et elle n'est plus adossée à une exigence technique. Le partage des responsabilités du ticket `04` n'a plus de responsabilité à partager.

Le point 3 hérite en revanche des mesures qui manquent — coût CPU, batterie, tenue en durée — qui ne sont toujours pas prises.

## Résolution

Les sept points sont tranchés. Le contrat tient en une phrase : **la lib garantit un mécanisme, n'exige rien, et ne promet rien sur le contenu.**

### 7. Positionnement — overlay vivant, non interactif

Tranché en premier, le ticket le désignant comme conditionnant les points 5 et 6.

La lib revendique **une seule chose** : projeter un sous-arbre React Native vivant, non interactif, qui flotte au-dessus de l'app *en cours d'utilisation*. Le discriminant face à Live Activities est énoncé en tête de doc — visuels arbitraires et continus, données déjà présentes dans l'app, pas de plafond 4 Ko ni 8 h, pas de push serveur à monter.

**La survie du processus en arrière-plan est un effet de bord, documenté comme tel et jamais vendu.** Le ticket 04 avait classé cet usage en troisième cercle de risque (« usage détourné visé par 2.5.1 »), alors qu'il était hypothétique ; le ticket 05 l'a rendu réel en prouvant 954 ticks JS sans rien déclarer. La décision referme ce cercle par l'API autant que par la doc : **pas de mode headless, pas de PiP invisible ou 1×1, rien qui outille la survie sans contenu regardable.**

### 5. Portée de la promesse — garantie de mécanisme seule

La lib ne promet **rien sur le contenu**. Elle garantit le mécanisme ; ce que deviennent le toucher, les modales ou la mise en page relève de React Native et d'iOS, pas d'elle.

Conséquence structurante, à ne pas perdre : **les garanties de mécanisme *sont* le contrat**, donc elles doivent être énumérables et prouvées une à une. État au sortir du ticket `05` :

| | Garantie | Preuve |
|---|---|---|
| 1 | Le sous-arbre est reparenté dans la fenêtre et continue de rendre | ✅ 954 ticks JS consécutifs, sur device |
| 2 | Le re-render structurel du sous-arbre projeté est légal | ✅ 11 démontages d'enfants sans incident |
| 3 | La vue revient à sa place à la sortie du PiP | ✅ `stop()` réinsère à l'index d'origine |
| 4 | Le démontage du composant projeté lui-même ne casse pas l'app | ❌ **non testé** |

Les quatre exclusions connues — non-interactivité (ticket `01`), `Modal` RN qui se présente hors de l'arbre de vues, géométrie héritée de la position d'origine ([#1673](https://github.com/react-native-webrtc/react-native-webrtc/issues/1673)), insets sans objet une fois la vue sortie de l'arbre UIKit — sont **documentées à titre indicatif, pas comme une liste faisant foi**. La lib ne porte pas la charge de la preuve sur les composants tiers.

### Démontage pendant la projection — le PiP se ferme

Le PiP est lié à la durée de vie du composant : quand React démonte le composant projeté, la lib **arrête le PiP et remet la vue en place avant de laisser le démontage se poursuivre**.

C'est la seule variante qui n'exige pas de retenir une vue que Fabric recycle. Les deux alternatives sont écartées : la racine React dédiée (deux mécanismes à maintenir, perte du contexte et de l'état de l'app) et la rétention de la vue au-delà du démontage (combat frontal avec le recyclage de vues, rien dans le ticket `05` ne dit que c'est tenable).

**Coût assumé, et il est réel : naviguer ailleurs dans l'app ferme la fenêtre.** La doc doit dire explicitement que le composant projeté se monte à un niveau qui survit à la navigation — racine d'app, provider — et non dans un écran.

**Ce que ça met en jeu : la garantie 4, qui est justement la seule non prouvée.** Elle passe du rang de cas tordu à celui de chemin nominal, puisque c'est désormais elle qui s'exécute à chaque fermeture par démontage. Versé au ticket `07`, qui l'avait déjà signalée « à trancher ici, et probablement à prototyper ».

### 4. Déclenchement — les deux, l'automatique en opt-in par élément

- **Automatique** au passage en arrière-plan, activé élément par élément — porte le flux canonique de l'overlay ; `canStartPictureInPictureAutomaticallyFromInline = true` est déjà câblé dans le prototype (`PipProbeModule.swift:142`).
- **Manuel** par appel explicite, utilisable au premier plan comme en arrière-plan — couvre « épingler ceci maintenant », et donne un geste à montrer à un testeur App Review sans avoir à sortir de l'app.

Le manuel seul était disqualifié par une contrainte d'iOS : le PiP ne se démarre pas *après coup* depuis l'arrière-plan — raté au moment de sortir, raté définitivement.

**La règle de conflit entre éléments candidats part au ticket `07`** : c'est de la forme d'API, pas du contrat. Elle est contrainte par le PiP unique sur tout le système (ticket `03`) et par le `static weak var current` du prototype, qui n'admet qu'une vue à la fois.

### 2. Signalement des échecs — deux régimes, séparés par nature

Le point a changé de nature : le ticket le posait comme « que faire quand les prérequis manquent », or le ticket `05` a supprimé les prérequis. Ce qui reste relève de deux familles qu'il serait faux de traiter pareil.

- **Erreurs de développeur** → échec bruyant et immédiat, en dev comme en prod, avec un message qui nomme la cause *et* le correctif. Expo Go (un module natif y est interdit), New Architecture désactivée, vue projetée sans superview, config plugin absent. Une New Arch désactivée ne se répare pas toute seule : la présenter comme une indisponibilité ordinaire enverrait le développeur chercher un bug d'environnement là où il a oublié une ligne.
- **Conditions d'environnement** → **jamais d'exception**. La lib expose un état lisible — disponible / indisponible, plus une raison — et l'app décide quoi montrer. Simulateur (le PiP n'y fonctionne pas du tout, ticket `03`), autre PiP déjà actif sur le système, démarrage automatique désactivé dans les Réglages iOS, `isPictureInPicturePossible` à faux. Ce sont des situations normales, hors du contrôle de l'app hôte. *Corrigé au ticket `07` : « démarrage automatique désactivé dans les Réglages » n'a **aucun read public** dans AVKit (vérifié dans les en-têtes du SDK 26.5) — la condition reste réelle mais sort de l'énumération lisible ; elle ne se manifeste que par un auto-start qui n'arrive pas.*

Cohérent avec la garantie de mécanisme seule : la lib répond de son mécanisme et rend compte du reste sans en juger. **L'énumération des raisons d'indisponibilité devient de l'API publique** → ticket `07`.

### 6. Versions cibles — plancher Expo SDK 57

Deux des trois sous-questions ne sont pas des décisions mais des faits, vérifiés en source :

- **iOS 16.4**, plancher imposé par Expo SDK 57 (`experiments/video-pip-probe/ios/Podfile:23`). `AVPictureInPictureVideoCallViewController` est iOS 15+, donc **la lib n'ajoute aucune contrainte iOS propre**.
- **New Architecture : pas un choix, et le point 6 du ticket est caduc dessus.** React Native l'impose lui-même — `fabric_enabled = true` et `ENV["RCT_NEW_ARCH_ENABLED"] = "1"` en dur dans `node_modules/react-native/scripts/react_native_pods.rb:113-118`, avec ce texte à la ligne 481 : « is not supported anymore since React Native 0.82 ». Elle n'apparaîtra donc même pas comme prérequis dans la doc.

**Décision** : la v1 vise **Expo SDK 57 / RN 0.86 / iOS 16.4**, exactement le terrain où la preuve du ticket `05` a été faite, puis suit les SDK suivants. Aucun chemin Paper à écrire, aucune matrice de test sur du non-prouvé. Descendre à SDK 52+ avec New Arch exigée était l'alternative sérieuse — audience nettement plus large — mais `RCTViewComponentView` a bougé entre 0.76 et 0.86, et toute vérification exige un device physique par combinaison.

**La spec doit énoncer deux planchers distincts** : le plancher *supporté* (iOS 16.4) et la plage *prouvée* (iOS 26.5.2, un seul device, iPhone 17 Pro Max). Élargissement au ticket `11`.

### 3. Limites du contenu — observations datées, pas engagements

Les mesures manquantes appartiennent au ticket `11`, qui bloque déjà la rédaction de la spec (`08`) : elles existeront avant elle. La décision porte sur leur **statut**, pas sur leur valeur.

Elles entrent dans la doc comme **relevés**, avec matériel, OS et date, explicitement **pas comme un contrat** : la lib ne promet ni fréquence de rafraîchissement, ni budget batterie, ni durée maximale. Ces chiffres dépendent surtout du contenu de l'utilisateur et de son device ; s'y engager serait promettre ce qu'on ne contrôle pas, et ouvrir une classe de tickets ininstruisibles. Poser des garde-fous dans le code — throttle du rendu, taille plafonnée — était l'autre voie tenable, écartée parce qu'elle fait décider la lib à la place de l'utilisateur, en contradiction frontale avec la garantie de mécanisme seule.

Restent énoncées comme **limites dures et connues**, elles : non-interactivité, PiP unique sur tout le système, device physique obligatoire.

### 1. Ce que la lib exige de l'app hôte — rien

Vérifié sur le projet natif du prototype plutôt que déduit : `UIBackgroundModes` est **absent** de `ios/videopipprobe/Info.plist` — la clé n'existe pas, ce n'est pas « `audio` non déclaré » — et `videopipprobe.entitlements` est un dictionnaire vide. Le bras N du ticket `05` a donc tenu ses 954 ticks sans aucune capacité déclarée.

- Aucune clé `Info.plist`, aucun entitlement, aucun background mode, aucune session audio.
- **Le partage de responsabilités du ticket `04` est caduc** : il n'y a plus de responsabilité à partager.
- **Un config plugin est publié malgré tout**, vide de contenu natif, comme point d'ancrage pour de futurs besoins et par convention des modules Expo. Il ne coûte rien : un module natif interdit déjà Expo Go, donc le dev client était de toute façon obligatoire — la note de coût « impose prebuild » avancée en session était fausse.

**Assomption à contredire si elle ne convient pas** : l'option retenue était muette sur le modèle de texte App Store, et je la lis comme un refus, puisqu'il n'y a plus aucune déclaration à justifier au titre de 2.5.1. La doc porterait à la place une **note de risque honnête** — aucune règle publiée n'interdit le PiP non-vidéo (ticket `04`), le risque résiduel est discrétionnaire, deux apps témoins sont en vente. Seul point du ticket non posé explicitement.

### Ce que cette résolution fait aux autres tickets

- **Ticket `10` (session audio) : sans objet, fermé.** Le ticket `05` l'avait déjà privé de son arbitrage en établissant qu'AVKit ne s'approprie pas la session sur `AVPictureInPictureVideoCallViewController` ; le contrat le referme — la lib ne pose aucune session, ne délègue rien, ne touche à rien.
- **Ticket `07` : trois versements** — la garantie 4 promue chemin nominal et à prototyper, la règle de conflit entre éléments candidats, et l'énumération des raisons d'indisponibilité comme API publique.
- **Ticket `11` : inchangé**, mais son statut se précise — ses mesures alimentent des observations, pas des engagements.
- **Ticket `09` (apps témoins) : reste `claimed`, non touché ici.** Sa raison d'être — trancher si une session audio active est nécessaire — a été consommée par le ticket `05`. Il faudrait décider de son sort, mais il est réclamé par une autre session.
