# Suspension et dérive mémoire : les deux inconnues de la tenue longue durée

Type: prototype
Status: resolved
Blocked by: —

## Question

Graduation du ticket `11`, dont l'heure de fenêtre ouverte a produit deux faits mesurés dont **aucun n'est expliqué**. Les deux se résolvent par la même expérience — un harnais retouché et une seconde heure — d'où un seul ticket.

**1. Qu'est-ce qui suspend un PiP actif ?** Quatre gels du processus sur l'heure (107 s, 65 s, 8 s, 74 s ; 254 s au total, 7 % de la course), fenêtre ouverte, contenu figé à l'écran, reprise exacte sans un numéro sauté. La trace donne la séquence — **les images accordées tombent à zéro d'abord, la suspension suit quelques secondes après** — et révèle un palier intermédiaire : zéro image, process bien vivant à 1,5 % de CPU. Elle ne donne pas la cause. Le harnais ne loggue pas l'état de la fenêtre, et demander à l'opérateur ce qu'il faisait à telle seconde n'est pas une méthode.

L'instrument qui manque est nommé : `isPictureInPictureSuspended`, relevé au ticket `07` comme le « quatrième état jamais instruit ». À croiser avec l'état d'écran et le passage d'une app en plein écran.

Ce que la spec attend en retour : la liste des conditions qui gèlent le contenu, et si la lib peut les **signaler à l'app hôte** — un `onSuspend` / `onResume` transforme une limite subie en événement exploitable.

**2. D'où vient la pente mémoire ?** +0,53 MB/min, linéaire, sans palier sur soixante et une minutes (28,6 → 57,4 MB). Le premier suspect n'est pas le PiP mais le harnais : chaque ligne de trace ouvre un `URLSession.dataTask` vers le beacon HTTP, soit près de onze mille tâches sur l'heure — exactement la forme d'une fuite proportionnelle au temps. Le canal de mesure fait grossir ce qu'il mesure.

Éliminer le suspect avant d'accuser le PiP : rebuild sans beacon, trace fichier seule, seconde heure. Si la pente disparaît, le ticket `11` est amendé et il n'y a rien à annoncer. Si elle tient, c'est une limite de premier plan pour la spec — 32 MB/h borne la durée d'usage bien avant tout le reste.

**Contrainte de méthode, héritée du `11`.** Deux instruments ont déjà contaminé leur propre mesure sur cette carte : un échantillonneur sur le run loop principal affamé par la saturation qu'il mesurait, et ce beacon. Avant de mesurer, dire ce que l'instrument ajoute à la grandeur mesurée.

## Correction au ticket avant de le travailler

**L'instrument que la question désigne n'existe plus.** Le ticket a été écrit en même temps que le `12` tournait ; celui-ci a depuis établi que `isPictureInPictureSuspended` reste à 0 sur 976 échantillons, écran verrouillé, fenêtre rangée, plein écran et FaceTime compris — et que la trace s'arrête net, processus mort, sans qu'il passe à 1. Il est **sorti de l'API**, et il ne peut pas porter le gel. La question 1 n'a donc pas d'instrument à brancher : il est à construire.

## Ce que le harnais ajoute à ce qu'il mesure

Déclaré avant la série, comme la contrainte l'exige. Sept instruments tournent ; **un seul varie d'un segment à l'autre**, et c'est le suspect.

| instrument | ce qu'il ajoute | varie entre segments |
|---|---|---|
| trace fichier | un `FileHandle`, ~3 lignes/s, `synchronize()` par ligne | non |
| **beacon HTTP** | **une `URLSession.dataTask` par ligne** | **oui — c'est la variable** |
| `getAllTasks` | une closure et un tableau par seconde | non |
| `environmentSnapshot()` | cinq lectures UIKit dans le bloc main déjà posté pour `lag` | non |
| observateurs Darwin | quatre enregistrements, événements aux seules transitions | non |
| `CADisplayLink` 60 Hz | inchangé depuis le ticket `11` | non |
| `Timer` 1 Hz | inchangé depuis le ticket `11` | non |

Tout le reste étant constant, **une pente qui change de régime aux frontières de segment ne peut venir que du beacon.**

## Protocole

Build **Release**, comme toute la série du ticket `11` — un relevé Debug avec Metro ne se compare pas à la pente qu'il faut expliquer.

**Question 2 — bras `MEM`, 45 min.** Trois segments de 15 min, beacon **coupé / rétabli / coupé**, basculés par un `DispatchSourceTimer` natif : revenir dans l'app fermerait la fenêtre (ticket `12`), donc rien ne peut être piloté à la main en cours de course. Verrouillage auto sur « Jamais », téléphone laissé tranquille — ce qui écarte aussi les suspensions de la question 1, qui pollueraient la pente. À 0,53 MB/min, un segment déplace la mémoire de 8 MB, très au-dessus de la dispersion observée au `11` (±3 MB).

Le compte de `dataTask` encore vivantes (`tasks=`) mesure le mécanisme au lieu de le déduire de la pente : si les tâches s'accumulent en arrière-plan faute de réseau, la conviction est directe, et non par corrélation.

| lecture | conclusion |
|---|---|
| pente plate en 0 et 2, ~0,5 MB/min en 1 | beacon convaincu, le `11` est amendé, rien à annoncer dans la spec |
| pente identique dans les trois | le beacon est hors de cause, 32 MB/h entre dans la spec comme limite |
| `tasks` qui monte sans redescendre | mécanisme de la fuite établi, indépendamment de la pente |

**Question 1 — bras `P`, ~20 min.** Une heure passive espérant que les gels se reproduisent n'aurait rien isolé. Cinq provocations de 3 min, une par condition candidate, chacune horodatée **par la machine** et non par l'opérateur :

1. écran éteint (bouton latéral),
2. écran rallumé mais device verrouillé — sépare *verrouillé* de *éteint*, que le `12` confondait sous « écran verrouillé »,
3. fenêtre PiP rangée contre le bord,
4. vidéo plein écran dans Safari par-dessus,
5. écran allumé, immobile — témoin négatif.

Instruments ajoutés, tous relevés à 1 Hz dans la ligne `s/` sauf les événements : `bright` (l'écran éteint la met à 0), `pdata`, `scene`, `bgrem` — une marge finie dirait que le process tient sur une assertion qui expire et non sur la fenêtre —, `frameAge`, `win`/`hid`/`wscene` sur la vue projetée, les rappels d'apparition du view controller PiP, et les notifications Darwin `hasBlankedScreen` / `lockcomplete` / `lockstate` / `displayStatus`, seul horodatage machine de l'extinction — UIKit n'en publie aucun.

Dépouillement : `tools/analyse-trace.js` sort désormais la pente par segment et la liste des épisodes `fps < 1` avec la condition relevée à leur ouverture.

## Relevé — trois courses, Release, iPhone 17 Pro Max / iOS 26.5.2 — 11 août 2026

Une seule exécution couvre les deux premières (lancement 10:27:43, `P` à média 78, `MEM` à média 1179) ; la troisième est un lancement à froid. Route A, mécanisme H, contenu à 1 Hz, aucune session touchée.

| course | durée | ticks perdus | gels |
|---|---|---|---|
| `P` — provocations | 852 s d'arrière-plan | 0 / 460 | **2**, de 175,2 s et 180,2 s |
| `MEM` — pente segmentée | 2 744 s d'arrière-plan | 0 / 2 746 | **0** |
| `T` — témoin, fenêtre fermée | 935 s au premier plan | — | 0 |

### Question 1 — c'est le verrou, et rien d'autre

Cinq provocations de 3 min, enchaînées sans jamais rentrer dans l'app. **Les deux verrouillées suspendent le processus. Les trois autres ne font rien** — fenêtre rangée contre le bord, vidéo plein écran dans Safari par-dessus, écran allumé immobile : aucun trou d'échantillonneur sur les neuf minutes cumulées, et la course `MEM` a ensuite tenu 45 min déverrouillée sans un seul épisode sans image.

**Le mécanisme est `backgroundTimeRemaining`, et c'est de l'API publique.** Il vaut l'infini tant que le device est déverrouillé — 551 échantillons — et **passe à une valeur finie qui décompte dans la seconde qui suit `springboard.lockcomplete`**, une vingtaine d'échantillons, tous à l'intérieur des deux fenêtres verrouillées. La suspension suit quand l'assertion expire. C'est l'instrument que le ticket réclamait, à la place de `isPictureInPictureSuspended` qui est resté à 0 de bout en bout, une fois de plus.

**La provocation 2 est celle qui paie, parce qu'elle sépare deux variables que le ticket `12` confondait sous « écran verrouillé ».** Écran rallumé mais device verrouillé : `bright=0,55` et **60,0 images par seconde jusqu'au dernier échantillon avant le gel**. Le processus a donc été suspendu alors que la fenêtre était rendue à pleine cadence.

**Ça corrige la lecture du ticket `11`.** « Les images accordées tombent à zéro d'abord, la suspension suit quelques secondes après » n'est vrai que sur la provocation 1, où l'écran s'éteint : `hasBlankedScreen` à média 85,9, `bright` à 0 et images à zéro à 87,0, assertion finie à 88,0. Les images qui tombent sont une **conséquence de l'écran éteint**, pas une étape du mécanisme — le palier intermédiaire du `11` (zéro image, process vivant) est simplement l'écran éteint avant l'expiration de l'assertion. La cause commune aux deux chemins est le verrou.

Reprise exacte au déverrouillage, 460 ticks sans un numéro sauté, ce qui reconduit l'observation du `11`.

### Question 2 — le beacon est partiellement coupable, et le PiP ne l'est pas du tout

Trois segments de quart d'heure dans la même course, beacon basculé par timer natif :

| segment | beacon | pente | `dataTask` en vol |
|---|---|---|---|
| 0 | coupé | **0,86 MB/min** | max 1 |
| 1 | actif | **1,12 MB/min** | max 2 |
| 2 | coupé | **0,85 MB/min** | max 1 |

Les deux segments sans beacon donnent 0,86 et 0,85 : la pente ne disparaît pas, elle perd un quart. **Le mécanisme soupçonné est écarté de face** — les tâches ne s'accumulent jamais au-delà de 2, l'écouteur du Mac ayant reçu les lignes jusqu'à la seconde exacte de la coupure du segment 1. Le beacon coûte ~0,26 MB/min parce qu'il travaille, pas parce qu'il fuit.

Le témoin `T` referme la question : **lancement à froid, app au premier plan, aucune fenêtre PiP ouverte, 0,92 MB/min** sur 696 échantillons (régime stable, t ≥ 240 s, beacon actif). La pente est là **sans PiP**, au même taux qu'avec. Comparée aux 0,85 du segment 2 — fenêtre ouverte, beacon coupé — elle est même légèrement supérieure.

**La dérive n'est pas une propriété du PiP. La spec n'a aucune limite mémoire à annoncer.** Les 32 MB/h du ticket `11` étaient ceux de la sonde, mesurés à travers une fenêtre PiP qui n'y était pour rien.

Deux chiffres à corriger au passage : la pente réelle est **0,85 MB/min et non 0,53** — le `11` moyennait sur un usage normal du téléphone dont 7 % de processus suspendu, qui aplatissait la mesure ; et le processus est monté de **13,4 MB au lancement à 187 MB en 66 min**, sans un palier, dans une seule exécution.

### Réserves

- **Ce qui fuit n'est pas identifié**, et ne le sera pas ici : c'est hors du chemin de la librairie, donc sans effet sur la spec. Mais c'est un **défaut du harnais** — 0,9 MB/min au repos, au premier plan, sans rien faire d'autre qu'un tick par seconde — et toute question mémoire future devra le réparer avant de mesurer quoi que ce soit.
- Un seul device, iOS 26.5.2, comme toute la carte.
- Les valeurs finies de `backgroundTimeRemaining` sont bruitées (4, 3, 2, 29, 28, 1, 25…) : iOS ré-accorde des assertions courtes. **Seul le passage fini / infini est exploitable**, pas la valeur.
- Les notifications Darwin ont servi d'horodatage de la condition. Elles ne sont pas documentées par Apple et n'ont pas à entrer dans la librairie : `backgroundTimeRemaining` suffit et il est public.

## Answer

**C'est le verrouillage du device qui suspend un PiP actif, et lui seul.** Écran éteint ou écran allumé, la fenêtre rendue à 60 images par seconde jusqu'à la dernière seconde : deux provocations verrouillées sur cinq, deux gels de 175 s et 180 s. Fenêtre rangée contre le bord, app plein écran par-dessus, écran allumé immobile — rien, ni sur les neuf minutes de provocations ni sur les 45 min déverrouillées de la course suivante. **La lib peut le signaler** : `backgroundTimeRemaining` vaut l'infini device déverrouillé et passe à une valeur finie dans la seconde qui suit le verrouillage, une dizaine de secondes avant la suspension — c'est de l'API publique, là où `isPictureInPictureSuspended` est resté à 0 pour la seconde campagne d'affilée. Reste à décider si la lib le paie et l'expose → ticket `15`.

**Ça corrige le `11` sur le mécanisme** : les images qui tombent à zéro ne sont pas une étape du gel, c'est l'écran qui s'éteint. Le palier « zéro image, process vivant » n'existe que sur ce chemin-là ; la cause commune est le verrou.

**Et la dérive mémoire ne vient pas du PiP.** Le beacon en portait un quart — 1,12 MB/min contre 0,85 et 0,86 dans les deux segments où il est coupé, sans jamais plus de deux tâches en vol — mais le témoin tranche : **0,92 MB/min au premier plan, fenêtre fermée, aucun PiP ouvert**. La pente est celle de la sonde, pas de la fenêtre. **La spec n'a pas de limite mémoire à annoncer**, et les 32 MB/h du ticket `11` sortent de la carte. Ce qui fuit reste inconnu — c'est un défaut du harnais à réparer avant toute mesure mémoire future, pas une question de la librairie.

Traces : `/tmp/pip-trace/trace-t13-{P,MEM,T}.log`, dépouillement par `tools/analyse-trace.js`.
