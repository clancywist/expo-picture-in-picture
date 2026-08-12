# 09 — Ratio de la fenêtre

**Parent :** [Écrire la lib `expo-picture-in-picture`](../../issues/01-ecrire-la-lib-expo-picture-in-picture.md)

**Ce qu'il faut construire :** la fenêtre PiP adopte **la forme de l'élément tel qu'il apparaît dans l'app** — ce que le développeur voit en place est ce qui part dans la fenêtre. Et s'il lui faut une barre plate ou une vignette haute, il impose un ratio et l'obtient.

**Bloqué par :** 03 — Projeter le sous-arbre vivant.

**Statut :** ready-for-agent

**iOS respecte le ratio à ~0,5 % et ne clampe pas** — mesuré sur device :

| slot demandé | fenêtre accordée | ratio demandé | ratio rendu |
|---|---|---|---|
| 200 × 100 | 209 × 104 | 2,000 | 2,010 |
| 440 × 478 | 192 × 209 | 0,920 | 0,919 |
| **390 × 72** | **418 × 77** | 5,417 | 5,429 |
| **120 × 300** | **145 × 363** | 0,400 | 0,399 |

Une barre très plate comme une vignette très haute sont accordées. iOS choisit librement l'échelle — de 145 à 418 px de large sur ces relevés.

`AVPictureInPictureVideoCallViewController` est un `UIViewController` nu : **`preferredContentSize` est le seul levier de taille**.

- [ ] Le ratio par défaut est **dérivé du slot mesuré** dans l'app.
- [ ] La prop `aspectRatio` prend le pas sur la dérivation quand elle est fournie.
- [ ] **Contrainte d'implémentation : ne jamais armer le contrôleur dans le tick du montage.** Le slot est mesuré à **0×0 trois fois sur trois** au premier layout, et un run antérieur a même donné une vue qui n'existait pas encore.
- [ ] La dérivation a lieu **après le premier layout**, avec **repli sur un ratio par défaut** si le slot est encore nul.
- [ ] Vérifié sur device sur au moins deux formes extrêmes — une barre plate et une vignette haute — pour prouver l'absence de clamp.
