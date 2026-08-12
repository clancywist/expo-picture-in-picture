# Visibilité de l'ancre : ce que la lib doit exiger de l'élément projeté

Type: prototype
Status: resolved
Blocked by: —

## Question

Graduation du ticket `14`, qui a trouvé la contrainte sans en délimiter le bord. Un slot rejeté hors du viewport fait retomber `isPictureInPicturePossible` à 0 et la fenêtre ne s'ouvre jamais — alors que la vue est montée, dans une `UIWindow`, non masquée, à la bonne taille. Seule sa position la disqualifie.

Cette contrainte n'existait pas quand le ticket `07` a arrêté sa forme d'API. Elle mord précisément là où le `07` a placé son pari : **un hôte unique hissé au-dessus de la navigation, dont l'app change le contenu**. Un hôte hissé à la racine est typiquement ce qu'on garde monté *sans* le montrer.

À trancher :

1. **Où est le bord ?** Seule la position hors viewport a été exercée. `isHidden = true`, `alpha = 0`, taille nulle, et un hôte simplement recouvert par un écran opaque ou un modal — lesquels disqualifient l'ancre ?
2. **Quand la condition est-elle lue ?** À l'armement, ou au moment où iOS ouvre la fenêtre ? La course E du `14` a armé avec `visible=0` et la fenêtre s'est ouverte 23 s plus tard, ancre revenue à l'écran — indice, pas preuve. La réponse décide si la lib doit surveiller l'ancre en continu ou seulement la mesurer une fois.
3. **Que fait la lib quand l'ancre sort de l'écran alors que l'abonnement est armé ?** Échouer bruyamment à l'armement, exposer une condition d'environnement lisible (registre du contrat `06`), ou laisser la fenêtre ne pas s'ouvrir en silence — ce que fait iOS aujourd'hui.
4. **La forme du `07` tient-elle ?** Si l'hôte unique doit rester visible, « hisser le contenu à la racine » ne suffit plus : il faut le hisser *et* le laisser à l'écran. À dire explicitement dans la spec `08`, ou à corriger dans la forme.

Deux contrôles à coût nul, restés non exercés au `14`, à faire dans la même session :

- L'auto-inline seul rouvre-t-il la fenêtre à chaque passage en arrière-plan, comme l'appel explicite de la course G ?
- `stopPictureInPicture()` désarme-t-il l'abonnement, ou faut-il détruire le contrôleur ? Le `stop()` du prototype détruit le contrôleur, donc la question n'a jamais été posée proprement.

Ce que le ticket doit répondre : l'énoncé exact de la contrainte de visibilité dans la spec `08`, et ce que la lib en fait — exigence documentée, condition lisible, ou erreur.

## Protocole et harnais

- **Protocole** : [`assets/16-protocole-ancre.md`](../assets/16-protocole-ancre.md) — trois pistes, onze courses, la table d'interprétation.
- **Harnais** : `experiments/video-pip-probe/`, section « Ticket 16 » de la sonde. Six états d'ancre (à l'écran, hors viewport, alpha 0, taille 0, `isHidden`, recouvert), les courses B et C scriptées.
- **Instrument neuf** : l'ancre est relevée à chaque seconde sur la même ligne que `poss` — `avis`, `ahid`, `aalpha`, `aw`×`ah`, `ahit` — là où le `14` ne la mesurait qu'à l'armement. `ahit` est le seul observable machine du cas « recouvert », où ni la géométrie ni la visibilité de l'ancre ne bougent.
- **`unarm()`** ajouté au module : `stopPictureInPicture()` sans détruire le contrôleur, ce que le `stop()` du prototype ne permettait pas de distinguer.

## Answer

**La contrainte est géométrique, pas visuelle, et elle est réévaluée à chaque ouverture.** L'ancre doit occuper un **rectangle non nul dans les bounds de sa fenêtre** et ne pas être `isHidden` ; l'alpha et l'occultation ne comptent pas. Une ancre totalement invisible à l'œil projette très bien.

Et la contrainte **ne mord qu'au moment où iOS ouvre la fenêtre**. Ni l'état à l'armement ni l'état pendant la projection ne comptent : un armement refusé se rattrape tout seul, un armement accepté ne garantit rien, et une fenêtre déjà ouverte survit à la disparition de son ancre.

**La forme du ticket `07` tient**, et le coût qu'elle craignait n'existe pas : un hôte hissé peut être `opacity: 0` ou recouvert par un écran de navigation opaque sans rien casser. Il doit seulement rester **posé quelque part dans le viewport, avec une surface non nulle**.

Campagne d'une session sur device (iPhone 17 Pro Max, iOS 26.5.2, build Debug), trace fichier, 9 courses. Instrument neuf : l'ancre relevée chaque seconde sur la même ligne que `poss` — `avis`, `ahid`, `aalpha`, `aw`×`ah`, `ahit` — là où le `14` ne la mesurait qu'une fois.

### 1. Le bord — ✅ six états, la règle est géométrique

| état | mesuré à l'armement | `poss` | fenêtre |
|---|---|---|---|
| à l'écran (A0) | `avis=1` `aw=200×100` | 1 | **s'ouvre** |
| hors viewport (A1) | `avis=0` | →0 | rien, processus suspendu |
| **alpha 0** (A2) | `aalpha=0.00` `ahit=0` | 1 | **s'ouvre** |
| **taille 0** (A3) | `aw=0×0` | →0 | rien, 15 s de suspension dans la trace |
| **isHidden** (A4) | `ahid=1` | →0 | rien, trace arrêtée net |
| **recouvert** (A5) | `ahit=0`, géométrie intacte | 1 | **s'ouvre** |

A1 réplique la course F du `14` avec l'autre déclencheur : la contrainte ne dépend donc pas du déclencheur, et le confondant introduit par le changement de trigger est fermé empiriquement.

**A5 est le résultat qui sauve la forme du `07`.** Un écran opaque plein cadre par-dessus l'ancre — `ahit` tombe à 0, la géométrie ne bouge pas — et la fenêtre s'ouvre quand même (`didStart` 15:27:21). Naviguer par-dessus l'hôte hissé n'est pas un problème.

**A2 le complète** : `alpha = 0` projette. La lib peut donc offrir « invisible tant que non projeté » sans aucune ruse, en `position: absolute` + `opacity: 0` à sa taille réelle.

**`ahit` n'est pas prédictif** — il vaut 0 pour deux des trois succès. Il ne sert qu'à prouver que le cas « recouvert » a bien été exercé.

### 2. Quand la condition est-elle lue ? — ✅ à chaque ouverture, et seulement là

Trois courses la datent, et elles se recoupent :

- **B3, seconde moitié** — armé ancre visible, une ouverture consommée, fenêtre fermée au tap, ancre retirée, sortie : **rien ne se rouvre**. L'abonnement est vivant (C1) mais l'ouverture est refusée.
- **B2** — armé ancre **hors écran** (`source/…/visible=0`), ancre remise 6 s plus tard, sortie : **`didStart` à 15:43:12**. Un armement refusé se rattrape entièrement.
- **B1** est répondu en substance par B3 : armé visible, ancre retirée, rien ne s'ouvre.

**Le contrôleur n'est pas invalidé par un refus** : `poss` remonte de 0 à 1 dès que l'ancre revient (15:39:54, 15:40:41, 15:43:09). Pas de verrou à sens unique, donc pas de contrôleur à reconstruire.

### 3. Une fenêtre ouverte survit à la perte de son ancre — ✅ découverte

Course B3, première moitié. À 15:30:09 l'ancre part hors viewport — `avis` 1→0, `ahit` 1→0 — et 51 s plus tard : `act=1`, `poss=1`, **aucun `didStop`**, compteur vivant, confirmé à l'œil par l'opérateur.

**C'est ce qui rend la forme du `07` viable.** Le scénario réel — l'utilisateur navigue ailleurs pendant que la fenêtre est ouverte — ne ferme pas la fenêtre.

**Corollaire sur l'instrument** : `poss` ne suit l'ancre **qu'à l'état inactif**. Fenêtre active, il reste à 1 alors que `avis` vaut 0. Toute lecture de `poss` comme « l'ancre est projetable » n'est valide que fenêtre fermée.

### 4. Les deux contrôles du `14` — ✅ soldés

**C1 — l'auto-inline est un abonnement permanent, lui aussi.** Un seul armement à 15:12:13, `didStart`, puis tap sur la fenêtre → `restore` + `didStop` à 15:16:40, puis **`didStart` à 15:16:43 sans nouvel armement**. Même forme que la course G. L'indiscernabilité des deux déclencheurs établie au `14` tient sur ce point de plus.

*Réserve de méthode : une première tentative a conclu à tort que la fenêtre « se rouvrait » à chaque sortie. Elle ne s'était jamais fermée — le `14` ayant établi qu'elle survit au premier plan, il n'y a rien à rouvrir. **Une course sur la réouverture exige de fermer la fenêtre par un tap d'abord.***

**C2 — `stopPictureInPicture()` ne désarme pas.** À 15:44:25, `unarm/act=1` → la fenêtre se ferme, puis **`didStart` à 15:44:39 à la sortie suivante**, sans réarmement. Et il ferme **en passant par le délégué `restore`** : `delegate/restore/appState=active` est émis dans la même milliseconde que l'appel.

**Conséquence pour l'API `07`** : `stop()` **ne peut pas être un passe-plat** vers `stopPictureInPicture()`, qui ne fait que fermer la fenêtre en cours. Désarmer exige de reposer `canStartPictureInPictureAutomaticallyFromInline = false`, et — la course G l'a montré pour l'appel explicite armé avec `auto=false` — de détruire le contrôleur si un `startPictureInPicture()` explicite a été émis. Et `stop()` déclenchera le propre `restore` de la lib : le chemin de restitution de la vue doit être idempotent, qu'il vienne d'un tap utilisateur ou d'un `stop()` programmatique.

### 5. Ce que la lib en fait — décision

**Une condition d'environnement vivante, exposée en observable.** Pas d'exception à l'armement : B2 prouve qu'un refus est transitoire et se rattrape, donc échouer bruyamment serait faux. Pas de silence non plus : la condition bascule à tout moment et l'app a un usage actionnable — griser son bouton « lire en PiP ».

Le canal est **gratuit** : `isPictureInPicturePossible` est observable en KVO, donc événementiel. Aucun sondage à payer — même critère que celui qui a tranché le ticket [`15`](15-signaler-le-gel-a-l-app-hote.md), qui refusait d'exposer le gel faute d'usage actionnable et par refus d'un sondage. Ici les deux conditions sont remplies dans l'autre sens.

Réserve à énoncer dans la spec : l'observable n'est valide **que fenêtre fermée** (point 3). Fenêtre ouverte, il ne dit plus rien de l'ancre.

### Amendements à porter

- **API `07`** — la forme tient. Ajouter à la documentation de `<PictureInPicture>` : **l'hôte doit rester monté, dans le viewport, avec une surface non nulle**, et ne pas être masqué. `opacity: 0`, `position: absolute` et un écran opaque par-dessus sont explicitement permis.
- **API `07`** — nouvelle entrée publique : la condition « projetable », observable et vivante, valide fenêtre fermée.
- **API `07`** — `stop()` n'est pas un passe-plat : voir point 4. À écrire dans la spec comme contrainte d'implémentation, pas comme choix.
- **Contrat `06`** — la condition d'environnement « l'élément projeté doit être à l'écran », ouverte au `14`, se précise : **rectangle non nul dans le viewport, non masqué**. L'invisibilité (alpha, occultation) n'en fait pas partie.
- **Contrat `06`** — garantie neuve, à ajouter au registre : **une fenêtre ouverte survit à la disparition de son ancre**. C'est ce qui permet de naviguer sans fermer.
- **Ticket `14`** — sa contrainte « l'ancre doit être à l'écran » est confirmée et bornée. Sa réserve « visibilité exigée à l'armement ou à l'ouverture ? » est tranchée : **à l'ouverture, à chaque fois**.

### Validité, et ce qui reste

Un seul device, iOS 26.5.2, build Debug, 9 courses, une session.

**Anomalie non expliquée, versée au ticket [`17`](17-declencheur-explicite-ancre-non-racine.md)** : la toute première course de la campagne — appel explicite seul (`auto=false`), ancre = le slot, `visible=1`, `poss=1` — **n'a rien ouvert** et le processus s'est suspendu (15:05:48). Les courses du `14` qui ouvraient sur appel explicite avaient toutes la **racine** pour ancre. Toute la campagne a été rebasculée sur l'auto-inline à partir de là, donc le résultat tient, mais il contredit l'indiscernabilité des deux déclencheurs établie au `14`.

**Leçon de harnais, à ne pas repayer** : le slot vivait au milieu d'un `ScrollView`, et atteindre les boutons de la campagne le faisait sortir du viewport — c'est-à-dire **la variable mesurée**. Deux courses ont mesuré « hors écran » en croyant mesurer « à l'écran ». Corrigé en épinglant l'ancre hors du `ScrollView`. La règle du `11` — un instrument ne doit pas contaminer sa propre mesure — a un pendant : **le geste de l'opérateur ne doit pas pouvoir changer la variable**.

**Seconde leçon** : un compte à rebours JS ne peut pas piloter une course où rien ne s'ouvre — le thread gèle avec le processus. Les deux premières passes de B2 ont restitué l'ancre au retour de l'opérateur, 28 s après l'armement au lieu de 5. Toute séquence à étapes doit être pilotée par des appuis, pas par des `setTimeout`.

Non exercé : le bord entre « taille 0 » et « 200×100 » — un hôte de 1×1 point passe-t-il ? Sans intérêt pour la spec, `alpha: 0` couvrant le besoin « invisible », mais à noter.
