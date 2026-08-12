# Observation des deux apps témoins sur device

Type: task
Status: resolved
Blocked by: —

## Question

Le ticket `04` a trouvé deux apps en vente qui font exactement ce que la lib veut faire, et le ticket `02` amendé dit que ça ne devrait pas marcher sans son. L'une des deux affirmations est incomplète. Trente minutes sur un iPhone tranchent, sans écrire une ligne de code.

Les deux témoins, tous deux remis à jour en octobre 2025 :

- [Pop Out Timer Stopwatch Clock](https://apps.apple.com/us/app/pop-out-timer-stopwatch-clock/id1352722326) — chronomètre flottant en PiP, en vente depuis 2018.
- [Picture in Picture Notes](https://apps.apple.com/us/app/picture-in-picture-notes-pip/id1618652473) — notes en PiP, gratuit.

Ce ticket est classé `task` et non `prototype` : il n'y a rien à construire, seulement à observer. Il précède utilement le spike `05`, qu'il peut cadrer ou raccourcir.

À observer, sur device physique, **Pop Out Timer en priorité** (son contenu est indiscutablement vivant — un chronomètre qui compte) :

1. Lancer le chronomètre en PiP, quitter l'app, ouvrir une autre app en plein écran. **Le chronomètre continue-t-il de s'incrémenter, ou se fige-t-il ?** C'est la question. Attendre bien au-delà des 5 secondes du ticket `02` — plusieurs minutes.
2. Si le chronomètre continue : y a-t-il **du son** ? Vérifier le volume, l'indicateur audio, et si l'app apparaît dans les contrôles « Now Playing » de l'écran verrouillé ou du centre de contrôle. Tester téléphone en mode silencieux, et avec de la musique en cours de lecture depuis une autre app (une session *mixable* laisserait la musique continuer, une session Now Playing la couperait).
3. Le contenu est-il **interactif** dans la fenêtre PiP ? Le ticket `01` dit non, cité d'Apple ; confirmer visuellement.
4. La fenêtre survit-elle à un **appel FaceTime** lancé depuis une autre app ? C'est la régression iOS 18 rapportée au [forum 792440](https://developer.apple.com/forums/thread/792440) — source unique et sans réponse d'Apple, donc à confirmer ou infirmer avant que le spike `05` ne s'en préoccupe.
5. Le rendu est-il **net ou pixelisé** ? Un contenu rastérisé et remis à l'échelle se voit. Les deux libs de référence (`UIPiPView`, `swiftui-pipify`) passent par la rastérisation ; si les témoins font pareil, c'est un signal fort en faveur de la route B et contre la route A.
6. Quelle taille de fenêtre, quel redimensionnement au pincement, quel ratio ? Contraintes utiles à l'API du ticket `07`.

Faire la même passe, en plus rapide, sur Picture in Picture Notes — son contenu est statique, donc l'écart de comportement entre les deux apps est en soi une information.

Ce que le ticket doit répondre :

- Un contenu PiP **vivant** survit-il en arrière-plan sur iOS courant, oui ou non ?
- Si oui, au prix de quoi — son audible, son silencieux, ou rien ?
- Le rendu observé penche-t-il vers la route A (vues natives) ou la route B (rastérisation) ?

Si le chronomètre continue **sans aucun son**, l'amendement du ticket `02` est trop pessimiste et le contrat de la lib se desserre considérablement. S'il se fige, ou s'il exige du son, alors la cible v1 se réduit aux apps média — et c'est la conclusion la plus structurante de toute la carte.

## Ajout du ticket `03` — une expérience contrôlée, à coût nul, à faire dans la même session

Les deux témoins sont des boîtes noires : on observe un comportement sans pouvoir manipuler la variable. Le ticket `03` a trouvé le moyen de la manipuler directement, **sans écrire une ligne de natif**.

`expo-video` n'active sa session audio **que si du son sort réellement** (`isPlaying && !isMuted`, lu dans [`VideoManager.swift`](https://github.com/expo/expo/blob/main/packages/expo-video/ios/VideoManager.swift)). Une vidéo **muette** en PiP tourne donc avec une session configurée mais **non activée** — exactement la condition que l'amendement du ticket `04` prétend insuffisante.

L'expérience, dans une app Expo jetable avec `expo-video`, `supportsPictureInPicture: true` :

1. Lire une vidéo **muette** en PiP, passer en arrière-plan, attendre plusieurs minutes. **L'image continue-t-elle d'avancer ?**
2. Refaire avec la **même vidéo, son activé**. Comparer.

L'écart entre les deux tranche la thèse « il faut une session réellement active » par une expérience contrôlée, là où les témoins ne donnent qu'une observation. Et un `expo-video` muet qui survit en arrière-plan invaliderait l'amendement du ticket `04` bien plus solidement qu'un chronomètre tiers dont on ignore ce qu'il fait en interne.

Réserve : `AVPlayerViewController` gère peut-être sa session lui-même par-dessus `expo-video`. Un résultat positif est donc un indice fort, pas une preuve transposable telle quelle à la route A. Noter ce que le centre de contrôle affiche pendant le test.

Alimente le nouveau ticket `10` (session audio), qui est bloqué par celui-ci.

## Protocole et harnais

- **Protocole d'observation** : [`assets/09-protocole-observation.md`](../assets/09-protocole-observation.md) — les deux pistes, l'ordre des bras, la table d'interprétation.
- **Harnais de l'expérience contrôlée** : `experiments/video-pip-probe/` (jetable, hors périmètre de la lib). Build Xcode sur device, `bundleIdentifier` `com.clancywist.videopipprobe`, `UIBackgroundModes: ["audio"]` posé par le config plugin d'`expo-video`.

Deux corrections au plan initial de ce ticket, faites en montant le harnais :

- **L'expérience à 2 bras en rate un troisième, décisif.** `VideoManager.swift:149` n'appelle `setActive(true)` que si `isOutputtingAudio || doNotMixOverride`. `audioMixingMode = 'doNotMix'` active donc la session **sans qu'aucun son ne sorte**, ce qui dissocie deux variables que le ticket confondait : *session activée* et *son audible*. D'où trois bras — A muet/non activé, B muet/activé, C audible — et non deux.
- **Le harnais doit être un build à nous, pas Expo Go.** Expo Go peut maintenir sa propre session audio active pour ses besoins ; un « bras A survit » y aurait été ininterprétable. Avec un build Xcode, l'`Info.plist` et la session sont les nôtres.

Vidéo de test embarquée dans l'app (`assets/timecode.mp4`, 900 s) plutôt que streamée : en streaming, une coupure réseau en arrière-plan aurait figé l'image sans que le processus soit suspendu — faux négatif sur exactement la variable mesurée. Elle porte un compteur de secondes en 7 segments (résolution 1 s, chiffrée) et une barre de dégradé défilant à chaque frame (résolution 1 frame, immédiate).

**Troisième correction, faite après une première série perdue : les mesures ne passent plus par Metro.** Les `console.log` de RN 0.86 partent au bundler par websocket, jamais dans le stdout natif — invisibles à `devicectl … --console`, et volatiles avec le terminal. Une série complète de bras a été jouée et perdue pour cette seule raison. La sonde poste désormais chaque événement en `fetch` sur un listener du Mac (`http://192.168.1.25:8099`, `node`, port ouvert au pare-feu — Python y est bloqué en entrée, `node` non). Trois balises : `ARM/<id>/muted=…/mixing=…` à l'armement, `background/arm=…/t=…` au passage en arrière-plan, `RESULT/arm=…/dWall=…/dVideo=…/ratio=…`. **L'identité du bras est ainsi établie par construction, plus par la mémoire de l'opérateur.**

## Relevé — piste 1, bras A — 5 août 2026

iPhone 17 Pro Max, iOS 26.5.2, build Debug, cold launch par `devicectl`.

```
11:18:17  /ARM/A/muted=true/mixing=auto
11:23:39  /background/arm=A/t=321.85
11:25:47  /RESULT/arm=A/dWall=128.7/dVideo=128.7/ratio=1.000/A CONTINUÉ
```

**128,7 s d'arrière-plan, 128,7 s de vidéo avancée, ratio 1.000.** Pas une image perdue.

Une seconde passe du même bras a suivi, dont le verdict automatique est **à écarter tel quel** — mais pas la donnée :

```
11:25:50  /background/arm=A/t=452.95
11:33:56  /RESULT/arm=A/dWall=486.6/dVideo=447.0/ratio=0.919
```

Le ratio de 0,919 n'est pas un gel partiel. Partie à `t=452.95` sur une vidéo de 900 s, la lecture ne disposait que de 447,05 s de marge — elle en a joué 447,0, c'est-à-dire tout ce qui restait. **La mesure est censurée par la fin du média, pas par une suspension**, et le seuil `dVideo >= dWall * 0.9` du harnais ne le détecte pas. Corrigé pour l'interprétation : la passe établit **au moins 7 min 27 de lecture ininterrompue en arrière-plan**. C'est le plus long relevé de la série. *Garde-fou à reprendre dans tout harnais futur : borner la mesure à la marge média restante, ou boucler le média.* Doublé par l'observation à l'œil demandée au protocole — compteur vu s'incrémenter dans la fenêtre PiP en plein arrière-plan — donc le rattrapage-au-réveil est écarté deux fois : par la nature de l'horloge `AVPlayer.currentTime`, qui ne peut que s'arrêter et reprendre, et par le témoignage visuel.

**Configuration exacte du bras, relue dans la source installée (`expo-video` 57.0.2) plutôt que supposée :**

| | |
|---|---|
| `isOutputtingAudio` | `false` — lecteur muet (`VideoManager.swift:123`) |
| `doNotMixOverride` | `false` — `mixing=auto` |
| → `setActive(true)` | **jamais appelé** (`VideoManager.swift:159`) |
| `showNowPlayingNotification` | `false` par défaut (`VideoPlayer.swift:97`) |
| → `autoShouldMix` | `true`, donc catégorie `.playback` **avec `.mixWithOthers`** (`:135`, `:138`) |
| `UIBackgroundModes` | `["audio"]`, seul |

C'est, **sur le papier**, la configuration la plus permissive que le harnais puisse produire : session mixable, aucune activation explicite, aucune notification Now Playing, aucun son. Les deux observations qui suivent établissent que ce n'est pas ce qui a tourné.

### Observations sur device — la prédiction en source est démentie

Les deux points que la machine ne mesure pas, relevés sur le bras A :

| | Prédit par la source | **Observé** |
|---|---|---|
| Now Playing au centre de contrôle | absent (`showNowPlayingNotification = false`) | **présent** |
| Musique d'une autre app | maintenue (`.mixWithOthers` inséré) | **coupée** |

**Les deux prédictions sont fausses, et l'écart est l'information principale de ce relevé.** Une session qui coupe l'audio d'une autre app est une session **activée et non mixable** — une session inactive n'interrompt personne. Et quelqu'un a renseigné `MPNowPlayingInfoCenter`.

Ce n'est pas `expo-video` : la source n'a qu'un seul site d'appel à `setActive(true)` (`VideoManager.swift:161`), sa condition était fermée, et le Now Playing y est gardé par `showNowPlayingNotification`, à `false`. Par exhaustion, c'est **AVKit qui pose sa propre session au démarrage du PiP**, en écrasant la catégorie mixable configurée par `expo-video`.

### Ce que ça tranche — et ce que ça ne tranche pas

- **Établi, et ferme : un contenu PiP reste vivant en arrière-plan sur iOS 26.** Ratio 1.000 sur 128,7 s, doublé par l'observation à l'œil. Le mur du ticket `02` — « 5 secondes puis suspension » — ne s'applique pas au rendu PiP. Il reste entier pour le *thread JS*, qui n'est pas ce qui est mesuré ici : c'est `AVPlayer` qui alimente la fenêtre, pas React.
- **L'amendement du ticket `04` n'est PAS falsifié — il est non testé.** Le bras A devait isoler « session configurée mais non activée ». Il a en fait tourné avec une session **activée par AVKit**, non mixable, Now Playing pris. Il ne dit donc rien sur la thèse du DTS ; il est compatible avec elle autant qu'avec son contraire. *(Ce ticket a d'abord conclu à la falsification, sur la seule foi de la lecture en source. Les deux observations device l'ont renversée. Conclusion retirée.)*
- **Le plan à trois bras s'effondre.** A, B et C étaient censés se distinguer par l'état de la session ; si AVKit l'active dans tous les cas, les trois mesurent la même chose et l'écart attendu ne peut pas apparaître. Jouer B et C n'apprendrait rien de plus sur la survie. **Le harnais `expo-video` ne peut pas, par construction, tester l'hypothèse du DTS** — AVKit s'interpose. Seul un PiP dont nous écrivons le contrôleur le peut, c'est-à-dire le spike `05`.
- **Le risque App Review se durcit au lieu de se desserrer.** Sur cette voie, l'app prend les contrôles Now Playing et coupe la musique de l'utilisateur **sans émettre le moindre son**. C'est mot pour mot le motif de rejet 2.5.4 documenté au ticket `04`, et exactement le comportement d'`UIPiPView` relevé au ticket `03`. La cible v1 ne s'élargit pas : elle reste adossée aux apps ayant une justification `audio`.

### Réserves, à ne pas écraser

1. **Réserve `AVPlayerViewController`, désormais confirmée plutôt que soupçonnée.** Elle n'est plus une prudence de méthode : les deux observations prouvent qu'AVKit intervient sur la session. Tout ce relevé porte donc sur le chemin `AVPlayerViewController`, **pas** sur la route A — des vues UIKit arbitraires dans `AVPictureInPictureVideoCallViewController`. **Le test décisif du spike `05` reste entier.**
2. **Le contenu mesuré est une vidéo**, c'est-à-dire le cas que le PiP d'iOS est fait pour servir. Rien ici ne dit qu'une `UIView` qui s'anime en arrière-plan bénéficie du même traitement.
3. **L'attribution des deux observations au bras A repose sur le déclaratif de l'opérateur**, au contraire des chiffres, tracés par balise. Deux passes du bras A ont été jouées d'affilée ; rien ne distingue laquelle a été observée. Sans effet ici — les deux passes partagent la même configuration.

### Ce que le spike `05` doit reprendre de ce ticket

- **Instrumenter `AVAudioSession` directement**, plutôt que de déduire son état d'une lecture de source : catégorie, options et `isOtherAudioPlaying` relevés au démarrage du PiP puis en arrière-plan. C'est la mesure qui manquait ici et qui aurait évité une conclusion à retirer.
- **Ne pas réutiliser `expo-video` pour trancher la question de la session** : AVKit y écrase la configuration. Le contrôleur PiP doit être le nôtre.
- Garder la balise HTTP du harnais — elle a fonctionné, et c'est elle qui a rendu l'identité du bras opposable.

### Reste à faire sur ce ticket

- Observations que la machine ne produit pas, sur le bras A : Now Playing au centre de contrôle ? musique d'une autre app coupée ou maintenue ?
- Piste 2 entière — apps témoins, `O1` en priorité, et `O5` (net ou pixelisé) qui est le seul indice observable route A contre route B.
- `O4` — survie à un appel FaceTime, la régression [forum 792440](https://developer.apple.com/forums/thread/792440).

## Résolution — sans objet, fermé sans que la piste 2 soit jouée

**Ce ticket a été rendu obsolète par la voie qu'il devait raccourcir.** C'était une `task` d'observation posée avant le spike, pour cadrer `05` en regardant deux boîtes noires ; `05` est allé plus vite et a répondu sur notre propre code, avec notre propre contrôleur. Une observation de boîte noire ne vaut que tant qu'on ne peut pas manipuler la variable soi-même — dès qu'on possède le contrôleur, elle est dominée par la mesure directe. Aucune des trois lignes restantes n'a plus de destinataire.

Ligne par ligne :

- **Observations du bras A** — ligne périmée, qui a survécu à sa propre réponse : la section « Observations sur device » de ce ticket les porte depuis le 5 août (Now Playing **présent**, musique d'une autre app **coupée**). Rien à faire.
- **`O1` — un contenu PiP vivant survit-il en arrière-plan ?** Répondu par le ticket [`05`](05-spike-faisabilite-device.md), **oui**, 954 ticks JS consécutifs, sans mode d'arrière-plan, sans session activée, sans son. Le témoin tiers aurait produit un indice sur une implémentation inconnue ; on a une preuve sur la nôtre. Sans objet.
- **`O5` — net ou pixelisé, indice route A contre route B ?** L'indice n'a plus de décision à éclairer : le `05` a retenu la route A et acté que **la rastérisation de la route B n'a pas à être écrite**. La question meurt avec l'alternative qu'elle départageait.
- **`O4` — survie à un appel FaceTime ([forum 792440](https://developer.apple.com/forums/thread/792440))** — répondu par le ticket [`11`](11-cout-et-tenue-conditions-reelles.md), point 5 : **aucune régression**, appel entrant reçu fenêtre active, 306 ticks sur 306, la fenêtre se range à la prise d'appel et revient d'elle-même au raccroché. Le fil ne se reproduit pas sur cette configuration. Confirmé de biais par le [`12`](12-preuve-mecanismes-api.md), où FaceTime ne lève pas `isPictureInPictureSuspended`.

**Ce que le ticket laisse derrière lui est déjà versé ailleurs, et rien ne se perd à le fermer :**

- son acquis principal — **AVKit pose sa propre session sur `AVPlayerViewController`**, coupe la musique et prend Now Playing sans qu'un son sorte — vit dans la spec ([`SPEC.md` §2.10](../../../SPEC.md)), en contraste explicite avec `AVPictureInPictureVideoCallViewController` où le `05` a montré l'inverse. C'est cet écart, découvert ici, qui rend la route retenue défendable ;
- les trois consignes versées au `05` (instrumenter `AVAudioSession` directement, ne pas trancher la session via `expo-video`, garder la balise HTTP) ont toutes été appliquées ;
- son garde-fou de harnais — **borner la mesure à la marge de média restante** — est devenu la règle 4 de [`SPEC.md` §7.3](../../../SPEC.md) ;
- le ticket [`10`](10-session-audio-categorie-activation.md), qu'il bloquait, a été fermé le 11 août sans arbitrage, blocage levé par le `05` et le `06`.

**Ce ticket ferme la carte** : la frontière est vide, la destination — [`SPEC.md`](../../../SPEC.md) — est atteinte depuis le ticket [`08`](08-redaction-spec.md), et la skill du [`18`](18-skill-ios-picture-in-picture.md) est installée.
