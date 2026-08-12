# Écrire la lib `expo-picture-in-picture`

Type: spec
Label: ready-for-agent
Status: open
Source: [`SPEC.md`](../../SPEC.md) — fait autorité sur ce ticket

## Problem Statement

Un développeur d'app Expo / React Native veut garder un morceau vivant de son UI sous les yeux de son utilisateur pendant que celui-ci utilise une autre app. Aujourd'hui il n'a que de mauvaises réponses :

- **Live Activities** ne flotte pas au-dessus de l'app en cours d'utilisation — en plein écran ailleurs, il n'en reste que la pilule de la Dynamic Island. Et elle plafonne à 4 Ko de donnée structurée, à 8 h, et exige un push serveur.
- Les libs PiP existantes de l'écosystème RN sont **des libs de flux vidéo**. Celle qui domine en téléchargements ne projette pas d'UI arbitraire : son mécanisme verse les enfants React dans la fenêtre, ce qui **bloque l'app** au premier démontage en Debug et **se vide en silence** en Release. Son mainteneur le dit lui-même — « we don't support arbitrary compositions there ».
- Écrire le module natif soi-même suppose de traverser AVKit, Fabric et le reparentage de vues React, où la quasi-totalité des chemins évidents sont faux.

Résultat : personne ne le fait, alors que la capacité existe dans iOS depuis la version 15.

## Solution

Un package OSS, **`expo-picture-in-picture`**, qui projette un sous-arbre React Native — **vivant, pas figé** — dans la fenêtre Picture-in-Picture d'iOS. Le contenu continue de se mettre à jour pendant que l'utilisateur est ailleurs, et la fenêtre flotte au-dessus de l'app en cours d'utilisation, y compris au-dessus de l'app hôte elle-même.

Le développeur enveloppe son contenu dans un composant hôte, monté au-dessus de sa navigation, et arme la projection. Il réutilise les composants React qu'il a déjà : pas de pixels à rastériser, pas de plafond de taille, pas de push serveur, pas de seconde racine React à gérer.

La lib **garantit un mécanisme, n'exige rien de l'app hôte, et ne promet rien sur le contenu**. Aucune clé `Info.plist`, aucun entitlement, aucun background mode, aucune session audio, aucun son — un PiP actif maintient à lui seul le processus et le thread JS vivants.

## User Stories

### Projeter et garder vivant

1. En tant que développeur d'app, je veux envelopper un sous-arbre React dans un composant hôte, afin de désigner ce qui partira dans la fenêtre PiP sans réécrire mes composants.
2. En tant que développeur d'app, je veux que le sous-arbre projeté **continue de rendre** dans la fenêtre, afin que mon utilisateur voie une donnée à jour et non une capture figée.
3. En tant que développeur d'app, je veux pouvoir **changer la structure** du sous-arbre pendant qu'il est projeté (monter et démonter des enfants), afin de ne pas avoir à figer mon UI pendant la projection.
4. En tant que développeur d'app, je veux pouvoir **échanger entièrement le contenu projeté** — un mini-lecteur contre une carte d'itinéraire — afin qu'un seul hôte serve tous mes cas d'usage.
5. En tant que développeur d'app, je veux que le contenu projeté partage l'état et le contexte de mon app, afin de ne pas dupliquer mes stores dans un arbre séparé.
6. En tant qu'utilisateur final, je veux que la fenêtre flotte au-dessus de l'app que j'utilise, afin de garder l'information sous les yeux sans quitter ce que je fais.
7. En tant qu'utilisateur final, je veux que la fenêtre survive à mon retour dans l'app hôte, afin de ne pas la perdre en passant vérifier quelque chose.

### Armer, désarmer, revenir

8. En tant que développeur d'app, je veux armer la projection dès le montage de l'hôte de façon déclarative, afin que le cas courant tienne en une prop.
9. En tant que développeur d'app, je veux armer la projection impérativement plus tard, afin de la brancher sur un bouton « épingler ».
10. En tant que développeur d'app, je veux que l'armement déclaratif et l'armement impératif désignent exactement le même mécanisme, afin de ne pas avoir à raisonner sur deux comportements.
11. En tant que développeur d'app, je veux **désarmer** la projection, afin qu'un utilisateur qui a dépinglé ne revoie pas la fenêtre au prochain passage en arrière-plan.
12. En tant que développeur d'app, je veux que la doc me dise sans ambiguïté qu'armer **n'ouvre pas** la fenêtre au premier plan, afin de ne pas croire à un bug quand rien ne se passe au clic.
13. En tant qu'utilisateur final, je veux taper la fenêtre pour revenir à l'app, afin de reprendre là où j'en étais.
14. En tant que développeur d'app, je veux être notifié que l'utilisateur a demandé à revenir, afin de naviguer vers l'écran pertinent et de ranger mon UI.
15. En tant que développeur d'app, je veux que la lib réponde au système à ma place, afin de ne jamais avoir à gérer un handshake AVKit.
16. En tant que développeur d'app, je veux être notifié de l'ouverture et de la fermeture de la fenêtre, afin d'adapter mon UI en place.

### Ne pas casser l'app

17. En tant que développeur d'app, je veux que **démonter l'hôte pendant que la fenêtre est ouverte ne casse pas mon app**, afin qu'un changement de route ou un logout ne devienne pas un crash.
18. En tant que développeur d'app, je veux que la vue revienne à sa place exacte à la fermeture de la fenêtre, afin que mon écran ne garde pas un trou.
19. En tant que développeur d'app, je veux que la vue revienne à sa place **quelle que soit la cause de la fermeture** — tap utilisateur, désarmement, système — afin de n'avoir aucun chemin où mon arbre React reste troué.
20. En tant que développeur d'app, je veux que **naviguer ailleurs pendant la projection ne ferme pas la fenêtre**, afin que mon utilisateur ne la perde pas en changeant d'écran.
21. En tant que développeur d'app, je veux que monter l'hôte au-dessus de ma navigation suffise à ce que naviguer ne le démonte jamais, afin que la règle soit structurelle et non un conseil de doc.

### Forme et place de la fenêtre

22. En tant que développeur d'app, je veux que la fenêtre adopte par défaut la forme de l'élément tel qu'il apparaît dans mon app, afin que ce que je vois en place soit ce qui part dans la fenêtre.
23. En tant que développeur d'app, je veux pouvoir imposer un ratio, afin d'obtenir une barre plate ou une vignette haute quand mon contenu l'exige.
24. En tant que développeur d'app, je veux afficher un contenu de remplacement à l'emplacement libéré pendant la projection, afin que mon écran n'ait pas l'air cassé.
25. En tant que développeur d'app, je veux que ce remplacement soit purement JS, afin de ne prendre aucun risque sur le mécanisme natif prouvé.

### Lire l'état, comprendre les échecs

26. En tant que développeur d'app, je veux lire l'état de la projection n'importe où dans mon arbre, afin de désactiver un bouton « épingler » qui ne mènerait à rien.
27. En tant que développeur d'app, je veux savoir si le device supporte le PiP, afin de cacher entièrement la fonctionnalité en simulateur et sur device non supporté.
28. En tant que développeur d'app, je veux savoir si la projection est actuellement possible, afin de refléter qu'un autre PiP occupe déjà le système.
29. En tant que développeur d'app, je veux que cet état se mette à jour par événement et non par sondage, afin de ne pas payer une boucle pour l'observer.
30. En tant que développeur d'app, je veux que la doc m'avertisse que « possible » ne suit l'ancre **qu'à l'état inactif**, afin de ne pas en tirer de conclusion fausse fenêtre ouverte.
31. En tant que développeur d'app, je veux qu'une **erreur de ma part** échoue bruyamment et immédiatement, en dev comme en prod, avec un message qui nomme la cause **et** le correctif, afin de la réparer en une lecture.
32. En tant que développeur d'app, je veux qu'une **condition d'environnement** ne lève jamais d'exception mais se lise dans l'état, afin de décider moi-même quoi montrer à mon utilisateur.
33. En tant que développeur d'app, je veux que monter un second hôte soit une erreur bruyante, afin de ne pas découvrir en production que deux candidats se disputent la fenêtre.
34. En tant que développeur d'app, je veux savoir que l'ancre hors viewport, de taille nulle ou masquée **n'ouvre rien et ne signale rien**, afin de chercher au bon endroit quand la fenêtre ne s'ouvre pas.

### Installer, publier, faire confiance

35. En tant que développeur d'app, je veux installer le package sans avoir à déclarer la moindre capacité système, afin de ne rien avoir à justifier devant App Review.
36. En tant que développeur d'app, je veux un config plugin, même vide, afin de suivre la convention des modules Expo et d'avoir un point d'ancrage si un besoin natif apparaît.
37. En tant que développeur d'app, je veux que la doc m'annonce en tête que le concurrent est Live Activities et quand il gagne, afin de ne pas adopter la lib pour un cas où elle est le mauvais outil.
38. En tant que développeur d'app, je veux une note de risque App Review honnête, afin d'arbitrer en connaissance de cause plutôt que sur une rumeur.
39. En tant que développeur d'app, je veux que les relevés de performance soient datés et qualifiés d'observations, afin de ne pas les prendre pour des engagements.
40. En tant que développeur d'app, je veux être averti qu'une boucle d'animation JS dans le contenu projeté brûle la batterie en arrière-plan, afin de choisir un chemin d'animation qui ne passe pas par le thread JS.
41. En tant que développeur d'app, je veux que la doc énonce en prose que la fenêtre **fige** quand le device est verrouillé et **reprend exactement** au déverrouillage, afin de ne pas construire sur une continuité qui n'existe pas.
42. En tant que développeur d'app, je veux connaître les limites dures — jamais interactif, un seul PiP sur tout le système, device physique obligatoire — afin de ne pas concevoir contre elles.
43. En tant que développeur d'app, je veux connaître les exclusions de contenu connues, afin de savoir ce que je ne dois pas espérer projeter.
44. En tant que mainteneur de la lib, je veux que la contrainte « ne jamais appeler `startPictureInPicture()` » soit écrite dans le code comme décision motivée, afin qu'un futur contributeur ne la défasse pas en croyant simplifier.
45. En tant que mainteneur de la lib, je veux une suite qui exerce le registre des garanties de mécanisme sur device, afin qu'une régression du reparentage soit détectée et non découverte par un utilisateur.

## Implementation Decisions

### Package et périmètre

- Nom : **`expo-picture-in-picture`** (vérifié libre sur npm ; `expo-pip` est pris, malgré le nom du répertoire de travail). Réserve assumée : le préfixe `expo-` fait « officiel Expo » sans l'être.
- Module natif Expo, plateforme **Apple uniquement**. Android hors périmètre.
- **Plancher supporté : Expo SDK 57 / RN 0.86 / iOS 16.4.** L'iOS 16.4 est imposé par le SDK, pas par la lib — `AVPictureInPictureVideoCallViewController` est iOS 15+, la lib n'ajoute aucune contrainte iOS propre. **Aucun chemin Paper à écrire** : RN impose la New Architecture depuis 0.82.

### Modules à construire

1. **Le module natif Swift** — contrôleur PiP, source de contenu, view controller de la fenêtre, reparentage, layout, publication d'état par KVO.
2. **La vue native hôte** — une `ExpoView`, qui *est* la vue-composant Fabric ; c'est elle qu'on déplace.
3. **La couche React** — le composant hôte, le hook d'état, les fonctions d'armement/désarmement singleton, le placeholder (purement JS).
4. **Le config plugin** — publié, vide de contenu natif : point d'ancrage et convention Expo. Il ne coûte rien, un module natif interdisant déjà Expo Go.
5. **L'app d'exemple** — consommatrice de l'API publique, support du seam de test device.
6. **Le harnais de trace** — repris du prototype : écriture fichier sur device, tirage, dépouillement hors ligne.

### Route native

- **`AVPictureInPictureVideoCallViewController`**, alimenté par une source de contenu associant la vue d'ancrage et ce view controller. Prouvée sur device sur notre propre code : une vue UIKit ordinaire s'y affiche **et s'y anime en arrière-plan**, un sous-arbre React Native aussi.
- **La rastérisation (route B) n'a pas à être écrite** : elle n'avait de sens que si les vues UIKit ne s'affichaient pas, et sa variante « UI arbitraire » exigeait une API privée.
- Ce view controller est un `UIViewController` nu : **`preferredContentSize` est le seul levier de taille**.

### Le mécanisme d'intégration — « bras H »

C'est la décision la plus lourde, et elle se joue sur une ligne :

> **On déplace la vue-composant `ExpoView` elle-même dans le view controller PiP. On ne déplace jamais ses enfants.**

L'assertion de Fabric compare le superview de l'enfant **à son parent React**, pas à un emplacement absolu. Comme la vue Expo *est* la vue-composant Fabric et que les enfants RN s'y montent directement, emmener la vue-hôte laisse aux enfants le superview que React leur croit, **où que la vue atterrisse** — l'assertion est vraie par construction.

Le mécanisme concurrent (verser les enfants) est disqualifié deux fois, et c'est ce qui rend la décision non négociable :

| build | comportement au premier démontage d'un enfant reparenté |
|---|---|
| **Debug** | **bloque l'app**, 3 fois sur 3 — thread principal figé, pas de RedBox, survit à `SIGKILL` |
| **Release** | **se vide en silence** — mutations suivantes envoyées dans la vue restée dans l'app, premier démontage définitif |

Conséquence heureuse : **l'arbre React reste unique**, donc aucune seconde racine React à écrire, et le contenu projeté garde le contexte et l'état de l'app hôte.

### Déclencheur — armer l'auto-inline, et rien d'autre

> **Contrainte d'implémentation, décision motivée : ne jamais appeler `startPictureInPicture()`. À écrire comme telle dans le code**, sinon un futur contributeur la défera en croyant simplifier.

La lib pose `canStartPictureInPictureAutomaticallyFromInline = true` et rien d'autre. Motifs : l'ancre de la lib n'est **jamais** la vue racine (l'hôte est structurellement le slot), l'appel explicite n'est prouvé que sur la racine, et il n'offre **aucune capacité de plus** — ni ouverture au premier plan, ni commande à un coup.

### Nature de l'armement

- **Armer est un abonnement permanent, pas une commande.** Un seul armement rouvre la fenêtre à *chaque* passage en arrière-plan, indéfiniment, et survit à une fermeture demandée par l'utilisateur.
- **Aucun déclencheur n'ouvre la fenêtre au premier plan.** Elle s'ouvre *pendant la transition* vers l'arrière-plan.
- **AVKit n'exprime pas « projeter une seule fois »** : un one-shot ne pourrait être qu'une émulation de la lib. La v1 ne l'offre pas.

### Désarmement — pas un passe-plat

`stopPictureInPicture()` **ne désarme pas** : il ferme la fenêtre via le délégué de restitution, et elle se rouvre à la sortie suivante. Le désarmement de la lib doit donc : reposer le drapeau d'auto-inline à faux, **détruire le contrôleur** (seul désarmement réel établi), et rendre la vue projetée à son parent React.

Puisque ce chemin déclenche la restitution de la lib elle-même, **le chemin de restitution doit être idempotent**, qu'il vienne d'un tap utilisateur ou d'un désarmement programmatique.

### Restitution sur fermeture — obligatoire

Le délégué de fin de PiP **doit rendre la vue à son parent React, à l'index d'origine**. La fermeture est déclenchable par l'utilisateur à tout instant sans que la lib ait la main : ne restituer que dans son propre `stop()` laisse la vue **orpheline dans un contrôleur fermé**, l'arbre React troué pendant tout ce temps (mesuré à 2 min 24 s sur le prototype).

### Garde de démontage — la garantie 4

Quand React démonte l'hôte pendant que la fenêtre est projetée, **la lib remet la vue en place avant de laisser le démontage se poursuivre**. L'implémentation prouvée, issue du prototype — elle encode l'ordonnancement plus précisément que la prose :

```tsx
useLayoutEffect(() => () => { void NativeModule.prepareUnmount() }, [])
```

L'`async` suffit parce que le cleanup court dans `commitMutationEffects`, **avant** que Fabric n'empile sa transaction de démontage sur la main queue ; un bloc posté depuis ce cleanup arrive encore avant le démontage natif. Marge relevée : **5 à 7 ms**. Preuve : 7 démontages sous fenêtre active avec la garde → 7 survies ; 2 sans garde → 2 crashes, **en Debug**.

### Layout

Yoga continue de poser le frame de la vue projetée depuis l'arbre d'origine. Deux recadrages, des deux côtés : la vue projetée se recale sur les bounds de son hôte de projection tant qu'elle est projetée, et la vue-hôte côté PiP recale ses sous-vues à chaque passe — nécessaire parce qu'elle reçoit la vue projetée **avant** la moindre passe de layout, quand ses bounds sont encore nulles.

**Limite héritée et non résolue** : les enfants gardent les dimensions calculées pour la géométrie d'origine, pas pour celle de la fenêtre. Testé seulement sur un hôte de taille fixe.

### Ratio de la fenêtre

`preferredContentSize` posé au ratio du slot mesuré : **iOS respecte le ratio à ~0,5 % et ne clampe pas** — une barre très plate comme une vignette très haute sont accordées, iOS choisissant librement l'échelle.

> **Contrainte d'implémentation : ne jamais armer le contrôleur dans le tick du montage.** Le slot est mesuré à 0×0 trois fois sur trois au premier layout. Dériver **après le premier layout**, avec repli sur un ratio par défaut si le slot est encore nul.

### Session audio — ne toucher à rien

**La lib ne pose aucune session, n'en délègue aucune, n'en lit aucune.** AVKit ne s'approprie pas la session sur cette route — contrairement à `AVPlayerViewController`, où il coupe la musique de l'utilisateur et prend Now Playing sans qu'un son soit émis. **Le comportement d'AVKit dépend du type de contrôleur PiP**, et la route retenue est du bon côté de cet écart.

### Surface publique

Un **hôte unique par app**, monté au-dessus de la navigation, dont l'app change le contenu. En monter deux est une erreur de développeur, bruyante. Le composant enveloppant n'est pas un choix de goût : le mécanisme H déplace la vue-composant elle-même et c'est son `layoutSubviews` qui tient le cadrage, donc projeter la ref d'une `<View>` quelconque exigerait une classe de vue qui n'est pas la nôtre.

L'hôte unique **dissout** la règle de conflit entre candidats au lieu de la trancher, et transforme en contrainte d'API ce qui n'était qu'un conseil : l'hôte vit au-dessus de la navigation, donc naviguer ne le démonte pas, donc **naviguer ne ferme pas la fenêtre**. Le coût se déplace sans disparaître : **le contenu projetable doit être hissé au-dessus de la navigation, avec son état.**

La surface, typecheckée sous `tsc --strict` par le prototype :

```ts
type PipState = {
  isSupported: boolean;
  isPossible: boolean;
  isActive: boolean;
  unavailabilityReason?: 'unsupported-device' | 'not-currently-possible';
};

type PictureInPictureProps = {
  children: React.ReactNode;
  autoEnter?: boolean;          // défaut : false
  placeholder?: React.ReactNode;
  aspectRatio?: number;         // défaut : dérivé du slot mesuré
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

**`autoEnter`, `start()` et `stop()` désignent le même armement** : il n'y a qu'un seul mécanisme natif dessous. L'opt-in « auto par élément + manuel » envisagé pendant la cartographie **ne recouvre pas deux comportements natifs distincts** — c'est une distinction que la lib inventerait.

### Contrainte d'ancre

> **L'hôte doit rester monté, occuper un rectangle non nul dans les bounds de sa fenêtre, et ne pas être masqué.**

**La contrainte est géométrique, pas visuelle** — six états exercés sur device :

| état de l'hôte | fenêtre |
|---|---|
| à l'écran | **s'ouvre** |
| opacité nulle | **s'ouvre** |
| recouvert par un écran opaque plein cadre | **s'ouvre** |
| hors viewport | rien |
| taille nulle | rien |
| masqué | rien |

Opacité nulle et recouvrement par un écran de navigation sont **explicitement permis** : c'est ce qui sauve la forme de l'API.

La condition est **relue à chaque ouverture, jamais à l'armement** : un armement refusé se rattrape dès que l'ancre revient, un armement accepté ne garantit rien, et **le contrôleur n'est jamais invalidé** — donc aucun contrôleur à reconstruire. Une fenêtre déjà ouverte **survit à la disparition de son ancre** (51 s mesurées, contenu vivant).

**Mode d'échec à documenter** : quand l'ancre disqualifie, iOS n'ouvre rien **et ne signale rien** — `onStartFailed` ne se déclenche pas sur ce chemin, c'est l'état de possibilité qui porte l'information.

### Restitution demandée par l'utilisateur

**Il n'y a aucun bouton « revenir à l'app » dans la fenêtre : la fenêtre entière est ce bouton.** Taper dessus appelle le délégué de restitution puis ferme la fenêtre. Ce que la doc doit dire : *l'utilisateur a tapé la fenêtre pour revenir à l'app ; range ton UI.*

**La lib répond toujours « restauré » à iOS** après le callback de l'app (async admis) : répondre au système n'est jamais à la charge de l'app. Le booléen est **sans effet observable sur cette route**, on le transmet pour la forme.

### Régimes d'échec — deux familles séparées par nature

**Erreurs de développeur → échec bruyant et immédiat**, en dev comme en prod, avec un message nommant la cause *et* le correctif : Expo Go, New Architecture désactivée, hôte absent au moment d'un armement impératif, second hôte monté, vue projetée sans superview, config plugin absent.

Une New Arch désactivée ne se répare pas toute seule : la présenter comme une indisponibilité ordinaire enverrait le développeur chercher un bug d'environnement là où il a oublié une ligne.

**Conditions d'environnement → jamais d'exception**, un état lisible et l'app décide : simulateur, autre PiP actif sur le système, ancre disqualifiée, indisponibilité pour toute autre raison. L'état est observable en **KVO**, donc événementiel, **sans sondage à payer**.

**Une condition réelle et non lisible, à documenter comme telle** : le réglage iOS « démarrage automatique du PiP » n'a **aucun read public** — il ne se manifeste que par un démarrage qui n'arrive pas, indistinguable d'autre chose.

### Ce que la lib exige de l'app hôte — rien

Aucune clé `Info.plist`, aucun entitlement, aucun background mode, aucune session audio, aucun son. C'est le renversement le plus important de toute la cartographie : la planification tenait pour acquis que la lib exigerait un background mode déclaré **et sa justification devant App Review**. **Un PiP actif maintient à lui seul le processus et le thread JS vivants.**

Corollaire App Review : le motif de rejet réellement documenté — déclarer `audio` sans produire de son, guideline 2.5.4 — **ne s'applique pas**. Rien n'est déclaré, donc rien à défendre. Le PiP n'est nommé nulle part dans les guidelines ; le risque résiduel est **discrétionnaire** et se documente comme tel, pas comme un modèle de texte à soumettre.

## Testing Decisions

**Ce qui fait un bon test ici : il n'exerce que du comportement externe.** La cible du registre est **les cinq garanties de mécanisme**, jamais un détail d'implémentation — la lib ne répond pas du contenu, seulement du mécanisme. Un test qui vérifierait *comment* la vue est reparentée plutôt que *qu'elle rend toujours* serait à réécrire au premier refactor.

**Trois seams**, arrêtés avec le développeur.

### Seam A — l'app d'exemple sur device physique (le plus haut, primaire)

L'app d'exemple exerce les garanties **par l'API publique seule**. C'est le seul seam capable de prouver quoi que ce soit du mécanisme.

| | Garantie | Preuve de référence (prototype) |
|---|---|---|
| 1 | Le sous-arbre est reparenté dans la fenêtre et continue d'y rendre | 954 ticks JS consécutifs |
| 2 | Le re-render structurel du sous-arbre projeté est légal | 11 démontages d'enfants sans incident |
| 3 | La vue revient à sa place à la sortie du PiP | réinsertion à l'index d'origine |
| 4 | Le démontage de l'hôte ne casse pas l'app | 7 avec garde → 7 survies ; 2 sans → 2 crashes |
| 5 | Une fenêtre ouverte survit à la disparition de son ancre | 51 s, aucune fermeture |

- **Device physique obligatoire** — le PiP ne fonctionne pas du tout en simulateur.
- **La suite tourne en Debug**, parce que **l'assertion Fabric est l'oracle** : en Debug une violation plante avec un message qui nomme les deux vues, en Release elle se vide en silence.
- **Canal : trace fichier écrite sur le device**, tirée par `devicectl copy from`, marqueurs JS et natifs dans le même fichier, dépouillement hors ligne. Elle survit à la perte du réseau et à une app bloquée.
- **Prior art : le harnais complet du prototype** (écriture, tirage, dépouillement) — à reprendre, pas à réinventer.

**Quatre règles de harnais, payées au prix de conclusions retirées, à ne pas repayer :**

1. **Un instrument ne doit pas contaminer sa propre mesure.** Un échantillonneur posé sur le run loop principal a été affamé par la saturation qu'il mesurait et s'est tu en laissant une trace d'apparence normale — un faux négatif parfait.
2. **Le geste de l'opérateur ne doit pas pouvoir changer la variable mesurée.** L'ancre vivait dans un `ScrollView` et atteindre les boutons la sortait du viewport : deux courses ont mesuré « hors écran » en croyant mesurer « à l'écran ».
3. **Aucune séquence à étapes ne peut être pilotée par un `setTimeout` JS** — il gèle avec le processus, exactement le cas que ces tests instruisent. Piloter par des appuis.
4. **Borner toute mesure au domaine de validité de son canal.** Quitter le Wi-Fi arrête une trace HTTP net et **imite parfaitement un blocage**.

**Dette connue** : le harnais du prototype fuit ~0,9 MB/min au repos, au premier plan, fenêtre fermée, cause non identifiée. Sans effet sur les garanties, mais **toute mesure mémoire future exige de le réparer d'abord**.

### Seam B — `tsc --strict` sur la surface publique (CI)

Un fichier de surface typecheckée qui monte l'hôte, lit l'état, et exerce armement et désarmement. Il fait échouer le build sur toute régression de forme d'API. **Prior art direct** : la surface du prototype typecheck déjà sous `--strict`, elle se transpose telle quelle. Coût quasi nul, aucun device.

### Seam C — Jest sur la logique JS, module natif mocké (CI)

Couvre ce qui est réellement du JS et rien d'autre :

- le placeholder (le slot de layout est gardé, le remplacement se superpose, il disparaît à la fermeture) ;
- la dérivation d'`unavailabilityReason` depuis les booléens d'état ;
- la détection du second hôte monté (erreur bruyante) ;
- le fait que le cleanup de démontage **appelle** le natif, et dans le bon cleanup.

**Limite à écrire dans le fichier de test lui-même, sous peine de fausse assurance** : ce seam **ne couvre aucune des cinq garanties**. En particulier il ne prouve rien de la garantie 4 — sa correction est un problème de timing contre `commitMutationEffects` avec une marge de 5 à 7 ms, qu'aucun mock ne reproduit. Un vert ici pendant un rouge sur le seam A signifie que le seam A a raison.

## Out of Scope

- **Android.** Repoussé explicitement, reviendra comme chantier distinct.
- **iPad multi-fenêtres et visionOS.**
- **Le mode « projection immédiate » / one-shot** — AVKit ne l'exprime pas.
- **`willStart` / `willStop`**, `onSuspend` / `onResume`, tout champ de gel.
- **`isSuspended`** — l'observable AVKit correspondant n'a **jamais été observé vrai** : 976 échantillons dont 418 fenêtre active, plus une campagne entière. Un état qu'on ne sait pas déclencher est un contrat qu'on ne peut pas tenir.
- **Tout mode headless, fenêtre invisible ou 1×1** — exclusion de contrat, pas préférence. La survie du processus en arrière-plan est un effet de bord documenté, jamais vendu.
- **Toute règle de conflit entre candidats** — un seul hôte, le conflit est structurellement impossible.
- **Les flux visio / WebRTC comme cas d'usage prioritaire** — les SDK WebRTC embarquent déjà leur propre PiP.
- **La rastérisation (route B)** — sans objet, les vues UIKit s'affichent.
- **Toute matrice de versions au-delà de SDK 57 / iOS 16.4.** Descendre à SDK 52+ était l'alternative sérieuse — audience nettement plus large — mais la vue-composant Fabric a bougé entre 0.76 et 0.86 et toute vérification exige un device physique par combinaison.
- **Toute promesse sur le contenu** — toucher, modales, mise en page relèvent de React Native et d'iOS.

## Further Notes

### Un point non tranché, à décider avant d'implémenter

**`requestAnimationFrame` n'est pas cadencé sur le vsync quand l'app est en arrière-plan : il reboucle aussi vite que le thread JS le permet — ~119 000 tours/s mesurés.** C'est ce qui a produit les 87,4 % de CPU d'un bras du prototype, qui **ne sont pas le prix du 60 fps** : le même rendu natif à 60 fps sans boucle rAF coûte 2,5 %.

La spec source laisse ce chantier **explicitement ouvert** : « neutraliser la boucle (ou orienter vers Reanimated, qui ne passe pas par le thread JS) est un chantier d'implémentation à ouvrir ». Neutraliser silencieusement changerait un comportement visible de l'app que la lib ne possède pas ; ne rien faire laisse une trappe à batterie. **À trancher avant d'écrire la couche React** — c'est le seul point de cette spec qui n'est pas déjà décidé.

Ce chiffre ne doit en aucun cas entrer dans la doc comme coût du PiP : c'est un artefact.

### Relevés de performance — observations datées, jamais des engagements

iPhone 17 Pro Max / iOS 26.5.2, build Release, aucun mode d'arrière-plan, aucune session audio :

- **Une fenêtre ouverte en arrière-plan coûte ~2 % de CPU**, quel que soit le régime du contenu — **moins que la même app au repos au premier plan** (3,9 %), la composition partant au compositeur système.
- **iOS accorde le plein 60 Hz à la fenêtre, sans throttling**, pour une couche UIKit arbitraire.
- **Tenue : 1 h 00 min 45 s**, 3 398 ticks sans un numéro sauté, thermique nominal du début à la fin, indifférente à la pression mémoire.
- **Aucune régression FaceTime** : la fenêtre reste active pendant la sonnerie, se range à la prise d'appel, revient d'elle-même au raccroché.
- **Aucune limite mémoire à annoncer** — la pente relevée était celle de la sonde, pas une propriété du PiP.

Ces chiffres entrent dans la doc **avec matériel, OS et date**. La lib ne promet ni fréquence de rafraîchissement, ni budget batterie, ni durée maximale.

### Suspension du processus — texte à reprendre tel quel dans la doc publique

> **Suspension du processus.** Quand le device est verrouillé, iOS suspend le processus de l'app une dizaine de secondes plus tard, fenêtre PiP ouverte ou non. La fenêtre reste alors affichée, **figée sur sa dernière image** ; le contenu cesse d'être mis à jour jusqu'au déverrouillage, où il reprend exactement où il s'était arrêté. Mesuré : deux épisodes de 175 s et 180 s, aucun tick perdu à la reprise. Aucune autre condition observée ne fige la fenêtre — ni l'écran éteint seul, ni la fenêtre rangée contre le bord, ni une app en plein écran par-dessus. **Observé, non garanti.**

**Vocabulaire à tenir dans toute la doc** : « processus suspendu » pour la cause, « fenêtre figée » pour l'effet. **Ne jamais dire « suspended »** pour ce phénomène — c'est un terme d'AVKit qui désigne autre chose et qui est resté à zéro sur deux campagnes entières.

La garantie de vivacité s'énonce donc qualifiée : « un PiP actif maintient le processus et le thread JS vivants » devient **« tant que la fenêtre est effectivement rendue »**.

### Pièges d'intégration Expo, payés sur le prototype

- **`expo run:ios` ne relance pas `pod install` quand on ajoute un module local.** Aucune dépendance du `package.json` ne bouge, donc l'autolinking ne voit jamais le module : le build réussit et l'app lève `Cannot find native module` à l'exécution. Piège coûteux parce qu'il ne produit **aucune erreur de compilation**.
- **La source de contenu PiP s'importe en Swift comme type imbriqué du contrôleur**, pas sous son nom Obj-C. La transposition littérale depuis l'Obj-C ne compile pas.
- **Xcode 16 place le code applicatif dans un dylib de debug**, pas dans l'exécutable principal : chercher un symbole avec `nm` sur le binaire principal donne un faux négatif.

### Positionnement, à écrire en tête de la doc publique

Le concurrent n'est pas une autre lib PiP, c'est **Live Activities**, et il gagne partout où la donnée est structurée, tient dans 4 Ko et se met à jour lentement — sans exiger de processus vivant. Score de match et suivi de livraison sont ses exemples canoniques ; le lecteur audio est déjà couvert par le Now Playing système.

Ce qui reste au PiP est exclusif et c'est toute la promesse :

> **Garder un morceau vivant de son UI sous les yeux pendant qu'on utilise une autre app**, avec des pixels arbitraires, sans plafond de 4 Ko ni de 8 h, sans push serveur à monter, et en réutilisant les composants React qui existent déjà dans l'app.

### Base de preuve et réserves

Tout ce qui précède vient d'une carte Wayfinder de dix-huit tickets, quatre campagnes device et un prototype jetable. **Deux réserves générales** : un seul device, un seul OS, et la plupart des campagnes en une seule session. **Cinq conclusions ont été retirées en chemin** — dont « le contenu vivant exige une session audio active » et « premier plan et PiP sont mutuellement exclusifs » — et la spec ne porte que ce qui a survécu. En cas de contradiction entre ce ticket et `SPEC.md`, **`SPEC.md` fait autorité**.
