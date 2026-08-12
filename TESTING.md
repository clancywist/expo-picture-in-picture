# Tester `expo-picture-in-picture`

Ce qui est couvert, c'est le **registre des garanties de mécanisme** de [`SPEC.md`](SPEC.md) §4.1.
La lib ne répond pas du contenu projeté : un test qui vérifierait *comment* la vue est reparentée
plutôt que *qu'elle rend toujours* serait à réécrire au premier refactor.

Trois seams, du plus probant au moins probant.

## Seam A — l'app d'exemple, sur device physique

Le seul seam capable de prouver quoi que ce soit du mécanisme. L'app d'exemple exerce les garanties
**par la seule API publique** du package, jamais par un chemin interne.

```sh
npm install
cd example
npm run ios          # expo run:ios --device
```

- **Device physique obligatoire.** `isPictureInPictureSupported()` est faux en simulateur et le PiP
  n'y fonctionne pas du tout. Une course lancée en simulateur ne mesure rien.
- **Trois courses couvrent les cinq garanties** : 1 et 2, puis 3 et 5, puis 4. Une quatrième couvre
  le désarmement, qui n'est pas une garantie de mécanisme mais se prouve du même canal. Leurs
  protocoles sont plus bas, un par section.
- **La suite tourne en Debug**, parce que **l'assertion Fabric est l'oracle** : elle n'est vivante
  que là. Les deux modes d'échec sont mis côte à côte plus bas, dans la course de la garantie 4.
- **Canal de mesure : la trace fichier sur le device**, pas les logs Metro ni un flux réseau.

## Seam B — `tsc --strict` sur la surface publique

```sh
npm run typecheck
```

Tourne en CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)).

[`packages/expo-picture-in-picture/type-tests/surface.tsx`](packages/expo-picture-in-picture/type-tests/surface.tsx)
monte l'hôte avec toutes ses props, lit l'état et référence l'armement et le désarmement. Chaque
valeur y est annotée du type attendu, donc un élargissement de la surface casse le build autant
qu'un rétrécissement. Ce fichier ne s'exécute jamais.

## Seam C — Jest, module natif mocké

```sh
npm test
```

Tourne en CI, avec le seam B. Le seam A n'y tourne pas et ne le peut pas : il exige un device.

Couvre ce qui est réellement du JS et rien d'autre : la dérivation d'`unavailabilityReason`, le
magasin qui sert l'état à tout l'arbre — une publication native réveille ses lecteurs, deux lectures
consécutives rendent le même objet —, le nom sous lequel le module natif est demandé, le
remplacement qui se superpose à l'emplacement libéré et s'en va à la fermeture, la traversée de la
frontière — l'armement impératif descend au natif, `aspectRatio` y arrive sous le nom que le Swift
lit —, et le fait que le config plugin rende la config de l'app hôte inchangée.

**Les erreurs de développeur que le JS porte y sont vérifiées sur ce qu'elles nomment** — module
natif introuvable, second hôte monté — parce qu'un message qui ne donne pas le correctif est le
défaut lui-même. Le refus du second hôte est couvert ici et nulle part ailleurs.

> **Ce seam ne couvre aucune des cinq garanties de mécanisme.** De la garde de démontage il ne
> verrouille que le *choix* du hook — `useLayoutEffect`, sans dépendances — et non sa correction :
> celle-ci est un problème d'ordonnancement contre `commitMutationEffects`, avec une marge relevée
> de 5 à 7 ms, qu'aucun mock ne reproduit.
> **Un vert ici pendant un rouge sur le seam A signifie que le seam A a raison.**

## Le harnais de trace device

Le canal de mesure du seam A. **Un fichier écrit dans le conteneur de l'app, jamais un flux
réseau** : il survit à la perte du Wi-Fi et à une app bloquée. Marqueurs JS et natifs dans le même
fichier, sur la même horloge, dépouillés hors ligne.

### Une course

1. Lancer l'app sur device, en **Debug**.
2. `1 · préparer la trace` — ouvre le fichier, le vide, démarre les trois instruments. Le chemin
   s'affiche sous les commandes.
3. `2 · démarrer la course`.
4. Exercer ce que la course doit mesurer — passer en arrière-plan, verrouiller, revenir. **Les
   commandes ne doivent jamais déplacer l'ancre** : elle est posée hors de toute vue défilante,
   pour que ce geste-là reste impossible.
5. `3 · terminer la course`.
6. Tirer et dépouiller :

   ```sh
   tools/pull-trace.sh                 # PIP_DEVICE=<id> si plusieurs devices sont connectés
   node tools/analyse-trace.js traces/trace-<suffixe>.log
   ```

Le dépouillement rend un **verdict** avant de rendre des chiffres : ce qui a été perdu, ce qui
s'est tu, et lequel des trois instruments s'est tu.

### La course des garanties 1 et 2

L'app d'exemple monte l'hôte avec `autoEnter`, et son contenu **monte et démonte des enfants à
chaque seconde en se marquant à chaque rendu**. La garantie 2 se joue fenêtre ouverte, app en
arrière-plan, là où aucun appui de l'opérateur ne peut aller : elle ne peut donc être exercée que
par le contenu lui-même.

Course : préparer, démarrer, **passer en arrière-plan** — la fenêtre s'ouvre pendant la transition —
laisser tourner plusieurs minutes en utilisant le téléphone, revenir, terminer. Ce que le
dépouillement doit dire :

- `sous-arbre projeté : N rendus, … aucun rendu sauté` — garantie 1. Un rendu sauté pendant que les
  trois instruments tiennent est un sous-arbre qui a cessé de rendre sans que la machine s'arrête.
- `enfants montés et démontés pendant la course : 0, 1, 2, 3` — garantie 2. Une seule valeur dit que
  la structure n'a pas bougé et que **la garantie n'a pas été exercée**, quoi que dise le reste.

L'oracle reste l'assertion Fabric : en Debug, un mécanisme faux ne rend pas une trace incomplète, il
bloque l'app au premier démontage d'enfant.

### La course des garanties 3 et 5

Une seule course les couvre toutes les deux, parce que **projeter retire l'ancre de l'arbre de
l'app** : l'hôte projeté *est* la vue source de l'auto-inline. Tout le temps passé fenêtre ouverte
est donc, tel quel, du temps sans ancre.

Course : préparer, démarrer, **passer en arrière-plan** — la fenêtre s'ouvre — revenir dans l'app
**par le sélecteur d'apps et non en tapant la fenêtre**, taper `4 · naviguer ailleurs`, puis
**taper la fenêtre** pour revenir, et terminer.

- `fenêtre tenue N s sans ancre …, fermée sur demande de retour` — garantie 5. Revenir au premier
  plan et changer d'écran n'a rien fermé ; seul le tap l'a fait. **Premier plan et fenêtre PiP ne
  s'excluent pas**, et c'est le geste, pas le retour, qui ferme.
- `la vue est revenue à sa place, index N` — garantie 3. Sa négation est le mode d'échec du
  prototype : fenêtre fermée, vue restée dans un contrôleur mort **2 min 24 s**, arbre React troué
  tout ce temps sans que rien crie.
- À l'écran, l'app doit être **intacte** au retour : le slot rempli, pas de trou. Fenêtre encore
  ouverte, il porte le remplacement — « Lecture dans la fenêtre flottante… » — et **il retrouve son
  contenu à la fermeture, sans que rien n'ait bougé autour**. C'est là que se juge le remplacement :
  l'app est au premier plan pendant que la fenêtre l'est aussi, et les deux s'y voient ensemble.

> **Le remplacement monte et démonte pendant que la vue projetée est absente de son parent**, et
> c'est une fratrie que le mécanisme prouvé n'avait pas : jusqu'ici l'hôte était seul chez son
> parent. Fabric monte et démonte par index, et l'index qu'il croit tenir est celui de l'arbre
> React, où la vue projetée est encore là. **L'oracle est le même que celui de la garantie 4** :
> l'assertion de `RCTViewComponentView`, vivante en Debug seulement. Une course qui ouvre puis ferme
> la fenêtre deux ou trois fois sans planter est ce qui couvre ce cas — il n'est couvert nulle part
> ailleurs, et le seam C n'en voit rien.

> **Ne jamais conclure sur la fermeture depuis `xcrun devicectl`.** Piloter le premier plan depuis
> le Mac ne reproduit pas le tap sur la fenêtre — c'est ce chemin qui a fait attribuer le délégué
> de retour au passage au premier plan, conclusion fausse retirée depuis.

### La course de la garantie 4 — la garde de démontage

Un développeur démonte son hôte — logout, changement de route, remontage à chaud — **pendant que la
fenêtre est projetée**. Le geste n'est pas à la portée de l'opérateur : au moment où il faudrait
appuyer, l'app est en arrière-plan. Il s'arme donc avant de sortir, et l'ouverture de la fenêtre le
déclenche.

Course : préparer, démarrer, taper `5 · démonter l'hôte à l'ouverture`, **passer en arrière-plan** —
la fenêtre s'ouvre, l'hôte se démonte trois secondes plus tard et revient trois secondes après.
Revenir, ressortir, autant de fois qu'on veut de démontages. Terminer.

- `N démontage(s) de l'hôte sous fenêtre ouverte → N survie(s)` — garantie 4. **Les deux nombres
  doivent être égaux.** Zéro démontage relevé dit que la garantie n'a pas été exercée, quoi que dise
  le reste : c'est la ligne à lire avant toutes les autres.
- `fenêtre tenue N s sans ancre, fermée par le démontage de l'hôte` — la fenêtre se ferme sans que
  personne ait demandé à revenir, et c'est ici normal. Le dépouillement le distingue d'une fermeture
  spontanée, tout comme il ne prend pas la disparition de l'ancre pour un déplacement : cette course
  fait disparaître l'ancre à chaque cycle, c'est son objet même.
- À l'écran, l'app doit être **intacte** : ni crash, ni gel, et le slot rempli au retour de l'hôte.

**Le contre-test, et pourquoi il n'est pas facultatif.** Une course verte ne prouve la garde que si
son absence est rouge. L'ôter est une ligne, dans
[`PictureInPicture.tsx`](packages/expo-picture-in-picture/src/PictureInPicture.tsx) :

```diff
-  useUnmountGuard();
```

Rebuild, refaire la course : l'app plante au premier démontage sous fenêtre ouverte, sur l'assertion
de `RCTViewComponentView.mm:184`, qui nomme les deux vues.

```
NSInternalInconsistencyException
'Attempt to unmount a view which is mounted inside a different view.
 (parent: <RCTViewComponentView: tag = 316>, child: <ExpoPictureInPictureView: tag = 274>,
  index: 36, existing parent: 0)'
```

Référence du prototype : **7 démontages avec garde → 7 survies ; 2 sans garde → 2 crashes.**

> **L'oracle de ce bras-là est le crash, pas le fichier de trace.** L'assertion précède
> `removeFromSuperview` (`RCTViewComponentView.mm:184`, puis `:202`) : elle emporte le processus
> **avant qu'aucune ligne de démontage ne soit écrite**. Il ne reste donc du contre-test qu'une
> trace coupée net, vue encore projetée — que le dépouillement nomme, sans prétendre la distinguer
> d'un fichier tiré à chaud fenêtre ouverte. C'est le crash qui tranche.

**Les deux modes d'échec, côte à côte**, parce qu'ils ne se ressemblent pas — et c'est ce qui rend
la garantie 4 impossible à traiter comme un confort de propreté :

| build | ce que fait une violation | ce qu'il en reste dans la trace |
|---|---|---|
| **Debug** | l'assertion est vivante et plante l'app en nommant les deux vues | rien qu'une trace coupée, vue encore projetée |
| **Release** | l'assertion est compilée hors du binaire, la violation passe | le démontage s'écrit et porte sa faute : la vue était encore projetée |

Un build Release qui « passe » ne prouve donc rien : c'est là que la fenêtre se vide en silence,
plus tard, chez l'utilisateur. **Sans cette garde, le bug est invisible en production.**

### La course de l'épinglage — désarmer, puis réarmer impérativement

L'utilisateur dépingle le contenu, et il faut qu'il en soit débarrassé. **Armer est un abonnement
permanent** : un seul armement rouvre la fenêtre à chaque passage en arrière-plan, indéfiniment, et
il **survit à une fermeture demandée par l'utilisateur**.

Le bouton `6` passe par `PictureInPicture.stop()` et `PictureInPicture.start()`, quand l'hôte, lui,
est monté avec `autoEnter`. La course prouve donc du même canal que **les deux surfaces désignent le
même armement** : ce que la prop a armé, l'appel le désarme.

Course : préparer, démarrer, **passer en arrière-plan** — la fenêtre s'ouvre — revenir, taper
`6 · dépingler`, **repasser en arrière-plan**, attendre quelques secondes, revenir, taper
`6 · épingler`, **ressortir**, revenir, terminer.

- `N désarmement(s), puis M passage(s) en arrière-plan sans aucune ouverture` — c'est le verdict, et
  c'est le seul.
- **`6 · épingler` ne doit rien ouvrir à l'écran**, et c'est le second point que cette course
  établit : `start()` arme, il ne projette pas. Un armement impératif qui ne fait rien au premier
  plan a réussi — c'est la sortie *suivante* qui rouvre la fenêtre, et le dépouillement la voit sous
  la forme d'un armement puis d'un `didStart` postérieurs au désarmement borné.

> **Vérifier que la fenêtre s'est fermée ne prouve rien**, et c'est le piège que cette course existe
> pour éviter : `stopPictureInPicture()` ferme la fenêtre en cours sans rien désarmer, et elle
> revient à la sortie suivante. **La mesure est la sortie suivante**, jamais la fermeture. Un
> dépouillement qui dit `le désarmement n'a pas été exercé` désigne exactement cette course-là :
> l'app n'est pas ressortie après le désarmement, et rien n'a été mesuré.

Le contre-test se lit dans le même verdict : rendre `disarm` inopérant dans
[`PipProjection.swift`](packages/expo-picture-in-picture/ios/PipProjection.swift) — n'y laisser que
la ligne de trace — rétablit le comportement d'avant ce ticket, et la course rend alors
`N ouverture(s) après un désarmement`. **Reposer le seul drapeau d'auto-inline n'est pas un
désarmement établi** : c'est la destruction du contrôleur qui l'est, et elle seule.

Le réarmement (`6 · réarmer`) rouvre la fenêtre à la sortie suivante, et c'est normal : le
dépouillement borne chaque désarmement au réarmement qui le suit, pour ne pas prendre un second
cycle pour un désarmement défait.

### La course du ratio — l'œil, pas le dépouillement

**Cette course se juge à l'écran.** Rien dans la trace ne dit de quelle taille iOS a fait la
fenêtre : `pip/ratio/LxH` n'y consigne que la forme *demandée*, et la comparer à la fenêtre rendue
est le travail de l'opérateur.

Course : lancer l'app, taper `7 · changer la forme du slot` autant de fois qu'il faut pour atteindre
la forme voulue — la ligne sous l'état la nomme — puis **passer en arrière-plan** et regarder la
fenêtre. Revenir, changer de forme, ressortir. Quatre formes à parcourir :

| forme | ce que la fenêtre doit rendre |
|---|---|
| slot par défaut | la forme du slot tel qu'il est à l'écran |
| barre plate | **une barre**, très plate — pas un rectangle ramené vers le carré |
| vignette haute | **une vignette**, plus haute que large |
| ratio imposé | deux fois plus large que haute, **quelle que soit la forme du slot** |

Les deux formes extrêmes sont là pour prouver l'**absence de clamp**, mesurée à ~0,5 % près sur le
prototype : 5,417 demandé rend 5,429, et 0,400 rend 0,399. Une fenêtre qui reviendrait vers le carré
sur l'une ou l'autre est le seul échec que cette course puisse constater.

> **Changer la forme fenêtre ouverte ne prouve rien** : le ratio n'est relu que tant que la vue est
> chez l'app — projetée, `bounds` est celui de la fenêtre PiP et non du slot. C'est l'ouverture
> *suivante* qui porte la nouvelle forme.

### Les deux courses de la boucle `rAF` — la seule mesure comparative de la suite

**Un seul chiffre ne dit rien ici.** Ce qui se mesure est un *rapport* : le CPU du même contenu, à
la même fenêtre, avec et sans boucle d'animation JS. Deux courses donc, identiques à un appui près.

1. **Référence** — préparer, démarrer, **passer en arrière-plan**, laisser tourner deux à trois
   minutes, revenir, terminer. Sonde éteinte.
2. **Boucle** — taper `8 · allumer la boucle rAF`, puis exactement la même course.

Tirer et dépouiller les deux, et lire `CPU … % moyen` dans la section `régime` de chacune. Le
prototype donnait **87,4 % contre 2,5 %** ; la course dira si ce rapport tient sur cette lib, s'il
est plus faible, ou si RN ne reproduit plus la pathologie du tout.

- `raf/N` donne le débit de la boucle, une ligne par seconde. **C'est le nombre qui qualifie la
  course** : ~119 000 dit que rAF n'est plus cadencé du tout, ~60 dirait qu'il l'est resté et que la
  course de référence n'a rien à démontrer.
- En **Debug**, la lib avertit dans la LogBox au retour au premier plan. Cet avertissement est la
  décision du ticket 11 en action, et cette course est aussi son contre-test : sans boucle, il ne
  doit pas apparaître.

> **Ce rapport ne doit pas ressortir dans la doc publique comme un coût du Picture in Picture.**
> C'est le coût d'une boucle JS emballée, et le publier tel quel discréditerait les relevés honnêtes
> de la doc. Une fenêtre ouverte coûte ~2 % de CPU, et c'est ce chiffre-là qui est publiable.

### L'état observable — aucune course à lui

**Toutes les courses en publient** : l'hôte s'arme, la fenêtre s'ouvre, elle se ferme, l'app désarme
— chacune de ces transitions traverse KVO, l'événement natif, le magasin JS et le hook. Le
dépouillement confronte ce que le natif a publié à ce que l'app a lu :

- `état publié N fois et lu jusqu'au bout : poss=1/act=0 → poss=1/act=1 → …` — la chaîne a tenu
  jusque dans l'arbre React. `dont M rattrapée(s) par la suivante` est normal : React coalesce en un
  seul rendu deux publications tombées dans le même tick JS.
- `… que l'app n'a jamais lue(s)` est le mode d'échec qui compte. Sans cette confrontation, **un état
  figé dans l'arbre React ne se distingue pas d'un état qui n'a pas bougé** : le natif changerait
  tout seul, le verdict serait vert, et le développeur lirait une valeur périmée.

**La contrainte d'ancre n'est pas remesurée ici.** Ses six états ont été exercés sur device par le
prototype et sont consignés dans [`SPEC.md`](SPEC.md) §3.4 ; la lib pose exactement la même ancre —
l'hôte *est* la vue source de l'auto-inline. La règle est **géométrique, pas visuelle** : un
rectangle non nul dans les bounds de sa fenêtre, et pas `isHidden`.

Un seul des six états n'emprunte plus le même chemin : sur une **taille nulle**, la lib n'arme pas du
tout — [`ExpoPictureInPictureView`](packages/expo-picture-in-picture/ios/ExpoPictureInPictureView.swift)
attend une passe de layout qui pose un rectangle non nul. L'état observable dit la même chose
qu'avant (`isPossible` faux), mais parce qu'aucun contrôleur n'existe, pas parce qu'AVKit a refusé.

> **Quand l'ancre disqualifie, iOS n'ouvre rien et ne signale rien** — aucun `didStart`, aucun
> `failedToStart`. Une course qui attendrait un échec d'ouverture attendrait pour toujours : c'est
> `isPossible` qui porte l'information, et rien d'autre. Même silence pour le réglage iOS
> « démarrage automatique du PiP », qui n'a aucun read public.

Et la réserve à ne pas perdre : **`isPossible` ne suit l'ancre qu'à l'état inactif.** Fenêtre
ouverte, il reste vrai alors que l'ancre a disparu — la fenêtre y survit.

### La course des régimes d'échec — le journal, pas le dépouillement

**Ce qui se juge ici est un message**, lu dans le journal de l'app d'exemple : nomme-t-il la cause
*et* le correctif ? Le dépouillement n'en dit rien, et les deux familles ne se jugent pas au même
endroit — l'erreur de développeur doit **rejeter bruyamment**, la condition d'environnement ne doit
**jamais** lever et se lire dans l'état.

Course : lancer l'app, taper `9 · armer sans hôte` — l'hôte se démonte, `PictureInPicture.start()`
part depuis un effet, une fois la transaction de démontage passée, et l'hôte revient.

- Le journal porte le message de la lib, sous le préfixe qu'Expo Modules ajoute à toute exception
  native (`Call to function … has been rejected → Caused by:`). Ce qui se juge est ce qui suit ce
  préfixe. `armement sans hôte : la promesse a tenu` est **l'échec de la course** : la lib a laissé
  passer une erreur de développeur.
- L'hôte revient, l'app reste intacte, et **le mécanisme n'a rien perdu** : ressortir ouvre la
  fenêtre comme avant. Un armement refusé lève, il ne casse pas ce qui l'entoure.

**Le second hôte se juge par un contre-test, à une ligne près** — la détection, elle, est couverte au
seam C. Monter un second hôte dans [`App.tsx`](example/App.tsx) :

```diff
       )}
+      <PictureInPicture style={styles.slot}>
+        <View />
+      </PictureInPicture>
```

L'app doit lever **au montage**, avec le message nommant la règle et le correctif ; en Debug, LogBox
le montre. Un second hôte qui monte sans bruit est la régression que ce contre-test existe pour
attraper : les deux hôtes armeraient la même projection sur deux ancres différentes.

**Le simulateur est la seule course qui ne demande pas de device**, et c'est la condition
d'environnement la plus facile à vérifier : l'app doit afficher `supporté non` et
`unsupported-device`, et `6 · dépingler` s'y désactive tout seul — l'app décide de ce qu'elle montre,
la lib ne lui impose rien. **Un device incapable ne fait lever nulle part** : ni au montage, ni sur
`6` réactivé à la main. Le rejet de `9` reste, lui, celui de l'hôte absent, et ne dit rien du
simulateur.

**Un autre PiP déjà actif sur le système** — il n'y en a qu'un pour tout l'OS. Ouvrir une vidéo en
PiP dans une autre app, puis faire une course ordinaire : la fenêtre de l'exemple ne s'ouvre pas,
`possible non`, et **aucune promesse ne rejette**. Ce que cette course ne peut pas trancher : si
AVKit signale l'occupation par `failedToStart` — donc par `onStartFailed` — ou s'il se tait comme il
le fait pour l'ancre disqualifiée. **Non observé**, ni ici ni sur le prototype.

Ce que ces courses ne couvrent pas, et pourquoi :

| régime | où il est tenu |
|---|---|
| Expo Go, module natif non lié | seam C pour le message ; la condition elle-même n'est exercée nulle part |
| New Architecture désactivée | **rien à détecter côté lib** : RN refuse lui-même à `pod install` depuis 0.82 |
| config plugin absent | **rien à détecter** : le plugin est vide, et c'est l'autolinking qui lie le module |
| vue projetée sans superview | seam C pour la relance hors bande ; le chemin natif **n'est exercé nulle part** — voir plus bas |
| `onStartFailed` | **jamais vu tirer**, sur aucune course : rien ne sait provoquer un échec d'AVKit |

Sa limite est plus haut, avec celle de l'ancre : l'ouverture qu'iOS refuse **ne signale rien**, donc
une course qui attendrait `onStartFailed` sur ce chemin attendrait pour toujours.

**Aucune course n'est écrite pour l'ancre orpheline, et ce n'est pas un oubli** : il faudrait que
l'hôte quitte l'arbre des vues entre le contrôle d'ancre d'iOS et `didStart`, une fenêtre de quelques
millisecondes qu'aucun appui n'atteint — et le démontage qui l'y mettrait disqualifie justement
l'ancre, donc rien ne s'ouvre. Écrire un protocole qu'on ne sait pas faire tirer donnerait un vert
qui ne mesure rien. Le message, lui, se lit dans le code.

### Trois instruments indépendants, et pourquoi

| marqueur | vit sur | ce que son silence prouve |
|---|---|---|
| `s/n=…` | une queue dédiée | rien à lui seul — voir ci-dessous |
| `tick/…` | le run loop principal | le thread principal est bloqué |
| `jstick/…` | le thread JS | le thread JS est bloqué |

**Un instrument ne contamine pas sa propre mesure.** Un échantillonneur posé sur le run loop
principal a été affamé par la saturation qu'il devait mesurer et s'est tu **en laissant une trace
d'apparence normale** — un faux négatif parfait. C'est pour cela qu'il vit sur sa propre queue, et
que le dépouillement recoupe les trois : l'échantillonneur muet pendant que les deux autres
tiennent est signalé comme `INSTRUMENT AFFAMÉ`, et la mesure de cette fenêtre ne vaut rien.

### Ce que le dépouillement ne peut pas trancher

**Toute mesure est bornée au domaine de validité de son canal.** Une trace qui s'arrête sans
marqueur de fin ne distingue pas une app tuée d'une app bloquée d'un fichier tiré en cours de
course. L'outil le dit au lieu de conclure. En revanche la perte du réseau **n'a aucun effet** sur
ce canal — c'était le mode d'échec du beacon HTTP du prototype, qui s'arrêtait net et imitait
parfaitement un blocage.

### Dette connue — la pente mémoire, **non réparée**

Le harnais du prototype fuyait **~0,9 MB/min au repos, au premier plan, fenêtre fermée**, cause non
identifiée. État ici :

- Le suspect principal a disparu par construction : le prototype ouvrait une `URLSession.dataTask`
  par ligne de trace (onze mille sur une heure de course) et ce harnais n'a **aucun canal réseau**.
- **Rien n'a été mesuré.** La pente n'a pas été reprise sur ce harnais, sur aucun device.

> **Toute mesure mémoire faite avec ce harnais est nulle et non avenue tant que la pente n'a pas
> été relevée à vide.** La marche à suivre : une course sans rien exercer, dix minutes au premier
> plan, puis lire `pente … MB/min` dans la section `régime` du dépouillement. Une pente non nulle
> est celle de la sonde et doit être soustraite — ou la sonde réparée — avant d'attribuer quoi que
> ce soit au PiP.

## Pièges d'intégration, payés sur le prototype

- **Ajouter un module local ne relance pas `pod install`.** Aucune dépendance du `package.json` ne
  bouge, donc l'autolinking ne voit jamais le module : **le build réussit** et l'app lève
  `Cannot find native module` à l'exécution. Le piège coûte cher précisément parce qu'il ne produit
  aucune erreur de compilation. Après toute modification de `expo-module.config.json`, du podspec
  ou de l'arborescence du package, relancer :

  ```sh
  cd example && ../node_modules/.bin/expo prebuild --platform ios --clean
  ```

  Puis vérifier que le module est réellement lié, avant de lancer quoi que ce soit sur device :

  ```sh
  grep ExpoPictureInPictureModule example/ios/**/ExpoModulesProvider.swift
  ```

- **Ajouter un fichier Swift au package exige un `pod install`**, pour la même raison : le podspec
  glob les sources au moment de l'installation, pas à la compilation. Celui-ci échoue bruyamment
  (`cannot find 'X' in scope`) plutôt que silencieusement — mais l'erreur désigne le code appelant
  et non la cause, et on cherche longtemps au mauvais endroit.

  ```sh
  cd example/ios && pod install
  ```

- **`AVPictureInPictureControllerContentSource` s'importe en Swift sous
  `AVPictureInPictureController.ContentSource`.** La transposition littérale depuis l'Obj-C ne
  compile pas.

- **Xcode place le code applicatif dans `<app>.debug.dylib`**, pas dans l'exécutable principal.
  Chercher un symbole avec `nm` sur le binaire principal donne un faux négatif.

- **`npx expo` échoue dans ce workspace** (`Missing script: "expo"`) : npm interprète `expo` comme
  un script du workspace. Appeler `../node_modules/.bin/expo` directement.

## Ce que la lib n'ajoute pas à l'app hôte

Vérifié sur le projet natif généré, pas déduit : `UIBackgroundModes` est **absent** de l'`Info.plist`
et le fichier d'entitlements est un dictionnaire vide. Le config plugin est publié vide de contenu
natif, et [un test](packages/expo-picture-in-picture/__tests__/app.plugin.test.js) échoue s'il se
met à écrire quoi que ce soit.

## Plancher

Expo SDK 57 / RN 0.86 / iOS 16.4, plateforme Apple uniquement, New Architecture uniquement — RN
l'impose lui-même depuis 0.82. **Aucun chemin Paper.**
