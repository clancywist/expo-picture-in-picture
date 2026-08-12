# Forme de l'API publique

Type: prototype
Status: resolved
Blocked by: 05, 06

## Question

Concevoir la surface TypeScript que verra l'utilisateur de la librairie. Un prototype en code jetable — on écrit l'API telle qu'on aimerait l'utiliser, avant de savoir l'implémenter, et on réagit dessus.

Axes à trancher :

1. **Déclaratif ou impératif** — un composant enveloppant (`<PictureInPicture>{children}</PictureInPicture>`) ou un appel sur ref (`startPictureInPicture(ref)`) ? Ou les deux, l'un construit sur l'autre ?
2. Comment désigner l'élément à projeter, et que voit l'utilisateur dans l'app pendant que l'élément est dans le PiP — un trou, un placeholder, l'élément inchangé ?
3. Quels événements sont exposés (entrée, sortie, restauration, échec) et sous quelle forme — props de callback, hook, émetteur ?
4. Comment lire l'état courant : hook `usePictureInPicture()` renvoyant `isActive`, `isSupported`, une raison d'indisponibilité ?
5. Le contenu du PiP peut-il différer de celui affiché dans l'app — c'est-à-dire une vue dédiée plutôt qu'une projection ?
6. Nom du package npm et de l'export principal.

Le point 5 est structurant : « projeter un élément existant » et « déclarer une vue PiP dédiée » sont deux librairies différentes, et le prototype doit forcer le choix.

Écrire l'API sous forme d'exemples d'usage compilables et les lier comme asset de ce ticket.

## Amendement du spike `05` — le point 5 n'est plus un arbitrage, c'est une contrainte

Le bras R+ du ticket `05` établit que **démonter une vue reparentée bloque le thread principal de l'app**, de façon déterministe, au premier plan comme en arrière-plan. Déplacer des vues de l'arbre RN vers le view controller PiP ne survit donc pas au premier re-render structurel du sous-arbre projeté.

Ce que ça impose à cette API :

- **Le point 5 se tranche par le haut.** « Projeter un élément existant » par déplacement de vues obligerait l'API à interdire à l'utilisateur de changer la forme de ce qu'il projette — inacceptable pour du contenu vivant, qui est la destination de la carte. Soit on accepte cette interdiction et on la documente, soit on ne déplace pas les vues.
- **Piste à instruire en premier** : monter le contenu PiP dans une **racine React Native distincte**, hébergée par le view controller PiP, plutôt que de voler des vues à l'arbre principal. Le sous-arbre appartient alors vraiment au VC PiP et RN ne rencontre plus d'incohérence de parent. Coût : le contenu du PiP n'est plus littéralement le même élément que celui de l'app, ce qui fait basculer le point 5 vers la vue dédiée — et change le nom même de la lib. Non prototypé.
- **Le point 2 en dépend.** Si les vues ne bougent plus, « que voit l'utilisateur dans l'app pendant la projection » perd l'essentiel de sa difficulté : l'élément d'origine reste en place, intact.

## Amendement du bras H — l'alternative recommandée ci-dessus est écartée, et le point 5 se retranche par le bas

Le bras H du ticket `05` déplace **la vue-composant elle-même** au lieu de ses enfants, et le re-render structurel redevient légal : onze démontages sans incident là où le mécanisme précédent mourait au premier. La racine React distincte recommandée juste au-dessus **n'a pas à être écrite** — elle aurait coupé le contenu PiP du contexte et de l'état de l'app pour rien.

- **Le point 5 se tranche par le bas, contrairement à ce que disait l'amendement précédent : « projeter un élément existant » est tenable**, et avec un arbre React unique. La lib peut promettre la projection sans interdire à l'utilisateur de changer la forme de ce qu'il projette.
- **Le nom de la lib n'a plus à basculer vers la vue dédiée.** L'arbitrage du point 6 redevient libre.

Trois contraintes que le bras H laisse sur cette API :

1. **Le démontage de l'élément projeté lui-même reste un piège.** Si React démonte `<PictureInPicture>` pendant que la projection est active, c'est le parent de la vue-hôte qui butera sur l'assertion — le mécanisme protège les enfants, pas la racine projetée. L'API doit garantir la remise en place avant son propre démontage, et ce chemin n'est pas testé. Scénario ordinaire : l'utilisateur navigue ailleurs pendant que le PiP est ouvert. **À trancher ici, et probablement à prototyper.**
2. **Que voit l'utilisateur dans l'app pendant la projection** redevient une vraie question, et le point 2 reprend sa difficulté : la vue projetée quitte réellement l'arbre UIKit de l'app. Yoga continue d'en calculer la place, donc l'app garde un trou aux bonnes dimensions — reste à décider si l'API y met un placeholder.
3. **La mise en page dans la fenêtre n'est pas résolue.** Les enfants gardent les dimensions calculées pour la géométrie d'origine ; le bras H l'a contourné en les faisant tenir dans la taille de la fenêtre. C'est [#1673](https://github.com/react-native-webrtc/react-native-webrtc/issues/1673), toujours contourné et jamais traité : l'API doit dire qui pilote la taille du contenu projeté.

## Versements du contrat `06` — trois entrées, dont une promotion

Le contrat est arrêté : la lib **garantit un mécanisme, n'exige rien, ne promet rien sur le contenu**. Trois conséquences atterrissent directement sur cette API.

1. **La contrainte 1 ci-dessus cesse d'être un cas limite : elle devient le chemin nominal.** Le contrat retient que **le démontage du composant projeté ferme le PiP** — la lib arrête la projection et remet la vue en place avant de laisser le démontage se poursuivre. Ce chemin ne s'exécute donc plus « si l'utilisateur navigue par accident », il s'exécute **à chaque fermeture par démontage**. Or c'est la seule des quatre garanties de mécanisme qui n'est pas prouvée. Il faut le prototyper ici, et le corollaire de doc est à écrire : le composant projeté se monte à un niveau qui survit à la navigation — racine d'app, provider — jamais dans un écran.

   Les deux alternatives sont **écartées et n'ont pas à être prototypées** : racine React dédiée (deux mécanismes à maintenir, perte du contexte et de l'état de l'app) et rétention de la vue au-delà du démontage React (combat frontal avec le recyclage de vues de Fabric).

2. **Règle de conflit entre éléments candidats — nouveau point à trancher.** Le déclenchement retenu est *les deux* : automatique au passage en arrière-plan, **activé élément par élément en opt-in**, plus un démarrage manuel utilisable au premier plan comme en arrière-plan. Deux éléments peuvent donc se déclarer candidats à l'auto en même temps, alors qu'il n'y a **qu'un seul PiP sur tout le système** (ticket `03`) et que le prototype n'admet qu'une vue à la fois (`static weak var current`, `PipProbeModule.swift:19`). L'API doit dire qui gagne — le dernier monté, une priorité explicite, une erreur — et ce que devient le perdant.

3. **L'énumération des raisons d'indisponibilité devient de l'API publique.** Le contrat sépare deux régimes qu'il serait faux de confondre : les **erreurs de développeur** échouent bruyamment (Expo Go, New Arch désactivée, vue sans superview, config plugin absent), les **conditions d'environnement** ne lèvent jamais d'exception et se lisent dans un état (simulateur, autre PiP actif sur le système, démarrage auto désactivé dans les Réglages iOS, `isPictureInPicturePossible` à faux). Le point 4 de ce ticket — « une raison d'indisponibilité » — doit donc arrêter un type public, et le classement de chaque condition d'un côté ou de l'autre en fait partie.

**Ce que le contrat retire de ce ticket** : le point 6 (nom du package) n'a plus de contrainte de sens — la lib reste une lib de *projection*, pas de vue dédiée, donc le nom est libre de ce côté. Il reste contraint par le fait que `expo-pip` est déjà pris sur npm (ticket `03`). Et rien de ce ticket ne doit outiller la survie en arrière-plan sans contenu regardable : **pas de mode headless, pas de fenêtre invisible ou 1×1** — c'est une exclusion de contrat, pas une préférence.

## Résolution

**Un seul hôte, monté au-dessus de la navigation, dont l'app change le contenu.** L'API tient en trois exports : `<PictureInPicture>`, `PictureInPicture.start/stop`, `usePictureInPicture()`. Package **`expo-picture-in-picture`**.

- **Surface arrêtée** : [`assets/07-api-publique.tsx`](../assets/07-api-publique.tsx) — typecheckée sous `tsc --strict` depuis le projet du prototype (0 erreur), pas seulement écrite.
- **Formes écartées** : [`assets/07-api-esquisse.tsx`](../assets/07-api-esquisse.tsx) — la forme B multi-candidats et la variante portail y restent lisibles avec leur coût.

### Le point 1 n'était pas une décision

« Déclaratif ou impératif » est tranché par le mécanisme, pas par le goût : le bras H déplace **la vue-composant elle-même**, et c'est son `layoutSubviews` qui tient le cadrage dans la fenêtre (`PipProbeModule.swift:29-34`). Projeter la ref d'une `<View>` RN quelconque exigerait une classe de vue qui n'est pas la nôtre. **Le composant enveloppant est forcé.** Ce qui restait du point 1 — comment adresser le démarrage manuel — se résout par l'hôte unique : la cible est sans ambiguïté, donc un singleton de module suffit, sans refs.

### Ce que l'hôte unique fait au reste de la carte

C'est l'arbitrage structurant, et il rembourse deux dettes ouvertes ailleurs.

- **La règle de conflit entre candidats (versement `06.2`) est dissoute, pas tranchée.** Avec un seul hôte il n'y a pas deux candidats : monter un second est une erreur de développeur, bruyante. Rien à arbitrer, rien à documenter. Le `static weak var current` du prototype cesse d'être une limite à lever et devient la forme juste.
- **La garantie 4 est rétrogradée du chemin nominal au cas rare.** Le contrat `06` l'avait promue nominale en tenant pour acquis qu'on démonterait l'hôte en naviguant, et en assumait le coût — « naviguer ailleurs ferme la fenêtre ». La forme A transforme en **contrainte d'API** ce que `06` ne pouvait poser qu'en conseil de doc : l'hôte vit à la racine, donc naviguer ne le démonte pas, donc **naviguer ne ferme plus la fenêtre**. `06` n'avait pas tort ; il n'avait pas encore la forme qui rend son conseil structurel. Le coût se déplace sans disparaître : le contenu projetable doit être hissé à la racine avec son état.
- **Le point 5 se referme définitivement.** Changer le contenu projeté passe par le re-render structurel du sous-arbre — la garantie 2, **déjà prouvée** (11 démontages). La flexibilité de la forme A est la seule dont la preuve existe déjà.

### Les cinq autres points

2. **`placeholder`**, prop optionnelle rendue par-dessus l'emplacement libéré ; défaut = le trou nu. Entièrement JS : une `<View>` externe garde le slot de layout, la vue native part, le placeholder se superpose en absolu tant que `isActive`. **Aucune surface native ajoutée**, donc aucun risque pris sur le mécanisme prouvé.
3. **Quatre props de callback** sur l'hôte — `onStart`, `onStop`, `onStartFailed`, `onRestoreRequested` — plutôt qu'un émetteur, qui aurait imposé deux façons d'écouter le même événement pour un hôte unique. Les `will*` d'AVKit ne sont pas exposés en v1. **La lib répond toujours `restored = true` à iOS** après le callback (async admis) : répondre au système n'est jamais à la charge de l'app.
4. **`usePictureInPicture()` miroir d'AVKit** : `isSupported`, `isPossible`, `isActive`, `isSuspended`, plus une raison dérivée grossière. Aucune valeur inventée. Conforme aux deux régimes de `06` : les erreurs de développeur lèvent et **ne figurent pas** dans ce type.
6. **`expo-picture-in-picture`**, vérifié libre sur le registre npm ce jour. Écartés : `expo-live-pip` (collision de sens avec Live Activities), `expo-pip-view` (`react-native-pip-view` existe, 557 dl/sem), `expo-pip-projection` (exact mais introuvable à la recherche). Réserve assumée : le préfixe `expo-` fait « officiel Expo » sans l'être.

### Trois faits relevés dans les en-têtes du SDK iOS 26.5, non déductibles de la carte

Source : `$(xcrun --sdk iphoneos --show-sdk-path)/System/Library/Frameworks/AVKit.framework/Headers/`.

1. **Le réglage iOS « démarrage automatique » n'a aucun read public.** Grep sur tous les en-têtes AVKit : seul `canStartPictureInPictureAutomaticallyFromInline` existe, et c'est un *write*. **Correction au contrat `06`**, dont la liste des conditions d'environnement lisibles le mentionne : l'entrée est inimplantable et sort de l'énumération publique. Elle ne se manifeste que par un démarrage automatique qui n'arrive pas — indistinguable, à documenter comme tel.
2. **`isPictureInPictureSuspended` existe et n'est instruit nulle part dans la carte.** Quatrième état lisible, exposé dans `PipState`, sémantique inconnue — candidat sérieux à porter le cas FaceTime du forum 792440.
3. **AVKit expose six callbacks de délégué ; le prototype en implémente trois.** Manquent les deux `will*`, écartés, et surtout `restoreUserInterfaceForPictureInPictureStopWithCompletionHandler`, sur lequel l'API s'engage désormais **sans qu'une ligne l'ait jamais exercé**.

`AVPictureInPictureVideoCallViewController` est par ailleurs un `UIViewController` nu, sans API propre : `preferredContentSize` est le seul levier de taille, ce qui ferme la question 3 du bras H.

### Ce que cette résolution fait aux autres tickets

- **Nouveau ticket `12`** : preuve sur device des quatre mécanismes que cette API introduit sans les avoir exercés — garantie 4, `restore`, ratio dérivé de la source, `isPictureInPictureSuspended`. Bloque la spec `08`.
- **Ticket `06` : une correction**, la condition « démarrage auto désactivé dans les Réglages » retirée de l'énumération lisible ; le reste du contrat est tenu tel quel.
- **Ticket `08`** : gagne `12` comme bloqueur supplémentaire.
- **Fog « nom du package »** : la moitié npm est tranchée, l'organisation GitHub reste ouverte.
