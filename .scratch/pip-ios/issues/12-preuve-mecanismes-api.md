# Preuve sur device des mécanismes introduits par l'API

Type: prototype
Status: resolved
Blocked by: —

## Question

Le ticket `07` a arrêté une API qui s'engage sur quatre comportements qu'aucune ligne du prototype n'a jamais exercés. Rien à décider : une session device dans `experiments/video-pip-probe/`, un bras par point, balises HTTP conservées (elles ont rendu l'identité des bras opposable au ticket `09`). Garde-fou du ticket `11` applicable : borner chaque mesure au domaine de validité du canal — quitter le Wi-Fi imite un blocage.

1. **Garantie 4 — démonter l'hôte pendant la projection.** Le contrat `06` fixe le comportement (arrêter le PiP et remettre la vue en place avant de laisser le démontage se poursuivre) ; la forme A du ticket `07` l'a rétrogradé du chemin nominal au cas rare (Fast Refresh, teardown, hôte conditionnel) — mais c'est la seule garantie de mécanisme non prouvée, et la spec ne peut pas l'énoncer sans preuve. Démonter `<PipProbeView>` elle-même pendant la projection, au premier plan puis en arrière-plan. Le bras H a montré que le parent bute sur l'assertion quand la remise en place manque : vérifier que la remise en place *avant* démontage suffit, 5 cycles minimum.
2. **`restoreUserInterfaceForPictureInPictureStopWithCompletionHandler` — jamais implémenté.** L'API promet `onRestoreRequested` puis répond `restored = true`. À établir : le bouton « revenir à l'app » apparaît-il seulement sur `AVPictureInPictureVideoCallViewController` ? Le délégué est-il appelé app en arrière-plan ? Que fait `completionHandler(true)` quand l'app ne présente aucun view controller — et `false`, par contraste ?
3. **Ratio dérivé de la source.** L'API fait de `preferredContentSize` au ratio du slot mesuré le défaut. Deux réserves posées au ticket `07` : slot mesuré à 0 au premier layout (l'ordre exact entre passe Yoga et armement du contrôleur), et ratios extrêmes — une barre 390×72 donne-t-elle une fenêtre plate ou iOS clampe-t-il ? Le prototype fixait 200×200 en dur.
4. **`isPictureInPictureSuspended` — sémantique inconnue.** Exposé dans `PipState` sur la seule foi de l'en-tête SDK. Quand devient-il vrai ? Candidat à porter le cas FaceTime du forum [792440](https://developer.apple.com/forums/thread/792440) — recouvre le point 5 du ticket `11`, à trancher là-bas si ce bras le tranche d'abord.

Ce que le ticket doit répondre : la garantie 4 passe-t-elle de ❌ à ✅ dans le tableau du contrat `06`, et les trois comportements restants tels que la spec `08` les énoncera.

## Answer

**La garantie 4 passe de ❌ à ✅.** Sur les trois autres engagements : le délégué restore existe mais n'est pas ce que l'API `07` croyait, le ratio dérivé tient sans clamp mais pas au premier layout, et `isPictureInPictureSuspended` n'a jamais pu être levé — il sort de l'API. Une découverte transverse, hors des quatre points, coûte à `07` sa promesse la plus visible : `start()` ne projette pas, il arme.

Campagne d'une journée sur device (iPhone, iOS 26.5.2, bundle `com.clancywist.videopipprobe`), trace fichier du ticket `11`.

### 1. Garantie 4 — ✅ prouvée, 7 démontages sous projection, 0 incident

Démontages de `<PipProbeView>` elle-même pendant que la fenêtre est réellement projetée (`act=1`), app en arrière-plan :

| # | heure | garde | verdict |
|---|---|---|---|
| 1 | 11:11:10.418 | `async` | survit |
| 2 | 11:11:54.732 | `async` | survit |
| 3 | 11:11:59.925 | `async` | survit |
| 4 | 11:12:56.928 | **off** | **CRASH +2,5 s** |
| 5 | 11:13:17.021 | **off** | **CRASH +11,8 s** |
| 6 | 11:21:11.918 | `async` | survit |
| 7 | 11:25:09.524 | `async` | survit |
| 8 | 11:25:55.423 | `async` | survit |
| 9 | 11:26:20.428 | `async` | survit |

**7 démontages avec garde → 7 survies** (le ticket en exigeait 5). **2 sans garde → 2 crashes.** La garde `sync` a par ailleurs passé 5/5 au premier plan.

Le build est **Debug** : l'assertion `RCTViewComponentView.mm:184` est **vivante**. C'est un niveau de preuve supérieur au verdict Release du ticket `11` — là-bas l'assertion est compilée hors du binaire et le bug se manifeste en vidage silencieux ; ici elle est armée et ne se déclenche pas.

Ordre relevé à chaque cycle, marge 5 à 7 ms :

```
g4/bg/cycle/N/demontage
g4/demontage/garde=async
g4/prepare/async/entree
willMove/de=FillHost/vers=RCTViewComponentView    ← remise en place
stop/tick=N
willMove/de=RCTViewComponentView/vers=nil          ← démontage Fabric
```

Le mécanisme qui rend l'`async` suffisant : le cleanup de `useLayoutEffect` court dans `commitMutationEffects`, **avant** que Fabric n'empile sa transaction de montage sur la main queue. Un bloc posté depuis ce cleanup arrive donc encore avant le démontage natif. La garde `sync` donne le même ordre par construction.

Texte exact du crash sans garde :

```
NSInternalInconsistencyException
'Attempt to unmount a view which is mounted inside a different view.
 (parent: <RCTViewComponentView: tag = 316>, child: <PipProbe.PipProbeView: tag = 274>,
  index: 36, existing parent: 0)'   — RCTViewComponentView.mm:184
```

Deux modes d'échec à énoncer dans la spec : **Debug plante bruyamment, Release se vide en silence** (ticket `11`). La garantie 4 n'est donc pas un confort de propreté — sans elle, le bug est invisible en production.

### 2. Délégué restore — ✅ appelé, mais il n'y a pas de bouton et la réponse ne sert à rien

Trois faits, dans l'ordre des questions du ticket :

- **Aucun bouton « revenir à l'app »** dans la fenêtre `AVPictureInPictureVideoCallViewController` — confirmé visuellement deux fois. La fenêtre n'offre que la fermeture et le rangement par glissement.
- **Le délégué est appelé quand même**, à chaque retour dans l'app : `delegate/restore/appState=active/presente=aucun/reponse=…`. Il n'est donc pas déclenché par un bouton, mais par le retour au premier plan.
- **`completionHandler(false)` est indiscernable de `completionHandler(true)`** :

```
true    repondu 11:32:27.978 → didStop 11:32:28.517    +0,539 s
false   repondu 20:26:32.420 → didStop 20:26:32.952    +0,532 s
```

7 ms d'écart. L'app ne présentant aucun view controller, iOS ferme le PiP dans les deux cas.

**Conséquence pour l'API `07`** : `onRestoreRequested` existe et sera appelé, mais la spec ne doit pas le présenter comme « l'utilisateur a tapé le bouton retour » — il n'y a pas de bouton. Sa sémantique réelle est « l'app revient au premier plan, range ton UI ». Le booléen de réponse se documente comme **sans effet observable sur cette route** ; on le transmet pour la forme.

### 3. Ratio dérivé — ✅ honoré sans clamp, ❌ le slot vaut 0 au premier layout

| slot demandé | fenêtre accordée | ratio demandé | ratio rendu |
|---|---|---|---|
| 200 × 100 | 209 × 104 | 2,000 | 2,010 |
| 440 × 478 | 192 × 209 | 0,920 | 0,919 |
| 390 × 72 | **418 × 77** | 5,417 | 5,429 |
| 120 × 300 | **145 × 363** | 0,400 | 0,399 |
| 200 × 200 (en dur) | 308 × 308 | 1,000 | 1,000 |

**Aucun clamp.** Une barre 390×72 donne une fenêtre réellement plate. iOS choisit librement l'échelle — 145 à 418 px de large — mais respecte le ratio à ~0,5 %.

La réserve du `07` est confirmée : `size/slot=0x0/preferred=200x200/derive=1`, **3 fois sur 3**. Un run antérieur a même donné `rn/absent` — la vue n'existait pas encore. L'API ne doit donc **pas armer le contrôleur dans le tick du montage** : dériver après le premier layout, avec repli sur un ratio par défaut si le slot est encore nul.

### 4. `isPictureInPictureSuspended` — ❌ jamais observé vrai, à retirer de l'API

**976 échantillons d'état sur toute la campagne, dont 418 fenêtre active. `susp=1` : 0.** Écran verrouillé, fenêtre rangée hors écran, vidéo plein écran dans Safari, appel FaceTime — rien ne l'a levé.

Le fait le plus parlant est la fin de trace : elle s'arrête net à 20:27:36, échantillons à 60 fps puis plus rien, **alors que la fenêtre était encore active** (`act=1`, `pw=191/ph=208`). Le processus a cessé de s'exécuter sans que la propriété passe à 1.

Ce n'est donc pas l'instrument du gel relevé au ticket `11` : les 4 suspensions de processus, 254 s cumulées fenêtre ouverte, **ne se lisent pas** dans `isPictureInPictureSuspended`. Décision : **retirer le champ de `PipState`** dans l'API `07`. Un état qu'on ne sait pas déclencher est un contrat qu'on ne peut pas tenir. Le point 5 du ticket `11` (cas FaceTime du forum [792440](https://developer.apple.com/forums/thread/792440)) ne trouve donc pas son porteur ici et reste entier au ticket `13`.

### Découverte transverse — le PiP video-call ne démarre qu'au passage en arrière-plan

Hors des quatre points, mais elle touche l'API. Sur **8 démarrages**, `didStart` précède la balise JS `background/arm` de **0,18 à 0,23 s** : iOS ouvre la fenêtre pendant la transition vers l'arrière-plan, jamais avant. Rentrer dans l'app produit systématiquement `didStop` 1 à 2 s plus tard. **Premier plan de l'app et fenêtre PiP sont mutuellement exclusifs.**

Cela met en défaut la promesse « démarre maintenant » de `PictureInPicture.start()` arrêtée au ticket `07` : `start()` ne peut qu'**armer**, la fenêtre s'ouvrant au prochain passage en arrière-plan.

**Restriction** : on n'a pas su distinguer `canStartPictureInPictureAutomaticallyFromInline` d'un `startPictureInPicture()` explicite — les deux étaient armés simultanément dans tous les runs, et le sélecteur ajouté pour les séparer n'a pas été exercé. C'est une observation solide sur le *quand*, pas une conclusion sur le *pourquoi* → ticket `14`.

### Amendements à porter

- **Contrat `06`** : garantie 4 ❌ → ✅, avec ses deux modes d'échec (Debug plante, Release se vide).
- **API `07`** : `start()` arme et ne projette pas ; `onRestoreRequested` n'est pas un bouton et sa réponse est sans effet ; `isPictureInPictureSuspended` sort de `PipState` ; la dérivation du ratio s'arme après le premier layout, jamais dans le tick de montage.

### Validité

Un seul device, iOS 26.5.2. La campagne garantie 4 tourne en **Debug** — assertion vivante, ce qui la renforce — tandis que le verdict Release du ticket `11` reste le complément nécessaire. Ratios et délégué relevés sur la même session.
