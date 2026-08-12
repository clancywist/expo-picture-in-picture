# 07 — État observable et contrainte d'ancre

**Parent :** [Écrire la lib `expo-picture-in-picture`](../../issues/01-ecrire-la-lib-expo-picture-in-picture.md)

**Ce qu'il faut construire :** un développeur lit l'état de la projection n'importe où dans son arbre et sait s'il doit cacher sa fonctionnalité, la désactiver, ou la proposer. L'état se met à jour **tout seul, par événement**, sans qu'il ait à sonder quoi que ce soit.

**Bloqué par :** 03 — Projeter le sous-arbre vivant.

**Statut :** ready-for-agent

**La contrainte d'ancre, six états exercés sur device — elle est géométrique, pas visuelle :**

| état de l'hôte | fenêtre |
|---|---|
| à l'écran | **s'ouvre** |
| opacité nulle | **s'ouvre** |
| recouvert par un écran opaque plein cadre | **s'ouvre** |
| hors viewport | rien |
| taille nulle | rien |
| masqué | rien |

Opacité nulle et recouvrement par un écran de navigation sont **explicitement permis** — c'est ce qui sauve la forme de l'API : un hôte hissé au-dessus de la navigation peut être invisible, il doit seulement rester posé quelque part dans le viewport avec une surface non nulle.

- [ ] `usePictureInPicture()` expose l'état supporté / possible / actif, lisible n'importe où dans l'arbre.
- [ ] L'état se met à jour **par KVO côté natif**, donc en événementiel — **aucun sondage à payer**.
- [ ] `unavailabilityReason` est dérivé des booléens, **jamais deviné au-delà de ce qu'AVKit donne**.
- [ ] Sur simulateur, « supporté » est faux — le PiP n'y fonctionne pas du tout.
- [ ] La contrainte d'ancre est vérifiée sur device dans ses six états, et la règle « rectangle non nul dans les bounds de sa fenêtre, et non masqué » est documentée comme géométrique.
- [ ] La condition est **relue à chaque ouverture, jamais à l'armement** : un armement refusé se rattrape dès que l'ancre revient, un armement accepté ne garantit rien, et **le contrôleur n'est jamais invalidé** — donc aucun contrôleur à reconstruire, la possibilité remonte toute seule.
- [ ] **Réserve à énoncer dans la doc de l'état « possible »** : l'observable ne suit l'ancre **qu'à l'état inactif**. Fenêtre ouverte, il reste à vrai alors que l'ancre a disparu. Toute lecture comme « l'ancre est projetable » n'est valide que fenêtre fermée.
- [ ] **Mode d'échec documenté** : quand l'ancre disqualifie, iOS n'ouvre rien **et ne signale rien** — aucun démarrage, aucun échec de démarrage. C'est l'état de possibilité qui porte l'information, pas un callback.
- [ ] **Condition réelle et non lisible, documentée comme telle** : le réglage iOS « démarrage automatique du PiP » n'a aucun read public. Il ne se manifeste que par un démarrage qui n'arrive pas, indistinguable d'autre chose.
