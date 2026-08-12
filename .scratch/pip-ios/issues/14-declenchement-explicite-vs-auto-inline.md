# Déclenchement explicite : `start()` peut-il projeter sans passage en arrière-plan ?

Type: prototype
Status: resolved
Blocked by: —

## Question

Le ticket `12` a établi que la fenêtre s'ouvre **pendant la transition vers l'arrière-plan** — `didStart` précède la balise JS `background/arm` de 0,18 à 0,23 s, 8 fois sur 8 — et que rentrer dans l'app la referme. Premier plan et fenêtre sont mutuellement exclusifs. La promesse « démarre maintenant » de `PictureInPicture.start()`, arrêtée au ticket `07`, ne tient donc pas telle quelle.

Mais la cause n'est pas isolée : dans tous les runs, `canStartPictureInPictureAutomaticallyFromInline` **et** l'appel explicite `startPictureInPicture()` étaient armés simultanément. Le sélecteur ajouté au prototype pour les séparer n'a jamais été exercé.

À trancher, `canStartPictureInPictureAutomaticallyFromInline = false` :

1. Un `startPictureInPicture()` explicite, app au premier plan, ouvre-t-il la fenêtre — ou attend-il lui aussi l'arrière-plan ?
2. Si la fenêtre s'ouvre au premier plan, survit-elle au retour dans l'app, ou `didStop` tombe-t-il comme avec l'auto-inline ?
3. L'hypothèse restée non prouvée au `12` : l'auto-inline exige-t-il que la vue source soit visible à l'écran ?

Ce que le ticket doit répondre : la signature de `start()` dans la spec `08` — projection immédiate, armement différé, ou les deux selon un mode.

## Answer

**`start()` n'est ni une projection ni une commande à un coup : c'est un abonnement.** Un seul appel explicite ouvre la fenêtre à *chaque* passage en arrière-plan, indéfiniment, et il est indiscernable de `canStartPictureInPictureAutomaticallyFromInline = true` sur tous les observables relevés. Il n'y a pas de « mode » à offrir : les deux déclencheurs sont le même comportement sous deux noms.

Et la campagne casse en passant la conclusion la plus visible du ticket `12` : **premier plan et fenêtre PiP ne s'excluent pas.** La fenêtre survit au retour dans l'app, vivante, par-dessus l'UI de l'app hôte — ce qui rend enfin littéral le positionnement « overlay flottant au-dessus de l'app en cours d'utilisation » du contrat `06`. En contrepartie, une contrainte neuve et dure apparaît : **l'ancre doit être à l'écran**, sans quoi rien ne s'ouvre.

Campagne d'une session sur device (iPhone 17 Pro Max, iOS 26.5.2, build Debug, bundle `com.clancywist.videopipprobe`), trace fichier du ticket `11`. Sélecteurs ajoutés au prototype : appel explicite gaté (`start/appel` vs `start/sans-appel`), vue source au choix (racine ou slot), état de l'app horodaté dans `didStart` / `didStop` / `FAILED`, et géométrie de l'ancre relevée à l'armement.

### Les courses

| # | `startPictureInPicture()` | `autoInline` | ancre | contenu | résultat |
|---|---|---|---|---|---|
| A | appelé | **false** | racine | natif | premier plan : **rien** pendant 75 s ; arrière-plan : `didStart/app=inactive` |
| B | **pas appelé** | true | racine | natif | idem, `didStart/app=inactive` |
| B′ | pas appelé | true | racine | natif | retour à la main : la fenêtre **survit** |
| C | appelé | true | racine | **RN, mécanisme H** | config exacte du ticket `12` : la fenêtre **survit** au retour |
| D | (suite de C) | | | | **tap sur la fenêtre** → `restore` → `didStop` |
| E | pas appelé | true | **le slot** | natif | s'ouvre normalement |
| F | pas appelé | true | le slot | natif | slot **hors écran** : `poss=0`, rien, processus suspendu |
| G | appelé | **false** | racine | natif | **deux ouvertures pour un seul appel** |

### 1. L'appel explicite au premier plan — ❌ il n'ouvre rien, et ne dit rien

Course A, `auto=false`, appel à 12:20:34.911 avec `app=active`. Pendant **75 s** : `act=0`, `win=0`, **aucun `didStart`, aucun `delegate/FAILED`**. L'appel est avalé en silence alors que `poss=1` — le contrôleur se déclarait capable.

Puis, au passage en arrière-plan : `didStart/**app=inactive**` à 12:21:51.663. La fenêtre s'ouvre **pendant la transition**, comme au ticket `12`, mais cette fois sans auto-inline : c'est bien l'appel explicite qui l'a armée.

Course B, la moitié symétrique — auto-inline seul, appel jamais émis : `didStart/app=inactive` à 12:25:31.147, signature identique. **Les deux déclencheurs sont interchangeables au déclenchement.** Aucun des deux n'ouvre la fenêtre app au premier plan.

### 2. L'armement est permanent, pas à un coup — la découverte qui fixe la signature

Course G, un unique `start/appel` à 14:30:34.278, `auto=false`, plus jamais retouché :

```
14:30:34.278  start/appel/app=active/auto=false/explicite=true
14:30:35.636  delegate/didStart/app=inactive          ← 1re ouverture
14:31:06.279  delegate/restore/appState=active        ← fenêtre tapée
14:31:07.340  delegate/didStop/app=active
14:31:12.771  delegate/didStart/app=inactive          ← 2e ouverture, sans nouvel appel
```

`startPictureInPicture()` sur cette route **n'est pas une commande, c'est un état**. Il survit même à une fermeture demandée par l'utilisateur. AVKit n'offre donc **aucun moyen d'exprimer « projeter une seule fois »** : un one-shot ne peut être qu'une émulation de la lib, en détruisant le contrôleur sur `didStop`.

### 3. Premier plan et fenêtre ne s'excluent pas — correction au ticket `12`

**4 retours au premier plan, 0 `didStop`** : courses A et B (ramenées par `devicectl process launch`), B′ et C (retour à la main par l'icône). Dans les quatre, `scene=0` **et** `act=1` simultanément, jusqu'à 50 s d'affilée. **Confirmé visuellement** par l'opérateur : la fenêtre est présente par-dessus l'app et son compteur natif continue de s'incrémenter.

La course C reproduit la configuration exacte du ticket `12` — `auto=true`, `explicite=true`, contenu React Native reparenté (`rn/hostview/reparented/idx=36`) — et la fenêtre survit quand même. Le contenu projeté, le drapeau auto-inline et le chemin d'activation ont tous les trois été écartés comme cause.

Ce qui ferme la fenêtre, c'est **taper dessus** (course D) :

```
12:33:25.003  delegate/restore/appState=active/presente=aucun/reponse=true
12:33:26.060  delegate/didStop/app=active/tick=98
```

**Le ticket `12` avait donc bien observé le délégué restore à chaque retour, mais s'est trompé sur sa cause** : ce n'est pas le retour au premier plan qui l'appelle, c'est le geste par lequel l'opérateur revenait — le tap sur la fenêtre. Le ticket `12` notait « aucun bouton *revenir à l'app* n'existe » ; c'est exact, parce que **la fenêtre entière est ce bouton**. Sa lecture « premier plan et PiP mutuellement exclusifs », et l'affirmation « rentrer dans l'app produit systématiquement `didStop` », sont retirées.

### 4. L'ancre doit être à l'écran — ✅ contrainte neuve

Course E, ancre = le slot (`source/type=PipProbeView`) laissé à sa place : la fenêtre s'ouvre normalement. Une ancre autre que la racine fonctionne donc.

Course F, même chose avec le slot rejeté hors du viewport (`position:absolute, left:-1000`) :

```
12:40:28.181  source/type=PipProbeView/fenetre=1/visible=0/cache=0/w=200/h=100
12:40:28.181  start/sans-appel/app=active/auto=true/explicite=false
12:40:29.183  pipstate/susp=0/act=0/poss=0/…          ← poss retombe à 0
12:40:30.671  (fin de trace)
```

`isPictureInPicturePossible` **retombe à 0** dans la seconde, aucun `didStart`, **rien n'est apparu** (confirmé visuellement), et la trace s'arrête net au passage en arrière-plan : faute de fenêtre, le processus se suspend — signature du ticket `05`, avec un trou de 60 s jusqu'au retour de l'opérateur.

La vue est pourtant **montée, dans une `UIWindow`, non masquée, à la bonne taille** (200×100). Seule sa position hors viewport la disqualifie. `isPictureInPicturePossible` est donc l'instrument de cette condition — contrairement à `isPictureInPictureSuspended`, que le ticket `12` n'a jamais su lever.

### 5. Découverte transverse — la vue projetée n'est pas rendue sur `didStop`

Entre le `didStop` de 12:33:26 et le réarmement de 12:35:50, la vue React Native projetée est restée **orpheline dans le contrôleur PiP fermé pendant 2 min 24 s** : le prototype ne la remet en place que dans son propre `stop()`, jamais sur le délégué. L'arbre React avait un trou pendant tout ce temps.

Contrainte pour la lib : **`pictureInPictureControllerDidStopPictureInPicture` doit rendre la vue à son parent React**, parce que la fermeture est déclenchable par l'utilisateur à tout instant (tap sur la fenêtre, bouton de fermeture) sans que la lib ait la main. Sinon l'élément projeté disparaît de l'app sans rien casser de visible — le mode d'échec silencieux du ticket `11`, cette fois au premier plan.

### Amendements à porter

- **API `07`** : `start()` **arme un abonnement permanent** et ne projette pas. Il n'y a pas de mode « projection immédiate » à exposer — AVKit ne le permet pas. `start()` / `stop()` se documentent comme **armement / désarmement**, pas comme commandes. Un one-shot, si la lib en veut un, s'émule en détruisant le contrôleur sur `didStop`.
- **API `07`** : `canStartPictureInPictureAutomaticallyFromInline` et l'appel explicite étant indiscernables, l'opt-in « auto par élément + manuel » du contrat `06` ne recouvre **pas** deux comportements natifs distincts — c'est une distinction que la lib inventerait.
- **Contrat `06`** : le positionnement « overlay flottant au-dessus de l'app en cours d'utilisation » est désormais **littéral et prouvé**, y compris au-dessus de l'app hôte elle-même.
- **Contrat `06`** : nouvelle condition d'environnement lisible — **l'élément projeté doit être à l'écran**, sinon la fenêtre ne s'ouvrira pas. `isPictureInPicturePossible` la porte.
- **Ticket `12`** : sa découverte transverse (« premier plan et PiP mutuellement exclusifs », `didStop` systématique au retour) est **corrigée** ; seule tient la moitié « la fenêtre s'ouvre pendant la transition vers l'arrière-plan ». Sa lecture du délégué restore (« déclenché par le retour au premier plan ») devient « déclenché par le tap sur la fenêtre ».

### Validité

Un seul device, iOS 26.5.2, build Debug, 8 courses. Non testé, et versé au ticket `16` :

- La visibilité de l'ancre est-elle exigée **à l'armement** ou **à l'ouverture** ? La course E l'a armée avec `visible=0` (mesure prise 6 ms après réinsertion, frame encore périmée) et la fenêtre s'est ouverte 23 s plus tard, ancre revenue à l'écran — indice, pas preuve.
- Seule la position hors viewport a été exercée. `isHidden`, `alpha = 0` et une taille nulle n'ont pas été testés.
- L'auto-inline seul rouvre-t-il aussi à chaque passage en arrière-plan ? Symétrique de la course G, non exercé — son nom le laisse attendre, rien ne le prouve.
- `stopPictureInPicture()` désarme-t-il l'abonnement ? Le `stop()` du prototype détruit le contrôleur, donc la question n'a pas été posée proprement.
