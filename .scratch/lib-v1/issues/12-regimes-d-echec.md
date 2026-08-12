# 12 — Régimes d'échec

**Parent :** [Écrire la lib `expo-picture-in-picture`](../../issues/01-ecrire-la-lib-expo-picture-in-picture.md)

**Ce qu'il faut construire :** quand le développeur s'est trompé, il l'apprend tout de suite, avec un message qui nomme **la cause et le correctif** — il répare en une lecture. Quand c'est l'environnement qui ne s'y prête pas, rien n'explose : il lit un état et décide lui-même quoi montrer à son utilisateur.

**Bloqué par :** 08 — `start()` et `stop()` impératifs.

**Statut :** ready-for-agent

**Les deux familles sont séparées par nature, pas par sévérité.** Une New Architecture désactivée ne se répare pas toute seule : la présenter comme une indisponibilité ordinaire enverrait le développeur chercher un bug d'environnement là où il a oublié une ligne.

**Erreurs de développeur → échec bruyant et immédiat, en dev comme en prod :**

- [ ] Expo Go — un module natif y est interdit.
- [ ] New Architecture désactivée.
- [ ] Hôte absent au moment d'un armement impératif.
- [ ] **Second hôte monté** — un seul hôte par app, en monter deux est une erreur de développeur, bruyante.
- [ ] Vue projetée sans superview.
- [ ] Config plugin absent.
- [ ] Chaque message nomme **la cause et le correctif**, et est vérifié comme tel.

**Conditions d'environnement → jamais d'exception, un état lisible :**

- [ ] Simulateur — le PiP n'y fonctionne pas du tout.
- [ ] Un autre PiP déjà actif : **un seul PiP sur tout le système**.
- [ ] Ancre hors viewport, de taille nulle ou masquée.
- [ ] Indisponibilité pour toute autre raison.
- [ ] Aucune de ces conditions ne lève d'exception ni ne rejette une promesse.

- [ ] La détection du second hôte est couverte au **seam C** (Jest, module natif mocké).
- [ ] `onStartFailed` est câblé — **avec sa limite documentée** : il ne se déclenche pas sur le chemin de l'ancre disqualifiée, où iOS n'ouvre rien et ne signale rien.
