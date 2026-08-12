# Spike de faisabilité : une vue React Native vivante en PiP, sur device

Type: prototype
Status: resolved
Blocked by: 01, 02, 03, 09

## Question

La preuve technique qui fait tenir ou tomber toute la carte. Objectif : afficher un composant React Native **qui bouge** dans la fenêtre PiP d'iOS, sur un iPhone réel, et le voir continuer de bouger une fois l'app en arrière-plan.

Prototype jetable, pas un embryon de v1 : le plus court chemin vers la réponse.

Périmètre :

1. Scaffolder un module Expo local via `create-expo-module` (skill `expo-module`), avec une app exemple et un dev client.
2. Écrire le config plugin qui pose le background mode requis dans l'`Info.plist` (skill `expo-module`, `references/config-plugin.md`).
3. **Test décisif, à faire en tout premier — sans React Native du tout.** Un `UILabel` en Swift pur, qui s'incrémente sur un `Timer`, ajouté en subview de `AVPictureInPictureVideoCallViewController.view` en route A. Objectif : isoler la seule variable qui compte — *une `UIView` UIKit ordinaire s'affiche-t-elle dans la fenêtre PiP ?* Le ticket `01` a établi qu'Apple oriente vers `AVSampleBufferDisplayLayer` / `AVCaptureVideoPreviewLayer` / `MTKView`, sans jamais interdire le reste, et que des développeurs y affichaient de l'UIKit ordinaire jusqu'à iOS 17. Non tranchable sur pièces.
   - **S'affiche et vit** → toute la librairie devient simple, on poursuit en route A.
   - **Blanc ou figé** → route A morte pour l'UI arbitraire ; bascule sur la rastérisation en route B (`CVPixelBuffer` / `CMSampleBuffer`), à coût très supérieur. Ne pas tenter l'injection par API privée : écartée en `01`.
4. Seulement si (3) réussit : brancher React Native, en exposant une vue native et un `AsyncFunction` de démarrage du PiP.
5. Contenu de test RN : un composant trivial mais **indiscutablement animé** — un compteur qui s'incrémente chaque seconde. S'il se fige, on le voit immédiatement.
6. Faire tourner sur device physique, passer en arrière-plan, observer. Vérifier au passage la régression rapportée sur iOS 18 : démarrer un appel FaceTime depuis une autre app et regarder si le contenu PiP disparaît.
7. **Test de la session audio, ajouté par le ticket `04`.** Un ingénieur DTS d'Apple établit que le mode `audio` maintient l'app éveillée « while your audio session is active », et que le silence prolongé déclenche une interruption dont le système ne revient pas. Le contenu vivant en arrière-plan dépendrait donc d'une émission sonore continue. Décliner le test en trois variantes, dans cet ordre : **(a)** aucune session audio configurée, **(b)** session active jouant un fichier silencieux en boucle, **(c)** session active jouant un son réellement audible. Mesurer combien de temps le contenu reste vivant dans chaque cas. L'écart entre (b) et (c) est le point décisif : si (b) suffit, le contrat de la lib se desserre — mais l'audio silencieux est précisément le motif de rejet documenté au ticket `04`, donc un (b) qui marche techniquement reste un risque de revue. Noter aussi le choix de catégorie de session, mixable contre Now Playing : les deux sont incompatibles et l'arbitrage engage l'app hôte.

Ce que le ticket doit répondre :

- Le contenu apparaît-il dans le PiP ? Reste-t-il vivant en arrière-plan, et à quelle condition de session audio ?
- Quelle fluidité, quel coût CPU et batterie ?
- Le simulateur suffit-il, ou le device est-il obligatoire ?
- Quels pièges d'intégration Expo (New Architecture, autolinking, podspec) ?

Si la route retenue échoue, documenter l'échec précisément et rouvrir l'arbitrage A / B — c'est un résultat valide, pas un échec de ticket.

Lier le prototype comme asset de ce ticket.

## Amendement du ticket `03` — le spike raccourcit et son premier test change

**Le point 3 n'est plus le test décisif.** Le ticket `03` a établi, sur du code en production plutôt que sur un fil de forum, qu'une `UIView` ordinaire **s'affiche bien** dans `AVPictureInPictureVideoCallViewController` : `react-native-webrtc` y verse les enfants React Native tels quels via `insertReactSubview:` → `insertFallbackView:`, pour 322 000 téléchargements/semaine, et deux tiers s'en servent en n'en rapportant que des soucis de mise en page ([#1673](https://github.com/react-native-webrtc/react-native-webrtc/issues/1673), [#1675](https://github.com/react-native-webrtc/react-native-webrtc/issues/1675)). Garder le point 3 comme **échauffement de cinq minutes**, pas comme la question.

**Le vrai test décisif est la seconde moitié, restée entière** : ce `UILabel` **continue-t-il de s'incrémenter une fois l'app en arrière-plan** ? Personne, dans tout ce que `03` a lu, n'a démontré une vue UIKit qui s'anime en arrière-plan. Fusionner ce test avec les trois variantes de session audio du point 7 — c'est la même expérience.

**Il y a une implémentation de référence à transposer plutôt qu'à concevoir.** [`PIPController.m`](https://github.com/react-native-webrtc/react-native-webrtc/blob/master/ios/RCTWebRTC/PIPController.m) fait 234 lignes et couvre la route A complète : content source, délégué, `preferredContentSize`, observation KVO de `pictureInPictureActive`, arrêt au retour en avant-plan. Le lire avant d'écrire quoi que ce soit.

**Trois contraintes connues d'avance, à ne plus découvrir sur device :**

- **Le simulateur ne fait pas de PiP** — device physique obligatoire (`UIPiPView`, énoncé noir sur blanc). La question 3 de la liste ci-dessus est donc déjà répondue.
- **Le sous-arbre RN perd son contexte de layout Yoga** dans le view controller PiP : les dimensions relatives ne résolvent plus, il faut des valeurs numériques explicites (#1673). À vérifier au passage et à verser au ticket `07`.
- **Un seul PiP à la fois sur tout le système** — confirmé par la doc `expo-video` et par `GlobalRefresh-PiP`.

**Réserve à tester si l'on touche à Metal :** un développeur affirme que `CAMetalLayer` ne rend pas en arrière-plan, contrairement à `AVSampleBufferDisplayLayer`. Constat empirique crédible, mais **la source Apple qu'il invoque ne dit pas cela** (vérifié en `03`). À traiter comme une hypothèse à tester, pas comme un fait — elle conditionne toute variante Skia ou Metal.

## Relevé — route A, bras N — 5 août 2026

iPhone 17 Pro Max, iOS 26.5.2, build Debug. Module Expo local `modules/pip-probe`, `AVPictureInPictureVideoCallViewController` + `AVPictureInPictureController.ContentSource(activeVideoCallSourceView:contentViewController:)`, transposé de `PIPController.m`. Contenu : un `UILabel` en Swift pur, incrémenté par un `Timer` à 1 Hz, contraint aux quatre bords du contrôleur. **Aucun React Native dans la fenêtre, aucune session audio touchée par nous.**

```
12:00:00  /session/untouched/cat=Playback,opts=1,other=false
12:00:00  /start/requested/activateSession=false
12:00:03  /delegate/didStart
          1368 ticks, numérotés 1 à 1368 — aucun manquant
          1367,0 s d'arrière-plan continu, écart maximum entre deux ticks : 1,37 s
```

Observations device, en parallèle : **le chiffre avance de seconde en seconde dans la fenêtre PiP**, vu à l'œil en plein arrière-plan ; **la musique d'une autre app continue** ; **Now Playing reste sur l'app de musique**, pas sur la sonde.

### Ce que ça établit

- **Une `UIView` UIKit ordinaire s'affiche dans la fenêtre PiP, et elle s'y anime en arrière-plan.** Les deux moitiés de la question ouverte n°1 du ticket `01` sont fermées, sur notre propre code et non plus par procuration via `react-native-webrtc`. **Route A retenue. La rastérisation de la route B n'a pas à être écrite.**
- **Le processus n'est pas suspendu — 22 min 47 s sans une seconde manquée.** Le mur du ticket `02` ne s'applique pas au processus qui alimente un PiP actif. Aucun `dispatch` de rattrapage ne peut produire 1368 numéros consécutifs à 1 Hz : un `Timer` sur un run loop gelé ne rattrape pas, il saute.
- **L'amendement du ticket `04` est falsifié, cette fois sur la route qui compte et avec le contrôle qui manquait au ticket `09`.** Nous n'appelons jamais `setActive(true)`, aucun son n'est émis, et le processus vit près de vingt-trois minutes.
- **AVKit ne s'approprie pas la session sur ce chemin.** C'est l'écart le plus important avec le relevé `09` : sur `AVPlayerViewController`, AVKit coupait la musique et prenait Now Playing. Ici, ni l'un ni l'autre. **Le comportement d'AVKit dépend donc du type de contrôleur PiP**, et le `AVPictureInPictureVideoCallViewController` de la route A est le bon côté de cet écart.
- **Le risque App Review 2.5.4 s'effondre sur cette route.** Le motif documenté au ticket `04` — déclarer `audio` sans produire de son, en prenant Now Playing et en coupant l'audio de l'utilisateur — ne décrit tout simplement pas ce qui se passe ici. La sonde ne touche à rien de ce qui appartient à l'utilisateur.

### Réserves

1. **`isActive` n'est pas lisible.** `AVAudioSession` n'expose pas d'accesseur public. « Musique maintenue + Now Playing intact » prouve qu'aucune session **interruptrice** n'est en jeu — mais une session activée en `.mixWithOthers` produirait la même observation. Ce qui est établi est donc : *aucune session n'a été activée par nous, et rien de ce qui appartient à l'app hôte n'a été perturbé*. C'est ce qui compte pour le contrat `06`, et c'est plus faible que « aucune session active ». Distinction à porter au ticket `10`.
2. **`UIBackgroundModes: ["audio"]` est déclaré dans ce build**, posé par le config plugin d'`expo-video`. Le relevé ne dit pas s'il est **nécessaire**. C'est maintenant la question la plus rentable de toute la carte : sans ce mode, le contrat envers l'app hôte du ticket `06` devient vide et la lib n'exige plus rien de personne. **Expérience suivante : retirer `UIBackgroundModes` de l'`Info.plist` et rejouer le bras N à l'identique.**
3. **La catégorie n'était pas vierge** : `cat=Playback,opts=1` (`.mixWithOthers`) avant qu'on touche à quoi que ce soit, posée par `expo-video` à la seule création du lecteur, sans lecture. Le bras N est donc « catégorie posée par un tiers, jamais activée », pas « aucune session ». Représentatif d'une app réelle, mais à refaire au propre dans un harnais sans `expo-video`.
4. **Un seul device, un seul OS, une seule durée.** 22 minutes ne disent rien de ce qui se passe à l'heure, ni sous pression mémoire.
5. **Le contenu testé est un `UILabel` animé par `Timer`, pas React Native.** Le point 4 du périmètre de ce ticket — brancher RN dans la fenêtre — reste entier, et c'est là que le thread JS suspendu du ticket `02` redevient le sujet.

### Pièges d'intégration Expo rencontrés — à verser à la spec

- **`expo run:ios` ne relance pas `pod install` quand on ajoute un module local.** Aucune dépendance du `package.json` ne bouge, donc l'autolinking ne voit jamais `modules/<nom>` : le build réussit, et l'app lève `Cannot find native module` à l'exécution. Il faut lancer `pod install` à la main après `create-expo-module --local`. Piège coûteux parce qu'il ne produit aucune erreur de compilation.
- **Xcode 16 place le code applicatif dans `<app>.debug.dylib`**, pas dans l'exécutable principal (89 Ko). Vérifier la présence d'un symbole avec `nm` sur le binaire principal donne un faux négatif.
- **`AVPictureInPictureControllerContentSource` s'importe en Swift sous `AVPictureInPictureController.ContentSource`.** La transposition littérale depuis l'Obj-C de `PIPController.m` ne compile pas.
- **`startPictureInPicture()` depuis le premier plan ne déclenche rien** avec un contenu `VideoCall` : `isPictureInPicturePossible` est vrai, l'appel passe, aucun `didStart` n'arrive. La fenêtre s'ouvre au passage en arrière-plan, via `canStartPictureInPictureAutomaticallyFromInline`.
- **Bug du harnais, à corriger avant la prochaine passe** : `start` n'arrête pas le contrôleur précédent, donc deux pressions successives empilent deux `Timer` sur le même beacon. Contourné jusqu'ici par un cold launch entre chaque bras.

## Relevé — route A, bras N, **sans aucun mode d'arrière-plan** — 5 août 2026

Lève la réserve n°2 du relevé précédent. `UIBackgroundModes` retiré de l'`Info.plist` (`PlistBuddy -c "Delete :UIBackgroundModes"`, directement dans `ios/`, le projet n'étant pas régénéré par `prebuild`), **absence vérifiée dans l'`Info.plist` du bundle installé** et non dans le source. Passe identique par ailleurs.

```
12:27:13  /session/untouched/cat=Playback,opts=1,other=false
12:27:13  /start/requested/activateSession=false
12:27:15  /delegate/didStart
          410 ticks, numérotés 1 à 410 — aucun manquant
          409,0 s d'arrière-plan continu, écart maximum : 1,13 s
```

Observation device : **le chiffre continue d'avancer dans la fenêtre PiP**, en plein arrière-plan.

### Ce que ça établit

**Un PiP actif suffit à lui seul à maintenir le processus vivant.** Aucun mode d'arrière-plan déclaré, aucune session audio activée, aucun son émis, rien de pris à l'utilisateur — et le processus tourne près de sept minutes sans manquer une seconde, avec une fenêtre qui se redessine réellement.

Conséquences en cascade sur la carte :

- **Le contrat lib ↔ app hôte du ticket `06` tombe à zéro.** Toute la carte tenait pour acquis, depuis le ticket `02`, que la lib exigerait de l'app hôte un background mode déclaré *et la justification à porter devant App Review* — présenté comme « le seul point non automatisable ». Il n'y a rien à déclarer. La lib n'exige rien de personne.
- **Le ticket `10` perd son objet principal.** Son arbitrage central — la lib pose-t-elle une session audio, au risque du motif de rejet 2.5.4, ou délègue-t-elle et ne marche pas toute seule ? — était un dilemme entre deux mauvaises options. La bonne réponse est la troisième : **ne toucher à aucune session**. Ce que fait déjà `PIPController.m`, qui n'appelle jamais `AVAudioSession` — ce qui n'était pas un oubli mais la bonne architecture.
- **La cible v1 n'est plus « les apps ayant déjà une justification `audio` »** (recommandation du ticket `04`). C'est n'importe quelle app.

### Réserves

1. **409 s, pas une heure.** Rien ne dit ce qui se passe sous pression mémoire ou après un temps long. À rejouer en durée avant de figer la spec.
2. **Build Debug, Metro connecté par le réseau.** Aucun débogueur n'était attaché — lancement par `devicectl` sans `--console` — mais la mesure n'a pas été refaite en Release.
3. **La réserve n°5 du relevé précédent est intacte et devient la seule qui compte** : le contenu testé est un `UILabel` animé par un `Timer` **natif**. Le processus vit, mais le thread JS de React Native est un sujet distinct, et c'est là que le ticket `02` reprend toute sa force. **Point 4 du périmètre de ce ticket, désormais le seul obstacle restant.**

## Relevé — route A, bras R, **contenu React Native dans la fenêtre** — 5 août 2026

Lève la réserve n°3 ci-dessus, la dernière. Mêmes conditions que le relevé précédent : `UIBackgroundModes` absent de l'`Info.plist` du bundle installé, aucune session audio activée par nous. Ajout : le sous-arbre React Native est reversé dans `AVPictureInPictureVideoCallViewController.view`, comme `insertFallbackView:` dans `PIPController.m`. La fenêtre porte deux compteurs — un `UILabel` natif incrémenté par `Timer` en haut, un `<Text>` React Native piloté par un `setInterval` JS en bas. Le bug de harnais du relevé précédent est corrigé et vérifié au log : `start` arrête bien le contrôleur en cours (`/stop/tick=297`) avant d'en créer un autre.

```
12:58:39  /stop/tick=297                       (fin du bras N précédent)
12:58:39  /rn/reparented/1
12:58:39  /session/untouched/cat=Playback,opts=1,other=false
12:58:39  /start/requested/activateSession=false
12:58:40  /delegate/didStart
12:58:41  /background
          natif : 626 ticks, numérotés 1 à 626 — aucun manquant, écart max 1,25 s
          JS    : 954 ticks consécutifs        — aucun manquant, écart max 1,13 s
          625 s d'arrière-plan continu
```

Le flux JS court depuis 12:53:10 et couvre 954 s sans un trou : il traverse deux passages en arrière-plan, un retour au premier plan et un redémarrage complet du contrôleur PiP.

Observation device : **les deux compteurs avancent dans la fenêtre PiP**, vus à l'œil en plein arrière-plan.

### Ce que ça établit

- **Le point 4 du périmètre est répondu, et c'est la destination technique de la carte.** Un sous-arbre React Native s'affiche dans la fenêtre PiP et **s'y met à jour** en arrière-plan, sans mode d'arrière-plan déclaré, sans session audio activée, sans rien prendre à l'utilisateur.
- **Le thread JS n'est pas suspendu.** Un `setInterval` sur un run loop gelé ne rattrape pas, il saute : 954 numéros consécutifs à 1 Hz avec un écart maximum de 1,13 s excluent tout rattrapage, exactement comme le `Timer` natif au bras N.
- **Le ticket `02` est falsifié pour le thread JS, pas seulement pour le processus.** Sa conclusion — « 5 secondes puis suspension, aucune échappatoire RN » — décrit une app React Native ordinaire ; elle ne vaut pas quand un PiP est actif. C'était la dernière hypothèse de la carte encore debout contre la destination.
- **La réserve de durée recule sans disparaître.** Le bras N a fini à `didStop/tick=1467` — 24 min 25 s d'arrière-plan continu, zéro manquant, contre 409 s au relevé précédent. Le bras R en est à 10 min 25 s. Toujours pas une heure.

### Réserves

1. **Le reparentage est sauvage.** Les vues déplacées appartiennent toujours au moteur de montage de React Native, qui les croit sous leur parent d'origine. Aucun re-render structurel — ajout, retrait ou remontage d'un enfant — n'a été tenté pendant que la fenêtre était ouverte. C'est le risque de crash n°1 d'une vraie lib et ça conditionne la forme de l'API. **À verser au ticket `07`.** *Tranchée par le relevé du bras R+ ci-dessous, dans le sens défavorable.*
2. **Un seul enfant, dimensions en dur.** `rn/reparented/1`, frame forcée à 200×100 côté Swift : la perte du contexte Yoga rapportée en #1673 n'est pas testée, elle est contournée.
3. **Build Debug, Metro connecté.** Inchangé, toujours pas rejoué en Release.
4. **Rien de mesuré sur le coût.** Les questions « quelle fluidité, quel coût CPU et batterie » du périmètre restent entières — et un compteur à 1 Hz n'est pas le régime d'une UI à 60 fps.
5. **Un device, un OS.** iPhone 17 Pro Max, iOS 26.5.2. La régression FaceTime du point 6 du périmètre n'a pas été testée.

## Relevé — bras R+, re-render structurel d'un sous-arbre reparenté — 5 août 2026

Tranche la réserve n°1 ci-dessus. Le bras R, plus un `setInterval` JS qui fait tourner la structure des enfants toutes les 5 s : `A` → `A+B` → `B seul` (A démonté alors qu'il vit dans la fenêtre PiP) → `A` remonté sous une nouvelle clé. Un beacon part avant chaque mutation, pour que le dernier reçu désigne la mutation fautive.

```
13:28:56  /rn/reparented/1
13:28:57  /delegate/didStart
13:28:57  /background
13:28:59  retour au premier plan
13:29:01  /churn/1/A+B                 → aucun effet
13:29:06  /churn/2/B-seul-A-demonte    → dernier beacon de l'app
          natif 9, JS 12 — les deux flux s'arrêtent à la même seconde
```

Trois occurrences : deux en arrière-plan, une au premier plan. Toujours sur `churn/2`, jamais sur `churn/1`.

### Ce que ça établit

- **Démonter une vue reparentée bloque l'app.** Monter un nouvel enfant ne fait rien — il part sous le parent d'origine, hors de la fenêtre. C'est le **démontage** d'un enfant que React Native croit sous son parent d'origine, alors qu'il vit dans le view controller PiP, qui arrête tout.
- **Le process ne meurt pas, il se bloque.** PID vivant plus de deux minutes après le dernier beacon, aucun tick ne repart au retour au premier plan, et il a encaissé un `SIGKILL` envoyé par `devicectl` sans disparaître de la liste des process. Seul un force-quit par l'App Switcher en vient à bout.
- **Le premier plan n'y change rien et aucune RedBox ne s'affiche.** L'écran garde la dernière image — l'utilisateur a lu « B 12 », soit exactement la dernière valeur du compteur JS émise au beacon. L'app se bloque avant de pouvoir dessiner l'erreur.
- **Le mécanisme de `react-native-webrtc` ne peut pas fonder une lib générique.** Verser les enfants RN tels quels (`insertFallbackView:`) tient tant que le sous-arbre ne change pas de forme, et seulement là. Le « we don't support arbitrary compositions there » du mainteneur, cité au ticket `03`, n'était pas de la prudence : c'est ce mur.

### Réserves

1. **Le message d'erreur exact n'a pas été capturé.** L'hypothèse de départ — l'assertion `superview == self` de `unmountChildComponentView:index:` en New Architecture — est cohérente avec tout ce qu'on observe, mais elle n'est pas prouvée. Pas de RedBox, `log stream --device` n'existe plus sur macOS 26, un fatal natif ne remonte pas au bundler, et `devicectl process launch --console` reste bloqué derrière le process wedgé. Le blocage du thread principal est **déduit du comportement, pas lu dans une trace**. À confirmer sous Xcode avec point d'arrêt sur exception si la distinction pèse sur l'implémentation.
2. **Build Debug uniquement, et l'écart Release compte ici.** Si le mécanisme est bien une assertion, elle est compilée hors du binaire en Release : le démontage passerait alors sans bloquer, en retirant une vue au mauvais endroit. Ce ne serait pas une bonne nouvelle — une corruption silencieuse de l'arbre est pire qu'un blocage franc. Non testé.
3. **Un seul motif de mutation testé.** L'app bloque à la phase 2 ; la phase 3 — remontage sous une nouvelle clé — n'a jamais été atteinte, et le réordonnancement d'enfants n'a pas été tenté.

## Relevé — bras H, **on déplace la vue-hôte et non ses enfants** — 5 août 2026

Répond au bras R+. Deux lectures en source ont redessiné l'expérience avant de l'écrire :

- L'assertion est `RCTAssert(childComponentView.superview == self.currentContainerView, …)` — [`RCTViewComponentView.mm:185`](../../../experiments/video-pip-probe/node_modules/react-native/React/Fabric/Mounting/ComponentViews/View/RCTViewComponentView.mm). L'hypothèse de la réserve n°1 du bras R+ est confirmée en source. Elle compare le superview de l'enfant **au parent React**, pas à un emplacement absolu.
- `public typealias ExpoView = ExpoFabricView`, et `ExpoFabricViewObjC : RCTViewComponentView` : **la vue Expo *est* la vue-composant Fabric**. Les enfants RN se montent directement dedans.

D'où le bras : on ne verse plus les enfants dans la fenêtre, **on y emmène la vue-composant elle-même**. Les enfants gardent alors le superview que React leur croit, où que la vue-hôte atterrisse — l'assertion est vraie par construction. Mêmes conditions que les bras N et R : `UIBackgroundModes` absent de l'`Info.plist` du bundle construit (vérifié), aucune session audio activée. Churn identique à R+, mais déclenché au passage en arrière-plan pour que les mutations tombent fenêtre ouverte.

```
14:01:25  /rn/hostview/reparented/idx=10/enfants=1
14:06:36  /delegate/didStart
14:06:36  /background
          45 mutations, dont 11 démontages de A alors qu'elle vit dans la fenêtre
          natif : 541 balises, 1 à 541 — aucune manquante, écart max 1,64 s
          JS    : 538 balises, 3 à 540 — aucune manquante, écart max 1,12 s
          230 s d'arrière-plan continu
```

Observation device, rapportée par l'opératrice : **les carrés RN apparaissent et disparaissent réellement dans la fenêtre PiP, au rythme de 5 s du churn.**

### Ce que ça établit

- **Le re-render structurel devient légal.** Onze démontages de la vue A pendant qu'elle vit dans le view controller PiP, sans un incident — là où le bras R+ mourait au **premier**, trois fois sur trois. Le mur du bras R+ n'était pas celui du PiP : c'était le choix de mécanisme.
- **Le mécanisme de la lib est tranché, et ce n'est pas celui de `react-native-webrtc`.** `insertFallbackView:` déplace les enfants ; il faut déplacer la vue-composant. La différence est d'une ligne à l'écriture et de tout à l'usage.
- **Un enfant monté pendant que la fenêtre est ouverte s'affiche dans la fenêtre.** Au bras R, un nouvel enfant partait sous le parent d'origine, hors champ. Ici React monte dans la vue-hôte, où qu'elle soit — le contenu PiP suit réellement le rendu React.
- **L'arbre React reste unique.** C'est ce qui départage ce bras d'une surface RN dédiée, l'autre candidat : un second root React aurait coupé le contenu PiP du contexte et de l'état de l'app hôte, et dégradé l'API du ticket `07` d'autant. **La surface dédiée n'a pas à être écrite.**
- **La réserve n°1 du bras R est levée dans le bon sens**, après l'avoir été dans le mauvais par R+.

### Réserves

1. **La mesure est censurée par le réseau, pas close par une décision.** L'opératrice a quitté le domicile ; le canal de balises est une requête HTTP vers le LAN, donc la trace s'arrête net et **imite parfaitement un blocage** — les deux flux cessent à la même seconde, exactement la signature du bras R+. Le sort de l'app après 14:10:26 est inconnu. *Garde-fou pour tout harnais futur, de la même famille que la mesure censurée par la fin du média au ticket `09` : borner la mesure au domaine de validité du canal, ou faire porter la balise par un canal qui survit au changement de réseau.*
2. **Le cas symétrique n'est pas testé, et c'est la question ouverte n°1 du mécanisme.** Si React démonte `<PipProbeView>` **elle-même** pendant qu'elle est projetée, c'est son parent qui butera sur la même assertion. La lib devra la remettre en place avant son propre démontage. Scénario ordinaire — l'utilisateur navigue ailleurs — donc à trancher avant d'écrire l'API. **À verser au ticket `07`.**
3. **Yoga garde la main sur le frame de la vue projetée.** Contré ici en le forçant à `host.bounds` à chaque passe de layout, des deux côtés. Tient pour un hôte de taille fixe ; rien n'est testé sous une géométrie qui change.
4. **Les enfants sont mis en page pour la géométrie d'origine**, pas pour celle de la fenêtre : ils gardent les dimensions calculées dans l'arbre de l'app. Contourné en les faisant tenir côte à côte dans 200×100. C'est la perte de contexte de layout de [#1673](https://github.com/react-native-webrtc/react-native-webrtc/issues/1673), toujours contournée et jamais résolue — **elle appartient au ticket `07`**.
5. **230 s, build Debug, un device, un OS.** Inchangé. Coût CPU et batterie, régime 60 fps, tenue à l'heure, mesure en Release et régression FaceTime : toujours rien.

## Answer

**La carte tient. Route A retenue, prouvée sur device par notre propre code, et le mécanisme d'intégration React Native est tranché.**

Quatre bras, sur iPhone 17 Pro Max / iOS 26.5.2, build Debug, module Expo local transposé de `PIPController.m` :

| Bras | Ce qu'il tranche |
|---|---|
| N | Une `UIView` UIKit ordinaire s'affiche dans la fenêtre PiP **et s'y anime en arrière-plan** — 1368 ticks consécutifs, 22 min 47 s. AVKit ne prend ni la session audio ni Now Playing sur ce chemin. |
| N sans `UIBackgroundModes` | **Un PiP actif maintient à lui seul le processus vivant.** Aucun mode déclaré, aucune session activée, aucun son. |
| R | Un sous-arbre React Native s'affiche dans la fenêtre et **s'y met à jour** : 954 ticks JS consécutifs. Le thread JS n'est pas suspendu. |
| R+ puis H | Verser les enfants RN dans la fenêtre (mécanisme `react-native-webrtc`) **bloque l'app au premier démontage**, 3 fois sur 3. Y emmener **la vue-composant elle-même** rend le re-render structurel légal : 11 démontages sans incident. |

Réponses aux questions posées par le ticket :

- **Le contenu apparaît-il, reste-t-il vivant, à quelle condition de session audio ?** Oui, oui, **et à aucune condition**. Ni background mode, ni session activée, ni son. Le mur du ticket `02` — « 5 secondes puis suspension » — ne s'applique pas au processus qui alimente un PiP actif, ni à son thread JS.
- **Simulateur ou device ?** Device obligatoire, `isPictureInPictureSupported()` est faux en simulateur.
- **Pièges d'intégration Expo ?** Cinq, relevés au bras N et à verser à la spec : `pod install` manuel après `create-expo-module --local` ; le code applicatif est dans `<app>.debug.dylib` sous Xcode 16 ; `AVPictureInPictureController.ContentSource` en Swift ; `startPictureInPicture()` sans effet depuis le premier plan avec un contenu `VideoCall` ; un seul PiP à la fois sur tout le système.
- **Fluidité, coût CPU, batterie ?** **Non mesurés** — voir le ticket `11` ouvert pour ça.

Conséquences ailleurs sur la carte :

- Le ticket `04` est falsifié sur la route qui compte : le motif de rejet 2.5.4 ne décrit pas ce qui se passe ici, la sonde ne prend rien à l'utilisateur.
- Le point 1 du ticket `06` est vide : la lib n'exige rien de l'app hôte.
- Le ticket `10` perd son objet : la bonne réponse est de ne toucher à aucune session audio, ce que fait déjà `PIPController.m`.
- Le ticket `07` reçoit trois contraintes de mécanisme, dont une non testée et structurante : le démontage de l'élément projeté lui-même.

Prototype lié comme asset : `experiments/video-pip-probe/` — jetable, hors périmètre de la lib.
