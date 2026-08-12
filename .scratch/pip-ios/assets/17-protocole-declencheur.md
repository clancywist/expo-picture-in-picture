# Protocole — le déclencheur explicite et l'ancre non-racine

Asset du ticket [`17-declencheur-explicite-ancre-non-racine`](../issues/17-declencheur-explicite-ancre-non-racine.md).

> **Non exécuté.** Seule la course `D2` a été tirée — témoin racine × explicite, la fenêtre s'est ouverte, le harnais était donc bon. Le ticket a ensuite été tranché **par décision** : la lib n'appelle jamais `startPictureInPicture()`, ce qui rend la case vide sans objet. Ce protocole reste ici comme le plan à reprendre si la décision est un jour rouverte. La section « Ticket 17 » de la sonde a été retirée d'`App.tsx`.

**La question unique** : l'appel explicite `startPictureInPicture()` exige-t-il que l'ancre soit la vue racine, là où l'auto-inline se contente de n'importe quelle vue à l'écran ?

Le ticket `14` a conclu que les deux déclencheurs sont indiscernables. Ses deux courses qui ouvraient sur appel explicite avaient toutes deux la **racine** pour ancre. La première course du `16` a exercé l'autre combinaison — appel explicite seul, ancre = le slot — et **rien ne s'est ouvert**, alors que `poss=1` et l'ancre était à l'écran.

## Le tableau à remplir

|  | appel explicite seul | auto-inline seul | les deux |
|---|---|---|---|
| **ancre = racine** | ouvre (`14` A et G) | **D4** | ouvre (`12`) |
| **ancre = le slot** | **D1** — l'anomalie | ouvre (`16` C1) | **D3** |

`D2` re-tire la case déjà connue « racine × explicite » **dans cette session**, avec ce harnais : sans elle, un échec de `D1` ne se distingue pas d'un harnais cassé.

## Préalables

- Build Xcode sur le device, `com.clancywist.videopipprobe`. **Aucune modification native depuis le `16`** — un reload Metro suffit, pas de rebuild.
- Réglages → Général → Images dans l'image → « Démarrer automatiquement » **activé**.
- **Revenir dans l'app par l'icône ou le sélecteur d'apps. Jamais en tapant la fenêtre PiP** — un tap appelle le délégué `restore` et ferme tout, ce qui invalide la course.
- Toutes les courses arment **contenu natif seul** : rien n'est reparenté, le slot reste où il est.
- L'ancre est épinglée hors du `ScrollView` (leçon du `16`) : faire défiler pour atteindre les boutons ne la sort pas du viewport.
- Tirer la trace entre les passes : `tools/pull-trace.sh <suffixe>`.

**La signature d'un refus** : rien ne s'ouvre → aucune fenêtre ne maintient le processus → il se suspend et **la trace s'arrête net**. C'est le résultat, pas une panne. Revenir dans l'app à la main relance la trace.

**Relancer l'app à froid entre les passes.** L'anomalie était la toute première course d'une session, sans contrôleur antérieur. Chaque `start()` détruit le contrôleur précédent, ce que le `14` a établi comme désarmement — mais l'anomalie ne doit pas dépendre de cette hypothèse.

## Les courses

Chaque bouton pose sa configuration lui-même, arme, puis affiche un compte à rebours. **Le compte à rebours ne pilote rien** — il court au premier plan, où le thread JS est vivant, et ne sert qu'à rendre les passes comparables. Le délai qui fait foi est celui que la trace mesure entre `t17/<id>/arm` et `background`.

À la fin du décompte : sortir par le sélecteur d'apps, **rester 30 s dehors**, revenir par l'icône.

| # | ancre | appel | auto | attente | ce qu'elle isole |
|---|---|---|---|---|---|
| **D1** | slot | oui | false | 2 s | **la case vide** — réplique exacte de l'anomalie. **Trois passes.** |
| **D1L** | slot | oui | false | 30 s | le confondant temporel : le délai avant la sortie est-il la variable ? |
| **D2** | racine | oui | false | 2 s | **témoin positif** — doit ouvrir, sinon le harnais est cassé |
| **D3** | slot | oui | **true** | 2 s | les deux armés sur le slot : la configuration de tout le `12` |
| **D4** | racine | non | true | 2 s | la dernière case, à faire s'il reste du temps |

**Ordre** : D2 d'abord — si le témoin n'ouvre pas, arrêter et me le dire, tout le reste serait ininterprétable. Puis D1 trois fois, en relançant l'app à froid entre chaque. Puis D1L, puis D3, puis D4.

## Table d'interprétation

| D1 (3 passes) | D3 | Ce que ça tranche |
|---|---|---|
| 0/3 ouvrent | ouvre | **L'indiscernabilité du `14` est fausse** : l'appel explicite exige la racine, l'auto-inline non. La lib arme l'auto-inline, et `start()` ne peut pas être un `startPictureInPicture()`. |
| 0/3 ouvrent | n'ouvre pas | Plus grave : c'est **l'appel explicite qui casse l'ancre non-racine**, même quand l'auto-inline est armé à côté. La lib ne doit jamais appeler `startPictureInPicture()` sur une ancre non-racine. |
| 3/3 ouvrent | — | **L'anomalie était un artefact** (n=1, harnais défectueux dans cette session). Le `14` tient tel quel, le `17` se ferme sans amender la spec. |
| mélangé | — | Non déterministe : une course de course, à instrumenter avant de conclure quoi que ce soit. Ne rien écrire dans la spec `08` sur ce point. |

D1L départage indépendamment : si D1 échoue à 2 s et D1L ouvre à 30 s, la variable n'est pas l'ancre mais le **délai** entre l'appel et le passage en arrière-plan — ce qui serait une contrainte neuve, et pas celle que le ticket cherchait.

## À me remonter

Pour chaque course, ce que la machine ne voit pas :

- la fenêtre est-elle **apparue**, oui ou non ?
- si oui, **quand** — pendant la transition vers l'arrière-plan, ou après coup ?
- avez-vous relancé l'app à froid avant cette passe ?

Le reste est dans la trace. Si vous ne devez faire que trois courses : **D2, D1, D3**.
