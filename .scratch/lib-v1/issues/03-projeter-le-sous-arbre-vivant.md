# 03 — Projeter le sous-arbre vivant — garanties 1 & 2

**Parent :** [Écrire la lib `expo-picture-in-picture`](../../issues/01-ecrire-la-lib-expo-picture-in-picture.md)

**Ce qu'il faut construire :** un développeur arme la projection de façon déclarative, passe l'app en arrière-plan, et **la fenêtre PiP s'ouvre avec son contenu React dedans — qui continue de se mettre à jour**. Il peut monter et démonter des enfants pendant la projection sans rien casser. C'est le cœur de la lib : tout le reste est du confort autour.

**Bloqué par :** 02 — Harnais de trace device.

**Statut :** ready-for-agent

**Le mécanisme, qui se joue sur une ligne :**

> **On déplace la vue-composant `ExpoView` elle-même dans le view controller PiP. On ne déplace jamais ses enfants.**

L'assertion de Fabric compare le superview de l'enfant **à son parent React**, pas à un emplacement absolu. Comme la vue Expo *est* la vue-composant Fabric, emmener la vue-hôte laisse aux enfants le superview que React leur croit, où que la vue atterrisse — l'assertion est vraie par construction. Verser les enfants (le mécanisme de la lib RN dominante) **bloque l'app en Debug** au premier démontage et **se vide en silence en Release** : c'est disqualifié, pas déconseillé.

- [ ] `autoEnter` arme la projection dès le montage de l'hôte.
- [ ] Le passage en arrière-plan ouvre la fenêtre, et le sous-arbre React **y rend et continue d'y ticker** — garantie 1, prouvée par la trace sur une course longue.
- [ ] Monter et démonter des enfants du sous-arbre projeté est légal et sans incident — garantie 2, en build **Debug**, assertion Fabric vivante.
- [ ] Le layout se recale des deux côtés : la vue projetée se recale sur les bounds de son hôte de projection tant qu'elle est projetée, et la vue-hôte côté PiP recale ses sous-vues **à chaque passe** — nécessaire parce qu'elle reçoit la vue projetée *avant* la moindre passe de layout, quand ses bounds sont encore nulles.
- [ ] **`startPictureInPicture()` n'est jamais appelé.** La lib pose le drapeau d'auto-inline et rien d'autre. La contrainte est écrite dans le code **comme décision motivée**, sinon un futur contributeur la défera en croyant simplifier.
- [ ] La lib **ne pose, ne délègue et ne lit aucune session audio**. AVKit ne se l'approprie pas sur cette route — contrairement à `AVPlayerViewController`, où il coupe la musique de l'utilisateur sans qu'un son soit émis.
- [ ] `onStart` est tiré à l'ouverture.
- [ ] La doc du composant énonce qu'armer **n'ouvre pas** la fenêtre au premier plan : elle s'ouvre *pendant la transition* vers l'arrière-plan.
- [ ] Aucune seconde racine React n'est créée — l'arbre reste unique, donc le contenu projeté garde le contexte et l'état de l'app hôte.

**Réserve d'implémentation héritée, à documenter et non à résoudre :** les enfants gardent les dimensions calculées pour la géométrie d'origine, pas pour celle de la fenêtre. Non résolu en amont, testé seulement sur un hôte de taille fixe.
