# 11 — `rAF` : mesurer, décider, trancher

**Parent :** [Écrire la lib `expo-picture-in-picture`](../../issues/01-ecrire-la-lib-expo-picture-in-picture.md)

**Ce qu'il faut construire :** un développeur qui anime son contenu projeté ne découvre pas en production qu'il vide la batterie de ses utilisateurs. Ce ticket tranche **ce que la lib fait** de la pathologie — et applique la décision.

> **C'est le seul point de la spec qui n'est pas décidé.** `SPEC.md` §4.7 le laisse explicitement ouvert : « neutraliser la boucle (ou orienter vers Reanimated, qui ne passe pas par le thread JS) est un chantier d'implémentation à ouvrir ».

**Bloqué par :** 03 — Projeter le sous-arbre vivant.

**Statut :** ready-for-agent

**La pathologie, mesurée sur le prototype :**

> **`rAF` n'est pas cadencé sur le vsync quand l'app est en arrière-plan : il reboucle aussi vite que le thread JS le permet — ~119 000 tours/s.**

C'est ce qui a produit les **87,4 % de CPU** d'un bras du prototype, qui **ne sont pas le prix du 60 fps** : le même rendu natif à 60 fps sans boucle rAF coûte **2,5 %**. La différence est entièrement une pathologie de la boucle d'animation JS.

**L'arbitrage à rendre :** neutraliser silencieusement changerait un comportement visible de l'app que la lib ne possède pas ; ne rien faire laisse une trappe à batterie. Une troisième voie existe — avertir au runtime en dev quand une boucle rAF tourne dans le contenu projeté en arrière-plan.

**Note de séquencement :** la spec demandait de trancher *avant* d'écrire la couche React. C'est impraticable — on ne mesure pas la pathologie sans projection qui tourne. L'inversion est assumée, et **ce ticket a le droit d'amender le composant hôte** déjà écrit au ticket 03.

- [ ] La pathologie est reproduite sur device avec le harnais, et le rapport CPU boucle-JS contre rendu-natif est confirmé ou corrigé.
- [ ] La décision est prise, **écrite avec son motif**, et appliquée — qu'elle implique du code ou seulement de la doc.
- [ ] Si la décision est de neutraliser : le comportement est documenté comme une intervention de la lib, et le développeur peut s'y soustraire.
- [ ] La doc publique avertit qu'une animation JS pilotée par `rAF` dans le contenu projeté brûle la batterie en arrière-plan, et oriente vers un chemin d'animation qui ne passe pas par le thread JS.
- [ ] **Le chiffre de 87,4 % n'entre pas dans la doc comme coût du PiP.** C'est un artefact, et le publier tel quel discréditerait les relevés honnêtes du ticket 13.
