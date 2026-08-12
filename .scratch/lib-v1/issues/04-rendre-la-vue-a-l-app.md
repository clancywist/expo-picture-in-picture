# 04 — Rendre la vue à l'app — garanties 3 & 5

**Parent :** [Écrire la lib `expo-picture-in-picture`](../../issues/01-ecrire-la-lib-expo-picture-in-picture.md)

**Ce qu'il faut construire :** l'utilisateur tape la fenêtre PiP, revient dans l'app, et **retrouve son écran intact** — la vue est revenue exactement à sa place. Le développeur, lui, a été prévenu que l'utilisateur demandait à revenir, et a pu naviguer vers l'écran pertinent.

**Bloqué par :** 03 — Projeter le sous-arbre vivant.

**Statut :** ready-for-agent

**Le point que le nom du callback fait rater :** il n'y a **aucun bouton « revenir à l'app » dans la fenêtre — la fenêtre entière est ce bouton**. Taper dessus appelle le délégué de restitution puis ferme la fenêtre. Ce que la doc doit dire : *l'utilisateur a tapé la fenêtre pour revenir à l'app ; range ton UI.*

**Le mode d'échec à ne pas reproduire :** le prototype ne restituait que dans son propre désarmement. La fermeture étant déclenchable par l'utilisateur à tout instant sans que la lib ait la main, la vue React projetée est restée **orpheline dans un contrôleur fermé pendant 2 min 24 s**, l'arbre React troué pendant tout ce temps.

- [ ] Le délégué de fin de PiP **rend la vue à son parent React, à l'index d'origine** — garantie 3. C'est obligatoire et ne dépend pas du chemin de fermeture.
- [ ] Fermer la fenêtre par un tap ramène à l'app avec l'écran intact, sans trou ni vue orpheline.
- [ ] `onRestoreRequested` est tiré avant la fermeture, et l'app peut y naviguer. Une réponse asynchrone est admise.
- [ ] **La lib répond toujours « restauré » à iOS** après le callback de l'app : répondre au système n'est jamais à la charge de l'app. Le booléen est sans effet observable sur cette route, on le transmet pour la forme.
- [ ] `onStop` est tiré à la fermeture.
- [ ] Le chemin de restitution est **idempotent** — il sera appelé depuis plusieurs origines (tap, désarmement, système) et le ticket 06 en dépend.
- [ ] **Garantie 5 vérifiée** : une fenêtre déjà ouverte **survit à la disparition de son ancre**. Naviguer ailleurs pendant la projection ne ferme pas la fenêtre. Référence : 51 s mesurées, contenu vivant, aucune fermeture.
