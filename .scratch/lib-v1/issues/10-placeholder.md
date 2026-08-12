# 10 — Placeholder

**Parent :** [Écrire la lib `expo-picture-in-picture`](../../issues/01-ecrire-la-lib-expo-picture-in-picture.md)

**Ce qu'il faut construire :** pendant que le contenu est parti dans la fenêtre PiP, l'écran de l'app ne garde pas un trou : le développeur y affiche ce qu'il veut — « Lecture dans la fenêtre flottante… » — et l'espace reste réservé, sans saut de mise en page.

**Bloqué par :** 07 — État observable et contrainte d'ancre.

**Statut :** ready-for-agent

**Entièrement JS, aucune surface native ajoutée** : une vue externe garde le slot de layout, la vue native part, le placeholder se superpose en absolu. **Aucun risque pris sur le mécanisme prouvé** — c'est la raison d'être de ce découpage, et la contrainte à respecter.

- [ ] La prop `placeholder` est optionnelle, rendue par-dessus l'emplacement libéré tant que la projection est active.
- [ ] Le défaut est **le trou nu** — l'app garde un espace aux dimensions de l'élément, sans contenu de remplacement.
- [ ] Le slot de layout est conservé pendant la projection : aucun saut de mise en page à l'ouverture ni à la fermeture.
- [ ] Le placeholder disparaît à la fermeture, quel que soit le chemin de fermeture.
- [ ] **Aucune surface native n'est ajoutée par ce ticket** — c'est vérifiable et c'est une contrainte, pas une observation.
- [ ] Couvert au **seam C** (Jest, module natif mocké) : le slot est gardé, le remplacement se superpose, il disparaît à la fermeture.
