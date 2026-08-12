# Coût, fluidité et tenue du PiP en conditions réelles

Type: task
Status: resolved
Blocked by: 05

## Question

Le spike `05` a prouvé la route et le mécanisme, mais toutes ses mesures ont été prises dans le même régime : un compteur à 1 Hz, en Debug, sur un device, pendant quelques minutes. Ce ticket prend les mesures qui manquent — celles qui ne changent plus la route, mais que la spec doit énoncer comme limites.

Les questions du périmètre du `05` restées sans réponse, plus les réserves accumulées :

1. **Coût CPU et batterie.** Un compteur à 1 Hz n'est pas le régime d'une UI qui bouge. Mesurer à 1 Hz puis à 60 fps, et dire ce que ça coûte pendant que la fenêtre est ouverte en arrière-plan.
2. **Fluidité réelle.** À quelle fréquence la fenêtre PiP se redessine-t-elle vraiment ? Rien ne dit qu'elle suit un rendu à 60 fps — le PiP d'iOS est fait pour de la vidéo, pas pour une couche UIKit arbitraire.
3. **Tenue en durée.** Le plus long relevé est de 24 min 25 s. Rien ne dit ce qui se passe à l'heure, ni sous pression mémoire.
4. **Build Release.** Tous les relevés sont en Debug, Metro connecté. L'écart compte particulièrement pour le mécanisme : si le blocage du bras R+ est bien une assertion `RCTAssert`, elle est compilée hors du binaire en Release, et le démontage passerait alors **en corrompant silencieusement l'arbre** — pire qu'un blocage franc. À vérifier même si le bras H rend le cas théorique.
5. **Régression FaceTime**, point 6 du périmètre du `05`, jamais testé : démarrer un appel FaceTime depuis une autre app et regarder si le contenu PiP disparaît ([forum 792440](https://developer.apple.com/forums/thread/792440)).
6. **Un device, un OS.** iPhone 17 Pro Max, iOS 26.5.2. Élargir si l'occasion se présente.

**Garde-fou de méthode, payé deux fois.** Le harnais poste ses balises en HTTP sur le LAN : quitter le Wi-Fi arrête la trace net et **imite parfaitement un blocage** — les deux flux cessent à la même seconde, exactement la signature d'un plantage. C'est ce qui a clos le bras H. Même famille que la mesure censurée par la fin du média au ticket `09`. Avant toute nouvelle série : borner la mesure au domaine de validité du canal, ou faire porter les balises par un canal qui survit au changement de réseau.

Ce que le ticket doit répondre : les limites chiffrées que la spec annoncera à l'utilisateur de la lib, et le verdict Release sur le mécanisme.

## Garde-fous de méthode posés avant la série

Trois, dont deux réclamés par la question :

1. **La trace est un fichier sur le device** (`Documents/trace.log`, écrit par `FileHandle` avec `synchronize()` à chaque ligne), tirée par `xcrun devicectl device copy from --domain-type appDataContainer`. Elle survit à la perte du Wi-Fi et à une app bloquée. Le beacon HTTP est rétrogradé au rang de vue en direct. Six relevés ont été tirés à chaud pendant la course d'une heure sans toucher au téléphone.
2. **Les marqueurs JS passent par le même fichier** (`PipProbe.mark`) : un événement JS ne disparaît plus exactement quand le réseau lâche.
3. **Toute la série est en Release**, `main.jsbundle` embarqué, sans Metro, `UIBackgroundModes` vérifié absent de l'`Info.plist` construit. Le point 4 n'est donc pas une passe séparée — c'est la configuration de base de tous les relevés ci-dessous.

Et un quatrième, payé *pendant* la série : l'échantillonneur natif était porté par un `Timer` du run loop principal. Au premier passage du bras M60 il a été affamé par la saturation qu'il devait précisément mesurer, et s'est tu en laissant une trace d'apparence normale — un faux négatif parfait. Il vit désormais sur un `DispatchSourceTimer` et sa propre queue, avec une mesure explicite du lag du thread principal. **Un instrument posé sur le thread principal ne peut pas mesurer la saturation du thread principal.**

## Relevé — série complète, Release, iPhone 17 Pro Max / iOS 26.5.2 — 5 août 2026

Tous les bras : route A (`AVPictureInPictureVideoCallViewController`), aucun mode d'arrière-plan, aucune session audio activée, aucun son. Mécanisme H sauf mention contraire. CPU = temps CPU cumulé du process (`TASK_THREAD_TIMES_INFO` + `TASK_BASIC_INFO`) divisé par le temps de montre — pas un pourcentage instantané. « ticks perdus » = numéros sautés dans un compteur natif à 1 Hz.

| bras | régime | arrière-plan | CPU | ticks perdus | mémoire |
|---|---|---|---|---|---|
| référence | premier plan, **fenêtre fermée** | — | 3,9 % | — | — |
| **M1** | contenu à 1 Hz | 278 s | 4,1 % | 0 / 280 | — |
| **M60N** | natif à 60 fps, JS au repos | 152 s | **2,5 %** | 0 / 155 | 32,9 → 35,1 MB |
| **M60** | natif à 60 fps + boucle `rAF` | 159 s | **87,4 %** | 0 / 79 | batterie 55 → 50 % |
| **R+** | mécanisme *children* + churn 5 s | 151 s | 1,9 % | 0 / 154 | — |
| **FT** | 1 Hz + appel FaceTime + apps lourdes | 301 s | 2,0 % | 0 / 306 | 32,7 → 45,8 MB |
| **heure** | 1 Hz, usage normal du téléphone | **3 645 s** | 1,8 % | **0 / 3 398** | 28,6 → 57,4 MB |

Images accordées, comptées par `CADisplayLink` : médiane **60,0** sur chacun des bras, sur plusieurs milliers d'échantillons. Confirmé à l'œil par un balayage natif traversant la fenêtre en une seconde — filet continu, pas une succession de sauts. État thermique `nominal` sur les 3 412 échantillons de l'heure, sans une seule excursion.

### Point 1 — coût CPU et batterie

**Une fenêtre PiP ouverte en arrière-plan coûte environ 2 % de CPU, quel que soit le régime de son contenu.** Entre 1 Hz et 60 fps l'écart est dans le bruit — 2,5 % contre 1,8-4,1 % selon les passes. C'est *moins* que la même app au repos au premier plan, fenêtre fermée (3,9 %), la composition partant au compositeur système.

**Les 87,4 % du bras M60 ne sont pas le prix du 60 fps.** `requestAnimationFrame` n'est pas cadencé sur le vsync quand l'app est en arrière-plan : il reboucle aussi vite que le thread JS le permet — **~119 000 tours/s mesurés**. Le bras M60N isole le chiffre honnête en gardant le rendu natif à 60 fps et en coupant la boucle rAF : 2,5 %. La différence est entièrement une pathologie de la boucle d'animation JS, pas un coût du PiP. C'est une contrainte que la lib devra documenter et probablement neutraliser.

Batterie : plate sur tous les bras courts sauf M60 (55 → 50 % en 159 s, cohérent avec les 87 % de CPU). Sur l'heure, 50 → 45 %, mais l'écran est resté allumé et le téléphone utilisé normalement — **le chiffre est inexploitable** et n'entre pas dans la spec.

### Point 2 — fluidité réelle

**iOS accorde le plein 60 Hz à la fenêtre, en arrière-plan, sans throttling.** Médiane 60,0 sur tous les bras, minimum ponctuel à 43-50, maximum jusqu'à 66. La réserve du ticket — « le PiP d'iOS est fait pour de la vidéo, rien ne dit qu'il suit un rendu à 60 fps » — est levée : une couche UIKit arbitraire y est recomposée à la cadence d'écran.

### Point 3 — tenue en durée

**60 min 45 s de fenêtre ouverte en arrière-plan, contre 24 min 25 s au record précédent. 3 398 ticks natifs, aucun numéro sauté. Aucune mort de process, aucune fermeture de fenêtre, `nominal` du début à la fin.**

La pression mémoire ne fait rien : ouvrir Photos, Safari, Plans en 3D et l'appareil photo à la suite pendant que la fenêtre tourne n'a coûté ni un tick ni un échantillon.

Mais l'heure a produit deux faits que la spec doit porter, et qui n'étaient pas dans le périmètre du ticket.

**a) Le processus peut être suspendu, fenêtre ouverte, et reprendre.** Quatre gels sur l'heure : 107 s, 65 s, 8 s, 74 s — **254 s au total, 7 % de la course**, tous groupés sur une fenêtre de treize minutes suivie de quarante minutes sans incident. Pendant un gel, tout se tait à la même milliseconde — compteur natif, compteur JS, échantillonneur sur sa propre queue — et le CPU cumulé avance de **0,01 s en 107 s**. Ce n'est pas un ralentissement, c'est un arrêt du process.

Et il repart exactement où il s'était arrêté : `tick/285` → `tick/286`, `jstick/297` → `jstick/298`, aucun numéro sauté. Dans la fenêtre, le compteur est resté **figé sur la même valeur pendant presque deux minutes**, puis a repris sa marche. Pas de crash, pas de fenêtre fermée : du contenu mort à l'écran, puis vivant à nouveau.

La séquence est constante et lisible dans la trace : **les images accordées tombent à zéro d'abord, la suspension suit quelques secondes après.** À 21:17:01 le compteur d'images s'éteint, à 21:17:09 le process se tait. Il existe donc un palier intermédiaire — zéro image accordée, process bien vivant, JS qui tourne à 1,5 % de CPU — avant la suspension franche.

**Ça qualifie l'acquis principal du ticket `05`**, celui qui a falsifié le `02` : « un PiP actif maintient à lui seul le processus **et** le thread JS vivants ». Ce n'est pas falsifié — rien n'a été tué, tout est reparti intact — mais ce n'est pas une garantie. Elle tient tant que la fenêtre est **effectivement rendue**.

**b) La mémoire monte, linéairement, sans palier.**

```
 0-10 min : moy 31,6 MB   (min 25,0  max 34,2)
10-20 min : moy 36,4      (34,2  38,5)
20-30 min : moy 41,3      (38,5  43,8)
30-40 min : moy 45,9      (43,8  48,2)
40-50 min : moy 50,4      (48,2  52,5)
50-60 min : moy 54,7      (52,5  57,0)
60-70 min : moy 57,2      (57,0  57,4)
```

Le minimum de chaque tranche est au-dessus du maximum de la précédente : ce n'est pas de la dispersion, c'est une pente — **+0,53 MB/min, soit 32 MB/h**, sans inflexion sur soixante et une minutes.

**Son attribution n'est pas établie, et le premier suspect est le harnais lui-même.** Chaque ligne de trace ouvre un `URLSession.dataTask` vers le beacon HTTP — environ trois par seconde, près de onze mille tâches sur l'heure. C'est exactement la forme d'une fuite linéaire proportionnelle au temps. Le canal de mesure fait grossir ce qu'il mesure : même famille d'erreur que l'échantillonneur affamé, vue avant de conclure cette fois. Trancher exige un rebuild sans beacon et une seconde heure → ticket `13`.

### Point 4 — verdict Release sur le mécanisme

**Le bras R+ ne plante pas en Release. Il se vide en silence.**

30 mutations structurelles à 5 s d'intervalle, dont **8 démontages d'un enfant reparenté** — la mutation exacte qui tuait le Debug à la première ou deuxième occurrence, 3 fois sur 3. Aucun crash, 154 ticks sur 154, 1,9 % de CPU, app vivante au retour. La prédiction tirée de la source tient : `RCTAssert` est compilé hors du binaire (`ENABLE_NS_ASSERTIONS = NO`), et la ligne suivante de `RCTViewComponentView.mm` est un `[childComponentView removeFromSuperview]` qui retire l'enfant de sa superview **réelle**, pas de celle que React croit.

**Donc la crainte du ticket — « le démontage passerait en corrompant silencieusement l'arbre » — est écartée : il n'y a pas de corruption.** Mais le mode de défaillance qu'il y a à la place est aussi disqualifiant, et il n'avait pas été anticipé. Le mécanisme *children* ne reparente **qu'une fois, au démarrage** ; toutes les mutations suivantes atterrissent dans la vue d'origine restée dans l'app, jamais dans la fenêtre. Et le premier démontage arrache définitivement l'enfant de la fenêtre PiP, sans que rien ne l'y remette. Observation opérateur : la fenêtre **ne change pas d'aspect** pendant les 30 mutations.

Autrement dit : en Debug le mécanisme *children* meurt bruyamment, en Release il rend un contenu figé puis vide, sans une ligne de log. **Le choix du mécanisme H n'est pas une question de propreté — c'est le seul qui rende du contenu vivant.** La conclusion du ticket `05` est renforcée, par une voie qu'il n'avait pas prévue.

### Point 5 — régression FaceTime

**Aucune régression.** Appel FaceTime entrant reçu depuis un Mac pendant que la fenêtre tournait : elle reste active pendant la sonnerie, se range sur le côté à la prise d'appel, revient d'elle-même au raccroché. 306 ticks sur 306 sur toute la séquence. Le [fil 792440](https://developer.apple.com/forums/thread/792440) ne se reproduit pas dans cette configuration.

### Point 6 — un device, un OS

**Non élargi.** iPhone 17 Pro Max, iOS 26.5.2, un seul exemplaire. Tous les chiffres de ce ticket sont des observations datées sur un device, comme le contrat `06` l'a déjà arrêté — pas des engagements.

### Réserves

- **Le déclencheur des suspensions n'est pas identifié.** La trace donne la séquence (images à zéro, puis gel) mais pas la cause : écran verrouillé, fenêtre rangée contre le bord, app en plein écran par-dessus ? Le harnais ne loggue pas l'état de la fenêtre. `isPictureInPictureSuspended` — relevé au ticket `07` comme « quatrième état jamais instruit » — est l'instrument exact qui manque. → ticket `13`.
- **La dérive mémoire n'est pas attribuée** (voir 3b). → ticket `13`.
- Le régime « 60 fps » testé est un balayage d'une `UIView` par `CADisplayLink`, pas un arbre React Native qui se recompose à 60 fps. Le coût d'un vrai rendu RN soutenu reste non mesuré — mais il est borné par le haut par le bras M60, et le bras M60N dit que la fenêtre elle-même n'y est pour rien.
- La batterie n'a de mesure exploitable que sur des fenêtres de quelques minutes. Aucun chiffre de consommation à l'heure.
- L'observation « la fenêtre ne change pas d'aspect » du bras R+ est un constat opérateur, non recoupé par une capture.

## Answer

**Les limites sont chiffrées, et aucune n'invalide la route.** Une fenêtre PiP ouverte en arrière-plan coûte **~2 % de CPU** — moins que l'app au repos au premier plan — et iOS lui accorde le **plein 60 Hz**, sans throttling, pour une couche UIKit arbitraire. Elle a tenu **1 h 00 min 45 s** sans perdre un seul tick sur 3 398, `nominal` de bout en bout, indifférente à la pression mémoire et sans régression FaceTime. Le régime du contenu — 1 Hz ou 60 fps — ne change rien au coût.

**Le seul chiffre spectaculaire est un artefact et ne doit pas entrer dans la spec** : les 87 % de CPU du bras à 60 fps sont ceux de `requestAnimationFrame`, qui reboucle à ~119 000 tours/s dès que l'app passe en arrière-plan faute de vsync. C'est une pathologie de la boucle d'animation JS que la lib devra documenter, pas un coût du PiP.

**Verdict Release sur le mécanisme : la crainte du ticket est écartée, mais pas au bénéfice du mécanisme *children*.** Il ne corrompt pas l'arbre — les assertions sont compilées hors du binaire et le démontage retire l'enfant de sa superview réelle — il ne plante pas non plus après 30 mutations dont 8 démontages. Il **se vide en silence** : reparentage unique au démarrage, mutations suivantes envoyées dans la vue d'origine, premier démontage définitif. Le mécanisme H n'est donc pas une préférence de propreté, c'est le seul qui rende du contenu vivant.

**Et l'heure a produit ce que les quelques minutes ne pouvaient pas voir : la garantie de vivacité du ticket `05` est conditionnelle.** Le processus a été suspendu quatre fois, 254 s au total, fenêtre ouverte — figeant le contenu à l'écran — puis a repris exactement où il s'était arrêté, sans un numéro sauté. « Un PiP actif maintient le processus et le thread JS vivants » devient : **tant que la fenêtre est effectivement rendue**. La trace montre l'ordre — les images tombent à zéro d'abord, le gel suit quelques secondes après — et un palier intermédiaire où le rendu s'arrête sans que le process s'endorme. La spec doit annoncer que le contenu peut geler et reprendre, jamais qu'il est continu.

Reste une dérive mémoire linéaire de **0,53 MB/min sans palier**, non attribuée, dont le premier suspect est le beacon HTTP du harnais lui-même — onze mille `URLSession.dataTask` sur l'heure. Les deux inconnues — ce qui suspend, d'où vient la pente — se résolvent par la même expérience : un harnais instrumenté sur `isPictureInPictureSuspended`, débarrassé de son beacon, et une seconde heure. → ticket `13`.

Harnais : [`experiments/video-pip-probe`](../../../experiments/video-pip-probe), traces sous `/tmp/pip-trace/`, dépouillement par `tools/analyse-trace.js`.
