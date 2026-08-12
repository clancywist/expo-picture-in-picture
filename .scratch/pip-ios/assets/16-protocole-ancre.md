# Protocole — le bord de la contrainte de visibilité de l'ancre

Asset du ticket [`16-visibilite-de-l-ancre`](../issues/16-visibilite-de-l-ancre.md).

**La question unique** : quels états de l'ancre disqualifient le PiP, et **quand** la condition est-elle lue ? La course F du ticket `14` n'a exercé qu'un seul état — le slot rejeté à `left:-1000` — et n'a mesuré l'ancre qu'une fois, à l'armement.

Trois pistes. La piste 1 délimite le bord, la piste 2 date la lecture, la piste 3 solde deux contrôles à coût nul restés en suspens au `14`.

---

## L'instrument, et ce qui change depuis le `14`

L'ancre est désormais relevée **à chaque seconde, sur la même ligne que `poss`** :

```
pipstate/susp=…/act=…/poss=…/…/awin=1/avis=1/ahid=0/aalpha=1.00/aw=200/ah=100/ahit=1
```

| champ | ce qu'il dit |
|---|---|
| `poss` | `isPictureInPicturePossible` — l'instrument de la contrainte, trouvé au `14` |
| `avis` | l'ancre intersecte-t-elle les bounds de sa fenêtre (la formule exacte du `14`) |
| `ahid` / `aalpha` / `aw`×`ah` | `isHidden`, `alpha`, taille du slot |
| `ahit` | le hit-test au centre de l'ancre revient-il sur elle |

`ahit` est **le seul instrument machine du cas « recouvert »**, où ni la géométrie ni la visibilité ne bougent. Mais il retombe aussi à 0 pour `alpha=0` et pour `isHidden`, qu'UIKit exclut du hit-testing : il ne se lit qu'à côté des autres champs, jamais seul.

Une ligne `pipstate` n'est émise **qu'au changement**. Un état d'ancre qui bascule sans faire bouger `poss` produit donc une ligne — et c'est précisément la corrélation cherchée.

## Préalables

- Build Xcode sur le device, `com.clancywist.videopipprobe`. Le beacon pointe sur `172.20.10.5:8099` (`node`, port ouvert au pare-feu) ; la trace fichier fait foi de toute façon.
- Réglages → Général → Images dans l'image → « Démarrer automatiquement » **activé**.
- **Revenir dans l'app par l'icône ou le sélecteur d'apps. Jamais en tapant la fenêtre PiP** — le `14` a établi que la fenêtre entière est le bouton « revenir à l'app », et un tap appelle le délégué `restore` puis ferme tout. Un retour par tap invalide la course.
- Toutes les courses arment sur **le slot**, contenu **natif seul** : le slot est l'ancre et rien n'est reparenté. Les boutons posent la configuration eux-mêmes.
- Tirer la trace entre les pistes : `tools/pull-trace.sh <suffixe>`.

**La signature d'un refus** : rien ne s'ouvre → aucune fenêtre ne maintient le processus → il se suspend et **la trace s'arrête net**, comme à la course F. C'est le résultat, pas une panne. Revenir dans l'app à la main relance la trace.

---

## Piste 1 — où est le bord ? (six courses)

Pour chaque état : sélectionner la puce **état de l'ancre**, toucher **A**, sortir de l'app, attendre 20 s, revenir par l'icône.

| # | état | ce qu'il isole |
|---|---|---|
| A0 | à l'écran | **témoin positif** — doit s'ouvrir, sinon le protocole est cassé |
| A1 | hors viewport | **témoin négatif** — réplique la course F du `14` |
| A2 | alpha 0 | visible en géométrie, invisible à l'œil |
| A3 | taille 0 | présente et bien placée, sans surface |
| A4 | isHidden | posée en natif, la géométrie du slot reste intacte |
| A5 | recouvert | **le seul qui ne touche à rien de l'ancre** — un écran opaque passe par-dessus |

Commencer par **A0 puis A1**. Si A1 ne reproduit pas la course F, arrêter et me le dire : les courses du `14` armaient l'auto-inline seul, celles-ci l'appel explicite, et le déclencheur redeviendrait une variable.

A5 se retire en tapant l'écran opaque.

**À l'œil, pour chaque course** : la fenêtre est-elle apparue, oui ou non ? C'est la vérité de terrain ; `poss` n'en est que l'indicateur.

## Piste 2 — quand la condition est-elle lue ?

### B1 — armer à l'écran, retirer l'ancre, puis sortir

Le bouton arme, attend 5 s, puis rejette le slot hors du viewport et vous dit de sortir.

- La fenêtre s'ouvre quand même → la condition est **lue à l'armement**, la lib mesure une fois.
- Rien ne s'ouvre → elle est **lue à l'ouverture**, la lib doit surveiller l'ancre en continu.

### B2 — armer hors écran, remettre l'ancre, puis sortir

Le symétrique : un armement refusé se rattrape-t-il ? La course E du `14` le laisse attendre — ancre revenue à l'écran, fenêtre ouverte 23 s plus tard — sans le prouver, la mesure ayant été prise 6 ms après réinsertion sur une frame périmée.

### B3 — retirer l'ancre **sous fenêtre ouverte**

La question qui coûte le plus cher au ticket `07`, et que rien n'a encore posée.

1. Toucher **B3**, sortir de l'app, laisser la fenêtre s'ouvrir.
2. Revenir **par l'icône** — le `14` a établi que la fenêtre survit au premier plan.
3. Toucher **B3 — retirer l'ancre (fenêtre déjà ouverte)**.
4. Regarder la fenêtre pendant 30 s. Se ferme-t-elle ? Se fige-t-elle ? Ne bouge-t-elle pas ?
5. Ressortir de l'app, ancre toujours retirée. Que devient la fenêtre ?

C'est le scénario réel de l'hôte hissé du `07` : l'utilisateur navigue ailleurs pendant que la fenêtre est ouverte.

## Piste 3 — les deux contrôles à coût nul du `14`

### C1 — l'auto-inline seul rouvre-t-il à chaque sortie ?

Symétrique de la course G, jamais exercé. Toucher **C1** (auto-inline seul, aucun appel explicite), puis sortir / revenir / ressortir / revenir. **Deux `didStart` pour un seul armement** dirait que l'abonnement permanent n'est pas propre à l'appel explicite.

### C2 — `stopPictureInPicture()` désarme-t-il ?

Fenêtre ouverte (n'importe quelle course), revenir dans l'app, toucher **C2** : `stopPictureInPicture()` est appelé **sans détruire le contrôleur**, ce que le `stop()` du prototype n'a jamais permis de distinguer. Puis ressortir de l'app.

- La fenêtre se rouvre → `stop()` ferme la fenêtre mais **ne lève pas l'abonnement** ; la lib devra détruire le contrôleur pour désarmer, et le `stop()` de l'API `07` ne peut pas être un simple passe-plat.
- Rien ne se rouvre → `stop()` désarme, l'API `07` tient telle quelle.

---

## Table d'interprétation — piste 1

| A2/A3/A4 | A5 | Ce que ça tranche |
|---|---|---|
| refusés | refusé | La contrainte est **« réellement visible à l'écran »**. La forme du `07` doit exiger un hôte non seulement monté mais montré — le pari « hisser à la racine » ne suffit plus. |
| refusés | accepté | La contrainte porte sur **l'ancre elle-même**, pas sur ce qui la recouvre. Un écran de navigation par-dessus ne casse rien : le `07` tient, à condition que l'hôte garde une surface visible. |
| acceptés | accepté | Seule la **position hors viewport** disqualifie. La contrainte est étroite, et se documente en une ligne dans la spec `08`. |
| mélangés | — | Le bord est irrégulier : c'est le relevé qui fait le texte de la spec, état par état. |

## À me remonter

Pour chaque course, ce que la machine ne voit pas :

- la fenêtre est-elle **apparue**, oui ou non ?
- si oui, **quand** — pendant la transition, ou après coup ?
- B3 : la fenêtre s'est-elle fermée, figée, ou n'a-t-elle rien fait ?

Le reste est dans la trace. Si vous ne devez faire que trois courses : **A0, A5 et B3**.
