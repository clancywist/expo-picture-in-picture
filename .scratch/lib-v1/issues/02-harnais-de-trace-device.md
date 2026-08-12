# 02 — Harnais de trace device

**Parent :** [Écrire la lib `expo-picture-in-picture`](../../issues/01-ecrire-la-lib-expo-picture-in-picture.md)

**Ce qu'il faut construire :** un mainteneur lance une course sur son iPhone, la termine, tire un fichier de trace du device et le dépouille hors ligne — et obtient un verdict lisible sur ce qui s'est passé, y compris si l'app s'est bloquée ou a perdu le réseau pendant la course.

C'est le prefactor qui achète la vérifiabilité de tous les tickets suivants : sans lui, aucune des cinq garanties de mécanisme n'est prouvable. Prior art intégral dans le harnais du prototype — à reprendre, pas à réinventer.

**Bloqué par :** 01 — Squelette du package et app d'exemple sur device.

**Statut :** ready-for-agent

- [ ] La trace est un **fichier écrit sur le device**, pas un flux réseau : elle survit à la perte du Wi-Fi et à une app bloquée.
- [ ] Marqueurs **JS et natifs dans le même fichier**, horodatés sur une base commune, ordonnables sans ambiguïté.
- [ ] Un tirage par `devicectl copy from` et un dépouillement hors ligne qui produit un verdict, pas un mur de lignes.
- [ ] Le dépouillement détecte les ticks manquants et les numéros sautés — c'est la mesure de vivacité de toute la suite.
- [ ] Une course de démonstration passe de bout en bout sur device physique.

**Les quatre règles de harnais, payées au prix de conclusions retirées — à inscrire dans l'outil, pas seulement dans une doc :**

- [ ] **Un instrument ne contamine pas sa propre mesure.** Un échantillonneur posé sur le run loop principal a été affamé par la saturation qu'il mesurait et s'est tu **en laissant une trace d'apparence normale** — un faux négatif parfait. L'outil doit rendre ce cas détectable.
- [ ] **Le geste de l'opérateur ne peut pas changer la variable mesurée.** L'ancre vivait dans un `ScrollView` et atteindre les boutons la sortait du viewport : deux courses ont mesuré « hors écran » en croyant mesurer « à l'écran ». Les commandes de course ne doivent jamais déplacer l'ancre.
- [ ] **Aucune séquence à étapes pilotée par `setTimeout` JS** — il gèle avec le processus, exactement le cas que ces courses instruisent. Piloter par des appuis.
- [ ] **Toute mesure est bornée au domaine de validité de son canal.** Quitter le Wi-Fi arrête une trace HTTP net et **imite parfaitement un blocage**.

**Dette connue à traiter ici :** le harnais du prototype fuit ~0,9 MB/min au repos, au premier plan, fenêtre fermée, cause non identifiée. Sans effet sur les garanties, mais toute mesure mémoire future exige de la réparer d'abord — la réparer ou la documenter explicitement comme non réparée.
