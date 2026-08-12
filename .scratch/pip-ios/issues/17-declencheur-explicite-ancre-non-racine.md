# Le déclencheur explicite tient-il avec une ancre autre que la racine ?

Type: prototype
Status: resolved
Blocked by: —

## Question

Le ticket `14` a conclu que `startPictureInPicture()` et `canStartPictureInPictureAutomaticallyFromInline` sont **indiscernables sur tous les observables**. Ses courses qui ouvraient sur appel explicite (A et G) avaient toutes la **racine** pour ancre.

La première course du ticket `16` a exercé la combinaison manquante — appel explicite seul (`auto=false`), ancre = **le slot** — et **rien ne s'est ouvert** :

```
15:05:48.744  source/type=PipProbeView/fenetre=1/visible=1/cache=0/w=200/h=100
15:05:48.744  start/appel/app=active/auto=false/explicite=true
              (aucun didStart, aucun FAILED, processus suspendu au passage en arrière-plan)
```

`poss=1` à l'armement, ancre à l'écran, `ahit=1`. La même configuration avec `auto=true` et la même ancre (course C1) ouvre en 1,1 s. La campagne du `16` a été rebasculée sur l'auto-inline à partir de ce constat, donc ses résultats tiennent — mais celui-ci reste inexpliqué.

À trancher :

1. **Le résultat se reproduit-il ?** n=1, une seule passe, dans une session où le harnais avait par ailleurs un défaut connu.
2. **Un confondant temporel ?** L'opérateur est passé en arrière-plan 2,3 s après l'appel. La course G du `14` a ouvert 1,4 s après le sien, donc le délai ne suffit pas à expliquer — mais ce n'était pas la même ancre.
3. **Si le résultat tient**, l'indiscernabilité du `14` est fausse dans un cas : l'appel explicite exigerait que l'ancre soit la vue racine, quand l'auto-inline se contente de n'importe quelle vue à l'écran.

Ce que le ticket doit répondre : quel déclencheur la lib arme réellement. L'API publique du `07` ne change pas — `start()` reste un armement — mais son implémentation, et la phrase « les deux déclencheurs sont le même comportement sous deux noms » qui doit entrer dans la spec `08`, en dépendent.

Course minimale : reprendre la sonde, ancre = le slot à l'écran, `auto=false` / `explicite=true`, attendre 30 s au premier plan avant de sortir, trois passes. Puis la même chose ancre = racine comme témoin.

## Protocole et harnais

- **Protocole** : [`assets/17-protocole-declencheur.md`](../assets/17-protocole-declencheur.md) — cinq courses qui remplissent le tableau déclencheur × ancre, la table d'interprétation.
- **Harnais** : `experiments/video-pip-probe/`, section « Ticket 17 » de la sonde. **Aucune modification native depuis le `16`** — `configure()` portait déjà les quatre variables et l'ancre est relevée chaque seconde. Un reload Metro suffit.
- **Deux ajouts au protocole du ticket** : le témoin `D2` (racine × explicite) est retiré *dans cette session*, sans quoi un échec de `D1` ne se distingue pas d'un harnais cassé ; et `D3` (les deux déclencheurs armés sur le slot) ferme la dernière case qui compte, celle de toutes les courses du `12`.
- **Le confondant temporel est traité par deux courses, pas par une** : `D1` réplique le délai de 2 s de l'anomalie, `D1L` prend les 30 s demandées.

## Answer

**La lib n'appellera jamais `startPictureInPicture()`. La question devient sans objet et la case reste vide, volontairement.**

La lib arme `canStartPictureInPictureAutomaticallyFromInline = true` et rien d'autre. `start()` pose le drapeau, `stop()` détruit le contrôleur — ce que le `16` a établi comme le seul désarmement réel.

### Pourquoi la case n'a pas besoin d'être remplie

**L'ancre de la lib n'est jamais la racine.** La forme du `07` est un hôte `<PictureInPicture>` monté par l'app : c'est structurellement le slot, jamais `rootViewController.view`. La seule cellule du tableau que la lib emprunte est donc **ancre = slot**, et l'auto-inline y est prouvé — course C1 du `16`, ouverture puis réouverture après fermeture, abonnement permanent.

L'appel explicite n'est prouvé que sur la **racine** (courses A et G du `14`), configuration que la lib n'aura jamais. Le retenir, c'est faire dépendre l'implémentation d'un fait établi dans une configuration qui n'est pas la sienne — et l'anomalie du `16` est précisément le signal que la transposition n'est pas gratuite.

**Il n'y a rien à gagner en face.** Le `14` a établi que l'appel explicite n'ouvre pas la fenêtre au premier plan, qu'il est un abonnement et non une commande, et qu'aucun observable ne le distingue de l'auto-inline. Il n'offre donc aucune capacité que l'auto-inline n'ait déjà. Un chemin de code sans bénéfice et à preuve incomplète se supprime, il ne se teste pas.

### Ce que la campagne a quand même donné

Une seule course tirée avant l'arbitrage : **`D2` — ancre = racine, appel explicite seul, la fenêtre s'est ouverte.** Le harnais était bon et le comportement du `14` se reproduit à un mois d'écart, sur le même device. C'est le témoin positif ; `D1` n'a pas été tirée.

### Amendements à porter

- **Spec `08`** — la phrase « les deux déclencheurs sont le même comportement sous deux noms » **ne doit pas être écrite**. Ce qui s'écrit : *la lib arme l'auto-inline ; l'appel explicite n'a été prouvé équivalent que sur une ancre racine, configuration que la lib n'emprunte pas.*
- **Spec `08`** — contrainte d'implémentation : ne jamais appeler `startPictureInPicture()`. À écrire comme une décision motivée, pas comme un détail, sinon un futur contributeur la défera en croyant simplifier.
- **Ticket `14`** — son indiscernabilité est **restreinte, pas falsifiée** : elle vaut sur ancre racine, elle n'a jamais été établie ailleurs, et l'anomalie du `16` reste inexpliquée.

### Validité, et ce qui reste

Décision d'architecture, pas résultat expérimental. **L'anomalie du `16` n'est toujours pas expliquée** — elle est simplement sortie du chemin de la lib.

Le coût d'une erreur est nul dans un sens et borné dans l'autre : si l'appel explicite marchait très bien sur le slot, on n'aura rien perdu ; s'il ne marchait pas, on a évité un bug d'ouverture silencieuse impossible à diagnostiquer chez un utilisateur.

Le protocole reste tiré, prêt à reprendre si la décision est rouverte : [`assets/17-protocole-declencheur.md`](../assets/17-protocole-declencheur.md).
