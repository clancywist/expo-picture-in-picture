# `expo-picture-in-picture` — spécification d'implémentation

Projeter un sous-arbre React Native vivant dans la fenêtre Picture-in-Picture d'iOS.

**Statut** : spec d'implémentation, arrêtée le 11 août 2026. Elle est l'artefact de destination de la carte Wayfinder `.scratch/pip-ios/map.md` et assemble seize tickets fermés. Chaque affirmation renvoie au ticket qui la porte ; aucune n'est ajoutée ici.

**Ce qu'elle n'est pas** : la librairie. L'écriture du package publiable est un chantier séparé.

**Base de preuve** : iPhone 17 Pro Max, iOS 26.5.2, Expo SDK 57 / RN 0.86, un seul device. Prototype jetable : [`experiments/video-pip-probe/`](experiments/video-pip-probe).

---

## 1. Le problème et le cas d'usage cible

### Ce que la lib fait

Elle projette un sous-arbre React Native — **vivant, pas figé** — dans la fenêtre PiP d'iOS. Le contenu continue de se mettre à jour pendant que l'utilisateur est ailleurs, et la fenêtre flotte **au-dessus de l'app en cours d'utilisation**, y compris au-dessus de l'app hôte elle-même.

### Le discriminant, à écrire en tête de la doc publique

Le concurrent n'est pas une autre lib PiP, c'est **Live Activities** (`ActivityKit`), et il gagne partout où la donnée est structurée, tient dans 4 Ko et se met à jour lentement — sans exiger de processus vivant (ticket `04`). Score de match et suivi de livraison sont ses exemples canoniques ; le lecteur audio est déjà couvert par le Now Playing système.

Ce qui reste au PiP est exclusif et c'est toute la promesse de la lib :

> **Garder un morceau vivant de son UI sous les yeux pendant qu'on utilise une autre app**, avec des pixels arbitraires, sans plafond de 4 Ko ni de 8 h, sans push serveur à monter, et en réutilisant les composants React qui existent déjà dans l'app.

Une Live Activity ne flotte pas au-dessus de l'app en cours d'utilisation : en plein écran ailleurs, il n'en reste que la pilule de la Dynamic Island.

### Ce que la lib ne revendique pas

- **Elle ne promet rien sur le contenu.** Elle garantit un mécanisme (§4.1). Ce que deviennent le toucher, les modales ou la mise en page relève de React Native et d'iOS.
- **La survie du processus en arrière-plan est un effet de bord**, documenté comme tel et jamais vendu. Pas de mode headless, pas de fenêtre invisible ou 1×1 — c'est une exclusion de contrat, pas une préférence (ticket `06`).
- **Les flux visio / WebRTC ne sont pas la cible** : les SDK WebRTC embarquent déjà leur propre PiP.

---

## 2. Architecture native

### 2.1 Route retenue : `AVPictureInPictureVideoCallViewController`

Un `AVPictureInPictureController` alimenté par une `ContentSource(activeVideoCallSourceView:contentViewController:)`, dont le `contentViewController` est un `AVPictureInPictureVideoCallViewController`.

**Prouvée sur device, sur notre propre code** (ticket `05`) : une `UIView` UIKit ordinaire s'y affiche **et s'y anime en arrière-plan** — 1 368 ticks consécutifs à 1 Hz, aucun manquant. Un sous-arbre React Native aussi — 954 ticks JS consécutifs.

**Route B (rastérisation `CVPixelBuffer` / `CMSampleBuffer`) n'a pas à être écrite.** Elle n'avait de sens que si les vues UIKit ne s'affichaient pas ; elles s'affichent. La variante « UI arbitraire » de la route B exigeait par ailleurs une API privée (ticket `01`).

`AVPictureInPictureVideoCallViewController` est un `UIViewController` nu, sans API propre : **`preferredContentSize` est le seul levier de taille** (ticket `07`).

### 2.2 Le mécanisme d'intégration React Native — « bras H »

C'est la décision la plus lourde de toute la carte, et elle se joue sur une ligne.

> **On déplace la vue-composant `ExpoView` elle-même dans le view controller PiP. On ne déplace jamais ses enfants.**

**Pourquoi.** `RCTViewComponentView.mm:184` porte l'assertion :

```objc
RCTAssert(childComponentView.superview == self.currentContainerView, …)
```

Elle compare le superview de l'enfant **à son parent React**, pas à un emplacement absolu. Or `public typealias ExpoView = ExpoFabricView`, et `ExpoFabricViewObjC : RCTViewComponentView` : **la vue Expo *est* la vue-composant Fabric**, et les enfants RN s'y montent directement. En emmenant la vue-composant, les enfants gardent le superview que React leur croit **où que la vue-hôte atterrisse** — l'assertion est vraie par construction.

**Le mécanisme concurrent est disqualifié deux fois.** Verser les enfants dans la fenêtre — ce que fait `insertFallbackView:` dans [`PIPController.m`](https://github.com/react-native-webrtc/react-native-webrtc/blob/master/ios/RCTWebRTC/PIPController.m) de `react-native-webrtc`, 322 k téléchargements/semaine :

| build | comportement au premier démontage d'un enfant reparenté | ticket |
|---|---|---|
| **Debug** | **bloque l'app**, 3 fois sur 3. Thread principal figé, pas de RedBox, survit à `SIGKILL`, seul un force-quit en vient à bout | `05` (bras R+) |
| **Release** | **se vide en silence** : reparentage unique au démarrage, mutations suivantes envoyées dans la vue d'origine restée dans l'app, premier démontage définitif. 30 mutations dont 8 démontages, aucun crash, fenêtre qui ne change plus d'aspect | `11` |

Le mécanisme H n'est donc pas un choix de propreté : **c'est le seul qui rende du contenu vivant**. Le « we don't support arbitrary compositions there » du mainteneur de `react-native-webrtc` n'était pas de la prudence, c'est ce mur.

**Conséquence heureuse : l'arbre React reste unique.** Une seconde racine React aurait coupé le contenu PiP du contexte et de l'état de l'app hôte. Elle n'a pas à être écrite.

### 2.3 Layout de la vue projetée

Yoga continue de poser le frame de la vue projetée depuis l'arbre d'origine. Deux recadrages, des deux côtés (`PipProbeModule.swift:325-341`) :

- La vue projetée surcharge `layoutSubviews` et se recale sur `projectionHost.bounds` tant qu'elle est projetée.
- La vue-hôte côté PiP (`FillHost`) recale ses sous-vues sur ses `bounds` à chaque passe — nécessaire parce qu'elle reçoit la vue projetée **avant** la moindre passe de layout, quand ses bounds sont encore nulles.

**Limite héritée et non résolue** : les enfants gardent les dimensions calculées pour la géométrie d'origine, pas pour celle de la fenêtre. C'est [react-native-webrtc#1673](https://github.com/react-native-webrtc/react-native-webrtc/issues/1673), toujours contourné et jamais traité. Testé seulement sur un hôte de taille fixe.

### 2.4 Déclencheur — armer l'auto-inline, et rien d'autre

> **Contrainte d'implémentation, décision motivée : ne jamais appeler `startPictureInPicture()`.**
> À écrire comme telle dans le code, sinon un futur contributeur la défera en croyant simplifier (ticket `17`).

La lib pose `canStartPictureInPictureAutomaticallyFromInline = true` et rien d'autre.

Le raisonnement (ticket `17`) :

1. **L'ancre de la lib n'est jamais la vue racine** — l'hôte `<PictureInPicture>` est structurellement le slot. La seule cellule du tableau que la lib emprunte est « ancre = slot », où l'auto-inline est prouvé.
2. **L'appel explicite n'est prouvé que sur la racine** (ticket `14`, courses A et G), configuration que la lib n'aura jamais. Une anomalie inexpliquée du ticket `16` — appel explicite seul, ancre = slot, rien ne s'ouvre — est le signal que la transposition n'est pas gratuite.
3. **Il n'offre aucune capacité de plus** : ni ouverture au premier plan, ni commande à un coup. Un chemin de code sans bénéfice et à preuve incomplète se supprime, il ne se teste pas.

**Phrase à ne pas écrire dans la doc** : « les deux déclencheurs sont le même comportement sous deux noms ». Ce qui s'écrit : *la lib arme l'auto-inline ; l'appel explicite n'a été prouvé équivalent que sur une ancre racine, configuration que la lib n'emprunte pas.*

### 2.5 Ce qu'est réellement l'armement

**`start()` n'est ni une projection ni une commande : c'est un abonnement permanent** (ticket `14`, course G ; confirmé pour l'auto-inline au ticket `16`, course C1).

- Un seul armement rouvre la fenêtre **à chaque** passage en arrière-plan, indéfiniment.
- Il survit à une fermeture demandée par l'utilisateur.
- **Aucun des deux déclencheurs n'ouvre la fenêtre pendant que l'app est au premier plan.** La fenêtre s'ouvre *pendant la transition* vers l'arrière-plan — `didStart` précède la balise JS `background` de 0,18 à 0,23 s, 8 fois sur 8 (ticket `12`).
- **AVKit n'offre aucun moyen d'exprimer « projeter une seule fois ».** Un one-shot ne peut être qu'une émulation de la lib, en détruisant le contrôleur sur `didStop`. La v1 ne l'offre pas.

### 2.6 Le désarmement n'est pas un passe-plat

> **`stopPictureInPicture()` ne désarme pas** (ticket `16`, contrôle C2). Il ferme la fenêtre en cours — en passant par le délégué `restore` — et la fenêtre **se rouvre à la sortie suivante**.

`stop()` doit donc :

1. reposer `canStartPictureInPictureAutomaticallyFromInline = false` ;
2. détruire le contrôleur (seul désarmement réel établi) ;
3. rendre la vue projetée à son parent React.

Et puisque `stopPictureInPicture()` déclenche le `restore` de la lib elle-même, **le chemin de restitution de la vue doit être idempotent**, qu'il vienne d'un tap utilisateur ou d'un `stop()` programmatique.

### 2.7 Restitution de la vue sur `didStop` — obligatoire

> `pictureInPictureControllerDidStopPictureInPicture` **doit rendre la vue à son parent React**, à l'index d'origine.

La fermeture est déclenchable par l'utilisateur à tout instant et sans que la lib ait la main (§3.5). Le prototype ne restituait que dans son propre `stop()` : la vue React projetée est restée **orpheline dans un contrôleur fermé pendant 2 min 24 s**, l'arbre React ayant un trou pendant tout ce temps (ticket `14`). C'est le mode d'échec silencieux du ticket `11`, cette fois au premier plan.

### 2.8 Garde de démontage — la garantie 4

Quand React démonte l'hôte pendant que la fenêtre est projetée, **la lib remet la vue en place avant de laisser le démontage se poursuivre**.

L'implémentation prouvée (ticket `12`) : le cleanup d'un `useLayoutEffect` poste la remise en place côté natif.

```tsx
useLayoutEffect(() => () => { void NativeModule.prepareUnmount() }, [])
```

**Pourquoi l'`async` suffit** : le cleanup court dans `commitMutationEffects`, **avant** que Fabric n'empile sa transaction de démontage sur la main queue. Un bloc posté depuis ce cleanup arrive donc encore avant le démontage natif. Marge relevée : 5 à 7 ms. Ordre observé à chaque cycle :

```
prepare/async/entree
willMove/de=FillHost/vers=RCTViewComponentView    ← remise en place
willMove/de=RCTViewComponentView/vers=nil         ← démontage Fabric
```

**Preuve** : 7 démontages sous fenêtre active avec la garde → **7 survies** ; 2 sans garde → **2 crashes**. En build **Debug**, donc assertion vivante. Sans garde :

```
NSInternalInconsistencyException
'Attempt to unmount a view which is mounted inside a different view.
 (parent: <RCTViewComponentView: tag = 316>, child: <PipProbeView: tag = 274>,
  index: 36, existing parent: 0)'   — RCTViewComponentView.mm:184
```

Une variante `sync` donne le même ordre par construction et a passé 5/5 au premier plan.

### 2.9 Ratio de la fenêtre

`preferredContentSize` posé au ratio du slot mesuré. **iOS respecte le ratio à ~0,5 % et ne clampe pas** (ticket `12`) :

| slot demandé | fenêtre accordée | ratio demandé | ratio rendu |
|---|---|---|---|
| 200 × 100 | 209 × 104 | 2,000 | 2,010 |
| 440 × 478 | 192 × 209 | 0,920 | 0,919 |
| **390 × 72** | **418 × 77** | 5,417 | 5,429 |
| **120 × 300** | **145 × 363** | 0,400 | 0,399 |

Une barre 390×72 donne une fenêtre réellement plate. iOS choisit librement l'échelle (145 à 418 px de large).

> **Contrainte d'implémentation : ne jamais armer le contrôleur dans le tick du montage.** Le slot est mesuré à **0×0 trois fois sur trois** au premier layout, et un run antérieur a même donné `rn/absent` — la vue n'existait pas encore. Dériver **après le premier layout**, avec repli sur un ratio par défaut si le slot est encore nul.

### 2.10 Session audio — ne toucher à rien

> **La lib ne pose aucune session, n'en délègue aucune, n'en lit aucune.**

**AVKit ne s'approprie pas la session sur `AVPictureInPictureVideoCallViewController`** (ticket `05`) — contrairement à `AVPlayerViewController`, où il coupe la musique de l'utilisateur et prend Now Playing sans qu'un son soit émis (ticket `09`). **Le comportement d'AVKit dépend du type de contrôleur PiP**, et la route retenue est du bon côté de cet écart.

C'est aussi ce que fait déjà `PIPController.m`, qui n'appelle jamais `AVAudioSession` — ce qui n'était pas un oubli mais la bonne architecture (ticket `10`).

---

## 3. API publique

Package : **`expo-picture-in-picture`** (vérifié libre sur npm ; `expo-pip` est pris). Réserve assumée : le préfixe `expo-` fait « officiel Expo » sans l'être.

Surface typecheckée sous `tsc --strict` : [`.scratch/pip-ios/assets/07-api-publique.tsx`](.scratch/pip-ios/assets/07-api-publique.tsx).

### 3.1 Forme : un hôte unique, monté au-dessus de la navigation

```tsx
<PictureInPicture autoEnter placeholder={…} style={{ height: 72 }}>
  {pinned === 'player' ? <MiniPlayer /> : <RouteMap />}
</PictureInPicture>
```

**Un seul hôte par app, dont l'app change le contenu.** En monter deux est une erreur de développeur, bruyante.

**Le composant enveloppant n'était pas un choix de goût.** Le mécanisme H déplace la vue-composant elle-même, et c'est son `layoutSubviews` qui tient le cadrage dans la fenêtre : projeter la ref d'une `<View>` RN quelconque exigerait une classe de vue qui n'est pas la nôtre (ticket `07`).

**Ce que l'hôte unique rembourse** : il **dissout** la règle de conflit entre candidats au lieu de la trancher — avec un seul hôte il n'y a pas deux candidats — et il transforme en contrainte d'API ce qui n'était qu'un conseil de doc : l'hôte vit au-dessus de la navigation, donc naviguer ne le démonte pas, donc **naviguer ne ferme pas la fenêtre**.

Le coût se déplace sans disparaître : **le contenu projetable doit être hissé au-dessus de la navigation, avec son état.**

### 3.2 La surface

```ts
type PipState = {
  isSupported: boolean;   // isPictureInPictureSupported() — faux sur simulateur
  isPossible: boolean;    // isPictureInPicturePossible — voir §3.4
  isActive: boolean;
  unavailabilityReason?: 'unsupported-device' | 'not-currently-possible';
};

type PictureInPictureProps = {
  children: React.ReactNode;
  autoEnter?: boolean;          // armé dès le montage. Défaut : false
  placeholder?: React.ReactNode;
  aspectRatio?: number;         // défaut : dérivé du slot mesuré (§2.9)
  style?: StyleProp<ViewStyle>;
  onStart?: () => void;
  onStop?: () => void;
  onStartFailed?: (error: Error) => void;
  onRestoreRequested?: () => void | Promise<void>;
};

function PictureInPicture(props: PictureInPictureProps): JSX.Element;
namespace PictureInPicture {
  function start(): Promise<void>;   // arme
  function stop(): Promise<void>;    // désarme
}
function usePictureInPicture(): PipState;
```

### 3.3 `autoEnter`, `start()` et `stop()` désignent le même armement

C'est le point que la spec doit désambiguïser, parce que les tickets `14` et `17` ont retiré la distinction que le contrat `06` croyait faire.

| surface | effet |
|---|---|
| `autoEnter` | armé dès le montage de l'hôte |
| `start()` | arme plus tard, impérativement |
| `stop()` | désarme (§2.6) |

**Il n'y a qu'un seul mécanisme natif dessous** : `canStartPictureInPictureAutomaticallyFromInline`. L'opt-in « auto par élément + manuel » du contrat `06` **ne recouvre pas deux comportements natifs distincts** — c'est une distinction que la lib inventerait (ticket `14`).

**À documenter sans ambiguïté** : ni l'un ni l'autre n'ouvre la fenêtre pendant que l'app est au premier plan. `start()` **arme**, il ne projette pas. La fenêtre s'ouvre au prochain passage en arrière-plan.

### 3.4 Ce que l'hôte doit respecter — la contrainte d'ancre

> **L'hôte doit rester monté, occuper un rectangle non nul dans les bounds de sa fenêtre, et ne pas être `isHidden`.**

**La contrainte est géométrique, pas visuelle** (ticket `16`, six états exercés) :

| état de l'hôte | fenêtre |
|---|---|
| à l'écran | **s'ouvre** |
| `alpha: 0` / `opacity: 0` | **s'ouvre** |
| recouvert par un écran opaque plein cadre | **s'ouvre** |
| hors viewport (`left: -1000`) | rien |
| taille 0 | rien |
| `isHidden` | rien |

**`opacity: 0` et « recouvert par un écran de navigation » sont explicitement permis.** C'est ce qui sauve la forme de l'API : un hôte hissé au-dessus de la navigation peut être invisible, il doit seulement rester posé quelque part dans le viewport avec une surface non nulle.

**La condition est relue à chaque ouverture, jamais à l'armement** :

- un armement refusé **se rattrape** dès que l'ancre revient (`didStart` 3 s après le retour) ;
- un armement accepté **ne garantit rien** ;
- le contrôleur **n'est jamais invalidé** — `poss` remonte de 0 à 1 tout seul. Pas de contrôleur à reconstruire.

**Et une fenêtre déjà ouverte survit à la disparition de son ancre** — 51 s mesurées, contenu vivant, aucun `didStop`. Naviguer ailleurs pendant la projection ne ferme pas la fenêtre.

**Réserve à énoncer dans la doc de `isPossible`** : l'observable ne suit l'ancre **qu'à l'état inactif**. Fenêtre ouverte, il reste à 1 alors que l'ancre a disparu. Toute lecture de `isPossible` comme « l'ancre est projetable » n'est valide que fenêtre fermée.

**Mode d'échec** : quand l'ancre disqualifie, iOS n'ouvre rien **et ne signale rien** — aucun `didStart`, aucun `failedToStart`. `onStartFailed` ne se déclenche pas sur ce chemin. C'est `isPossible` qui porte l'information.

### 3.5 `onRestoreRequested` — pas ce que le nom laisse croire

> **Il n'y a aucun bouton « revenir à l'app » dans la fenêtre** (ticket `12`, confirmé visuellement deux fois). **La fenêtre entière est ce bouton** : taper dessus appelle le délégué `restore` puis ferme la fenêtre (ticket `14`, course D).

Ce que la doc doit dire : *l'utilisateur a tapé la fenêtre pour revenir à l'app ; range ton UI.* L'app s'en sert pour naviguer.

**La lib répond toujours `restored = true` à iOS** après le callback (async admis) : répondre au système n'est jamais à la charge de l'app. Le booléen est **sans effet observable sur cette route** — `completionHandler(false)` et `completionHandler(true)` sont séparés de 7 ms sur le `didStop` qui suit. On le transmet pour la forme.

**Correction à ne pas perdre** : le ticket `12` avait attribué ce délégué au retour au premier plan. C'est faux — c'était le geste de l'opérateur (le tap) qui le déclenchait. **Premier plan et fenêtre PiP ne s'excluent pas** (§4.1, garantie 5).

### 3.6 `placeholder`

Prop optionnelle rendue par-dessus l'emplacement libéré tant que `isActive` ; défaut = le trou nu.

**Entièrement JS, aucune surface native ajoutée** : une `<View>` externe garde le slot de layout, la vue native part, le placeholder se superpose en absolu. Aucun risque pris sur le mécanisme prouvé.

### 3.7 Hors surface, à dessein

- **Pas de `willStart` / `willStop`** — AVKit les expose, rien ne les a réclamés en v1.
- **Pas d'`isSuspended`** — `isPictureInPictureSuspended` n'a **jamais été observé vrai** : 976 échantillons au ticket `12` dont 418 fenêtre active (écran verrouillé, fenêtre rangée, plein écran, FaceTime), plus la campagne entière du ticket `13`. La trace s'arrête même net, processus mort, fenêtre encore active, sans qu'il passe à 1. **Un état qu'on ne sait pas déclencher est un contrat qu'on ne peut pas tenir.**
- **Pas d'`onSuspend` / `onResume` ni de champ de gel** — voir §4.4.
- **Pas de mode headless, de fenêtre invisible ou 1×1** — exclusion de contrat.
- **Pas de règle de conflit entre candidats** — un seul hôte, le conflit est structurellement impossible.
- **Pas de mode « projection immédiate »** — AVKit ne le permet pas (§2.5).
- **Aucune promesse sur le contenu** — toucher, modales, mise en page.

---

## 4. Contrat lib ↔ app hôte

> **La lib garantit un mécanisme, n'exige rien, et ne promet rien sur le contenu.**

### 4.1 Les garanties de mécanisme — le contrat, énumérable et prouvé

| | Garantie | Preuve |
|---|---|---|
| 1 | Le sous-arbre est reparenté dans la fenêtre et continue d'y rendre | ✅ 954 ticks JS consécutifs, device (`05`) |
| 2 | Le re-render structurel du sous-arbre projeté est légal | ✅ 11 démontages d'enfants sans incident (`05`) |
| 3 | La vue revient à sa place à la sortie du PiP | ✅ réinsertion à l'index d'origine (`05`) |
| 4 | Le démontage de l'hôte lui-même ne casse pas l'app | ✅ 7 démontages avec garde → 7 survies ; 2 sans garde → 2 crashes, **en Debug** (`12`) |
| 5 | Une fenêtre ouverte survit à la disparition de son ancre | ✅ 51 s, `act=1`, aucun `didStop` (`16`) |

**Deux modes d'échec à énoncer**, parce qu'ils ne se ressemblent pas : **Debug plante bruyamment, Release se vide en silence.** La garantie 4 n'est pas un confort de propreté — sans elle, le bug est invisible en production.

### 4.2 Ce que la lib exige de l'app hôte — rien

Vérifié sur le projet natif du prototype plutôt que déduit : `UIBackgroundModes` est **absent** de l'`Info.plist` (la clé n'existe pas), et le fichier d'entitlements est un dictionnaire vide. Le bras N du ticket `05` a tenu 954 ticks dans ces conditions.

- Aucune clé `Info.plist`, aucun entitlement, aucun background mode, aucune session audio, aucun son.
- **Un config plugin est publié malgré tout, vide de contenu natif** — point d'ancrage pour de futurs besoins, et convention des modules Expo. Il ne coûte rien : un module natif interdit déjà Expo Go, donc le dev client était de toute façon obligatoire.

C'est le renversement le plus important de la carte. Toute la planification tenait pour acquis, depuis le ticket `02`, que la lib exigerait un background mode déclaré **et la justification à porter devant App Review** — présenté comme « le seul point non automatisable ». **Un PiP actif maintient à lui seul le processus et le thread JS vivants.**

### 4.3 Régimes d'échec — deux familles, séparées par nature

**Erreurs de développeur → échec bruyant et immédiat**, en dev comme en prod, avec un message qui nomme la cause *et* le correctif.

- Expo Go (un module natif y est interdit)
- New Architecture désactivée
- Hôte absent au moment d'un `start()`
- Second hôte monté
- Vue projetée sans superview
- Config plugin absent

Une New Arch désactivée ne se répare pas toute seule : la présenter comme une indisponibilité ordinaire enverrait le développeur chercher un bug d'environnement là où il a oublié une ligne.

**Conditions d'environnement → jamais d'exception.** La lib expose un état lisible, l'app décide quoi montrer.

- Simulateur — le PiP n'y fonctionne pas du tout
- Un autre PiP déjà actif sur le système (un seul PiP sur tout l'OS)
- Ancre hors viewport, de taille nulle ou masquée (§3.4)
- `isPictureInPicturePossible` à faux pour toute autre raison

**Une condition réelle et non lisible, à documenter comme telle** : le réglage iOS « démarrage automatique du PiP » n'a **aucun read public** — grep sur tous les en-têtes AVKit du SDK 26.5, seul `canStartPictureInPictureAutomaticallyFromInline` existe et c'est un *write*. Elle ne se manifeste que par un démarrage automatique qui n'arrive pas, indistinguable d'autre chose.

`isPossible` est observable en **KVO**, donc événementiel : la condition « projetable » est exposée en observable vivant, **sans sondage à payer**.

### 4.4 Suspension du processus — la limite à énoncer en prose

À reprendre tel quel dans la doc publique :

> **Suspension du processus.** Quand le device est verrouillé, iOS suspend le processus de l'app une dizaine de secondes plus tard, fenêtre PiP ouverte ou non. La fenêtre reste alors affichée, **figée sur sa dernière image** ; le contenu cesse d'être mis à jour jusqu'au déverrouillage, où il reprend exactement où il s'était arrêté. Mesuré sur iPhone 17 Pro Max / iOS 26.5.2 : deux épisodes de 175 s et 180 s, aucun tick perdu à la reprise.
>
> Aucune autre condition observée ne fige la fenêtre — ni l'écran éteint seul, ni la fenêtre rangée contre le bord, ni une app en plein écran par-dessus. **Observé, non garanti** : trois provocations de 3 min et 45 min déverrouillées, c'est une absence d'observation, pas une preuve d'impossibilité.
>
> Une app qui a besoin de détecter la condition s'abonne elle-même à `protectedDataWillBecomeUnavailableNotification` / `protectedDataDidBecomeAvailableNotification`. **Non vérifié sur device**, et silencieux sur un device sans code de déverrouillage.

**Vocabulaire, à tenir dans toute la doc** (ticket `15`) :

- **« processus suspendu »** — la cause, côté système.
- **« fenêtre figée »** — l'effet, côté utilisateur.
- **Ne jamais dire « suspended »** pour ce phénomène : `isPictureInPictureSuspended` est un terme d'AVKit qui ne désigne pas ça et qui est resté à 0 sur deux campagnes entières.

**Pourquoi la lib n'expose rien** : le gel ne survient que device verrouillé, quand personne ne regarde, et la reprise est exacte. Une app qui veut resynchroniser une horloge au réveil le fait déjà avec `AppState`. Le mécanisme est public et tient en trois lignes d'`addObserver` que l'app écrit sans nous. Même arbitrage que le refus du mode headless.

### 4.5 Limites dures et connues

- **Le contenu n'est jamais interactif** dans la fenêtre (cité d'Apple, ticket `01`).
- **Un seul PiP sur tout le système.**
- **Device physique obligatoire** — `isPictureInPictureSupported()` est faux en simulateur.
- **La fenêtre ne s'ouvre pas au premier plan** (§2.5).

### 4.6 Exclusions de contenu — indicatives, pas faisant foi

La lib ne porte pas la charge de la preuve sur les composants tiers. Documentées à titre indicatif :

- **`Modal` de React Native** se présente hors de l'arbre de vues.
- **Géométrie héritée de la position d'origine** ([#1673](https://github.com/react-native-webrtc/react-native-webrtc/issues/1673)).
- **Insets** sans objet une fois la vue sortie de l'arbre UIKit de l'app.
- **Métal / Skia** : un développeur affirme que `CAMetalLayer` ne rend pas en arrière-plan, contrairement à `AVSampleBufferDisplayLayer`. Constat empirique crédible, mais **la source Apple qu'il invoque ne dit pas cela**. Hypothèse à tester, pas un fait.

### 4.7 `requestAnimationFrame` — la pathologie à documenter et probablement neutraliser

> **`rAF` n'est pas cadencé sur le vsync quand l'app est en arrière-plan : il reboucle aussi vite que le thread JS le permet — ~119 000 tours/s mesurés.**

C'est ce qui a produit les 87,4 % de CPU du bras M60 (ticket `11`), qui **ne sont pas le prix du 60 fps** : le même rendu natif à 60 fps sans boucle rAF coûte 2,5 %. La différence est entièrement une pathologie de la boucle d'animation JS.

**Ce chiffre ne doit pas entrer dans la doc comme coût du PiP.** Mais la lib doit avertir : une animation JS pilotée par `rAF` dans le contenu projeté brûle la batterie en arrière-plan.

**Arbitrage rendu (ticket `11` du chantier lib) : la lib avertit, elle ne neutralise pas.** En `__DEV__` uniquement, et seulement pendant que la fenêtre est ouverte *et* l'app en arrière-plan, elle compte les programmations de `rAF` et avertit une fois au-delà de toute cadence d'écran plausible, en nommant Reanimated comme sortie.

Le motif, et non le seul verdict :

- **La lib ouvre la trappe** — sans une fenêtre PiP, le thread JS serait gelé et la pathologie inatteignable. Elle doit donc un signal au développeur qui tombe dedans.
- **Recadencer était défendable** : `rAF` promet « un rappel par image affichée », et l'arrière-plan rompt cette promesse. Mais il aurait fallu patcher un global de l'app hôte, pour tout son code et pas seulement pour le contenu projeté — une intervention que la lib ne possède pas.
- **Faiblesse assumée** : l'avertissement se lit dans la LogBox au retour au premier plan, pas au moment où la boucle brûle. C'est le prix de ne pas intervenir.

### 4.8 Versions cibles

| | |
|---|---|
| **Plancher supporté** | **Expo SDK 57 / RN 0.86 / iOS 16.4** |
| **Plage prouvée** | iOS 26.5.2, iPhone 17 Pro Max, **un seul device** |

Deux planchers distincts, à énoncer distinctement.

- **iOS 16.4** est imposé par Expo SDK 57, pas par nous : `AVPictureInPictureVideoCallViewController` est iOS 15+. **La lib n'ajoute aucune contrainte iOS propre.**
- **La New Architecture n'apparaît pas comme prérequis** : React Native l'impose lui-même (`fabric_enabled = true` en dur, « is not supported anymore since React Native 0.82 » dans `react_native_pods.rb:481`).
- **Aucun chemin Paper à écrire.** Descendre à SDK 52+ était l'alternative sérieuse — audience nettement plus large — mais `RCTViewComponentView` a bougé entre 0.76 et 0.86 et toute vérification exige un device physique par combinaison.

### 4.9 Relevés de performance — observations datées, jamais des engagements

**Statut, arrêté au contrat `06`** : ces chiffres entrent dans la doc avec matériel, OS et date, et **pas comme un contrat**. La lib ne promet ni fréquence de rafraîchissement, ni budget batterie, ni durée maximale — ils dépendent surtout du contenu de l'utilisateur et de son device.

iPhone 17 Pro Max / iOS 26.5.2, build **Release**, aucun mode d'arrière-plan, aucune session audio (ticket `11`) :

| bras | régime | arrière-plan | CPU | ticks perdus |
|---|---|---|---|---|
| référence | premier plan, fenêtre fermée | — | 3,9 % | — |
| M1 | contenu à 1 Hz | 278 s | 4,1 % | 0 / 280 |
| M60N | natif 60 fps, JS au repos | 152 s | **2,5 %** | 0 / 155 |
| FT | 1 Hz + appel FaceTime + apps lourdes | 301 s | 2,0 % | 0 / 306 |
| **heure** | 1 Hz, usage normal du téléphone | **3 645 s** | 1,8 % | **0 / 3 398** |

- **Une fenêtre ouverte en arrière-plan coûte ~2 % de CPU**, quel que soit le régime du contenu — **moins que la même app au repos au premier plan** (3,9 %), la composition partant au compositeur système.
- **iOS accorde le plein 60 Hz à la fenêtre, sans throttling**, pour une couche UIKit arbitraire. Médiane 60,0 images/s sur plusieurs milliers d'échantillons de chaque bras.
- **Tenue : 1 h 00 min 45 s**, 3 398 ticks sans un numéro sauté, état thermique `nominal` du début à la fin, **indifférente à la pression mémoire** (Photos, Safari, Plans 3D et appareil photo ouverts pendant la course).
- **Aucune régression FaceTime.** Appel entrant pendant que la fenêtre tournait : elle reste active pendant la sonnerie, se range sur le côté à la prise d'appel, revient d'elle-même au raccroché. Le [fil 792440](https://developer.apple.com/forums/thread/792440) ne se reproduit pas.
- **Aucune limite mémoire à annoncer.** Les 32 MB/h relevés au ticket `11` étaient ceux de la sonde : le témoin fenêtre fermée au premier plan donne 0,92 MB/min contre 0,85 fenêtre ouverte (ticket `13`). **La pente n'est pas une propriété du PiP.**

**Le seul chiffre spectaculaire est un artefact** et ne doit pas être publié : voir §4.7.

**Garantie de vivacité, qualifiée** : « un PiP actif maintient le processus et le thread JS vivants » devient **« tant que la fenêtre est effectivement rendue »**. La spec annonce que le contenu peut geler et reprendre, jamais qu'il est continu (§4.4).

---

## 5. App Review

### 5.1 Le risque est acceptable

**Le PiP n'est nommé nulle part dans les App Store Review Guidelines.** Il n'existe aucune règle interdisant le PiP non-vidéo (ticket `04`).

L'alerte qui menaçait la destination — une source tierce classant « floating widgets, tickers, note overlays, game HUDs » parmi les motifs de rejet — **ne tient pas comme règle** : c'est une agence visio décrivant ce qu'elle observe « on video apps », sans citer Apple, et dont l'une des deux références de guideline (« 4.0 ») ne correspond à aucun texte publié.

**Falsifiée par deux apps en vente**, remises à jour à deux jours d'intervalle en octobre 2025 :

- [Pop Out Timer Stopwatch Clock](https://apps.apple.com/us/app/pop-out-timer-stopwatch-clock/id1352722326) — littéralement un widget flottant, en ligne depuis 2018, à abonnement.
- [Picture in Picture Notes](https://apps.apple.com/us/app/picture-in-picture-notes-pip/id1618652473) — littéralement un « note overlay ».

Deux des quatre catégories déclarées rejetées sont donc à la vente.

### 5.2 Le vrai motif de rejet documenté ne s'applique pas à cette route

Le motif reproduit à l'identique dans plusieurs cas de rejet est **déclarer `audio` sans produire de son** (guideline **2.5.4**, avec **2.5.1** en arrière-plan) :

> « declares support for audio in the UIBackgroundModes key […] but still did not include features that require persistent audio »

**Ce risque — le plus lourd de toute la carte — s'effondre entièrement ici** : la lib ne déclare aucun background mode, n'active aucune session, ne prend pas Now Playing, ne coupe pas la musique de l'utilisateur. **Rien n'est déclaré, donc rien à défendre** (tickets `05` et `10`).

À noter pour l'histoire : `UIPiPView`, l'implémentation de référence de l'écosystème, active une session `.playback` sans jamais jouer de son — soit exactement le motif de rejet. La route retenue n'en a pas besoin.

### 5.3 Ce que la lib documente

Une **note de risque honnête**, pas un modèle de texte App Store — il n'y a plus aucune déclaration à justifier au titre de 2.5.1 :

> Aucune règle publiée n'interdit le PiP non-vidéo, et la lib ne déclare aucune capacité système. Le risque résiduel est **discrétionnaire** : sans texte opposable, un rejet « 4.0 Design » reste à l'appréciation du testeur. Deux apps faisant exactement cela sont en vente.

**Ce que la doc ne doit pas faciliter** : le PiP comme simple moyen de survie en arrière-plan — usage détourné visé par 2.5.1. C'est déjà refermé par l'API (pas de mode headless, pas de fenêtre invisible) autant que par la doc.

---

## 6. Hors périmètre v1

- **Android.** Repoussé explicitement, reviendra comme chantier distinct.
- **iPad multi-fenêtres et visionOS.**
- **Le mode « projection immédiate » / one-shot** — AVKit ne l'exprime pas (§2.5).
- **`willStart` / `willStop`**, `onSuspend` / `onResume`, tout mode headless (§3.7).
- **Les flux visio / WebRTC comme cas d'usage prioritaire** — déjà couverts par les SDK WebRTC.
- **La rastérisation (route B)** — sans objet, les vues UIKit s'affichent.
- **Toute matrice de versions au-delà de SDK 57 / iOS 16.4** (§4.8).

---

## 7. Notes d'implémentation

### 7.1 Pièges d'intégration Expo, payés sur le prototype

- **`expo run:ios` ne relance pas `pod install` quand on ajoute un module local.** Aucune dépendance du `package.json` ne bouge, donc l'autolinking ne voit jamais `modules/<nom>` : le build réussit et l'app lève `Cannot find native module` à l'exécution. Lancer `pod install` à la main après `create-expo-module --local`. Piège coûteux parce qu'il ne produit **aucune erreur de compilation**.
- **`AVPictureInPictureControllerContentSource` s'importe en Swift sous `AVPictureInPictureController.ContentSource`.** La transposition littérale depuis l'Obj-C de `PIPController.m` ne compile pas.
- **Xcode 16 place le code applicatif dans `<app>.debug.dylib`**, pas dans l'exécutable principal (89 Ko). Chercher un symbole avec `nm` sur le binaire principal donne un faux négatif.

### 7.2 Stratégie de test

**Ce qui est couvert, c'est le registre des garanties de mécanisme** (§4.1) — la lib ne répond plus du contenu.

- **Device physique obligatoire.** Le PiP ne fonctionne pas du tout sur simulateur. Ce qui reste couvrable en CI est à spécifier.
- **La suite de mécanisme tourne en Debug**, parce que **l'assertion Fabric est l'oracle** : en Debug une violation plante avec un message qui nomme les deux vues, en Release elle se vide en silence.
- **Trace fichier sur le device**, tirée par `devicectl copy from` — elle survit à la perte du réseau et à une app bloquée. Marqueurs JS et natifs dans le même fichier, dépouillement hors ligne.

### 7.3 Règles de harnais, payées cher, à ne pas repayer

Quatre règles de méthode que cette carte a établies au prix de conclusions retirées :

1. **Un instrument ne doit pas contaminer sa propre mesure.** Un échantillonneur posé sur le run loop principal a été affamé par la saturation qu'il devait mesurer et s'est tu en laissant une trace d'apparence normale — un faux négatif parfait. Un beacon HTTP a été soupçonné à tort de la pente mémoire qu'il mesurait.
2. **Le geste de l'opérateur ne doit pas pouvoir changer la variable mesurée.** L'ancre vivait dans un `ScrollView` et atteindre les boutons la sortait du viewport, c'est-à-dire la variable : deux courses ont mesuré « hors écran » en croyant mesurer « à l'écran ».
3. **Aucune séquence à étapes ne peut être pilotée par un `setTimeout` JS** — il gèle avec le processus, exactement dans le cas que ces courses instruisent. Piloter par des appuis.
4. **Borner toute mesure au domaine de validité de son canal.** Quitter le Wi-Fi arrête une trace HTTP net et **imite parfaitement un blocage** — les deux flux cessent à la même seconde. Une mesure vidéo a de même été censurée par la fin du média, pas par une suspension.

Dette connue du harnais du prototype : **il fuit ~0,9 MB/min au repos, au premier plan, fenêtre fermée**, cause non identifiée. Sans effet sur la spec, mais toute mesure mémoire future exige de le réparer d'abord.

---

## 8. Provenance

Carte Wayfinder : [`.scratch/pip-ios/map.md`](.scratch/pip-ios/map.md). Seize tickets fermés, quatre campagnes device, un prototype jetable ([`experiments/video-pip-probe/`](experiments/video-pip-probe)).

Cinq conclusions ont été **retirées** en chemin, et la spec ne porte que ce qui a survécu :

| Conclusion retirée | Par |
|---|---|
| « 5 s puis suspension du thread JS, aucune échappatoire RN » (`02`) | `05` — un PiP actif maintient processus et thread JS |
| « Le contenu vivant exige une session audio réellement active » (`04`) | `05` — AVKit ne s'approprie pas la session sur cette route |
| « Le bras A falsifie l'amendement `04` » (`09`) | Deux observations device — AVKit avait activé la session |
| « Premier plan et PiP sont mutuellement exclusifs » (`12`) | `14` — c'était le tap sur la fenêtre |
| « 32 MB/h de dérive mémoire » (`11`) | `13` — c'était la pente de la sonde |

Deux réserves générales sur toute la base de preuve : **un seul device, un seul OS**, et la plupart des campagnes en une seule session. Les chiffres sont des observations datées (§4.9).
