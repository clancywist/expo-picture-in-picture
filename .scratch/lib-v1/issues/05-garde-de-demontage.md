# 05 — Garde de démontage — garantie 4

**Parent :** [Écrire la lib `expo-picture-in-picture`](../../issues/01-ecrire-la-lib-expo-picture-in-picture.md)

**Ce qu'il faut construire :** un développeur démonte son hôte — logout, changement de route, remontage à chaud — **pendant que la fenêtre PiP est ouverte**, et son app survit. Sans cette garde, l'app plante en Debug et se corrompt en silence en Release.

C'est la garantie la moins spectaculaire et la plus importante : **sans elle, le bug est invisible en production.**

**Bloqué par :** 04 — Rendre la vue à l'app. La garde et la restitution sur fermeture sont la *même* opération « remettre la vue en place » : l'écrire une fois, ici la réutiliser.

**Statut :** ready-for-agent

**L'implémentation prouvée par le prototype** — elle encode l'ordonnancement plus précisément que la prose ne le peut :

```tsx
useLayoutEffect(() => () => { void NativeModule.prepareUnmount() }, [])
```

**Pourquoi l'`async` suffit** : le cleanup court dans `commitMutationEffects`, **avant** que Fabric n'empile sa transaction de démontage sur la main queue. Un bloc posté depuis ce cleanup arrive donc encore avant le démontage natif. Marge relevée : **5 à 7 ms**. Ordre observé à chaque cycle : entrée de la garde → remise en place → démontage Fabric.

- [ ] Démonter l'hôte pendant que la fenêtre est projetée **remet la vue en place avant** de laisser le démontage se poursuivre.
- [ ] Vérifié en build **Debug**, assertion Fabric vivante — c'est l'oracle, et en Release une violation se vide en silence sans rien signaler.
- [ ] Le contre-test existe : **sans la garde, ça plante**, avec le message d'assertion Fabric qui nomme les deux vues. Référence : 7 démontages avec garde → 7 survies ; 2 sans garde → 2 crashes.
- [ ] Le registre des cinq garanties de mécanisme est complet à l'issue de ce ticket, et la suite device les exerce toutes.
- [ ] **Les deux modes d'échec sont documentés côte à côte**, parce qu'ils ne se ressemblent pas : Debug plante bruyamment, Release se vide en silence.
