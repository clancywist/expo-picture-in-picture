# Rédaction de la spec

Type: task
Status: resolved
Blocked by: 06, 07, 11, 12, 13, 14, 15, 16, 17

## Question

Rien à décider ici : c'est l'assemblage de l'artefact de destination, une fois toutes les décisions prises. Le ticket existe pour que la carte ait une fin explicite.

Rassembler en un document unique, prêt à être remis à l'implémentation :

1. Le problème et le cas d'usage cible.
2. L'architecture native retenue, avec la justification de l'arbitrage entre routes et le lien vers le prototype qui la prouve.
3. L'API publique arrêtée en `07`.
4. Le contrat lib ↔ app hôte arrêté en `06`, prérequis et limites compris.
5. Les contraintes App Review et ce que la lib doit documenter à ses utilisateurs.
6. Ce qui est explicitement hors périmètre v1, Android en tête.

Puis, seulement à ce moment, cristalliser la skill `ios-picture-in-picture` à partir de ce qui aura réellement été appris en écrivant le prototype — pas de la doc Apple recopiée.

## Answer

**La spec est écrite : [`SPEC.md`](../../../SPEC.md), à la racine du dépôt de travail plutôt que dans les assets de la carte — c'est l'artefact de destination, pas une pièce de ticket.** Huit sections, les six demandées plus les notes d'implémentation et la provenance.

L'assemblage a fait apparaître trois choses que les tickets pris un à un ne montraient pas.

### 1. Une décision restait à prendre, et elle n'était portée par aucun ticket

**`autoEnter`, `start()` et `stop()` désignent le même armement natif.** Le contrat `06` avait retenu « automatique en opt-in par élément **plus** manuel », en croyant à deux comportements ; le `14` a établi qu'aucun observable ne les distingue et le `17` que la lib n'arme jamais que `canStartPictureInPictureAutomaticallyFromInline`. Il ne reste donc qu'un seul mécanisme sous trois surfaces — déclarative au montage, impérative ensuite. La spec le pose explicitement (§3.3), avec la phrase que le `17` interdit d'écrire tenue à l'écart.

C'est la seule chose que ce ticket a eu à trancher, et elle était invisible tant qu'on ne rapprochait pas `06`, `14` et `17` dans le même paragraphe.

### 2. Deux points de l'asset `07` étaient périmés — corrigés à la source

Le `15` avait posé la règle : le `08` est un assemblage et ne doit pas corriger ses sources en chemin, donc les sources doivent être à jour. Deux commentaires de [`assets/07-api-publique.tsx`](../assets/07-api-publique.tsx) dataient d'avant le `14` et le `16` :

- `start()` / `stop()` étaient documentés en « contrôle manuel », c'est-à-dire en commandes. Réécrits en armement / désarmement, avec la mention que `stop()` n'est pas un passe-plat.
- `onRestoreRequested` disait « l'utilisateur a tapé *revenir à l'app* dans la fenêtre », alors qu'il n'y a pas de bouton — la fenêtre entière l'est.

### 3. Le registre des garanties gagne une cinquième ligne

Le contrat `06` en énumérait quatre. Le `16` en a produit une cinquième sans le dire ainsi : **une fenêtre ouverte survit à la disparition de son ancre**. C'est elle qui rend la forme du `07` viable — naviguer ailleurs pendant la projection ne ferme pas la fenêtre — et elle méritait d'entrer dans le registre plutôt que de rester dans le corps d'un ticket.

### Ce qui n'entre pas dans la spec, et pourquoi

- **Les 87 % de CPU du bras M60** — artefact de `requestAnimationFrame`, publié comme avertissement à l'utilisateur (§4.7) et jamais comme coût du PiP.
- **Les 32 MB/h de dérive mémoire** du `11` — retirés par le `13`, c'était la pente de la sonde.
- **L'anomalie du `16`** (appel explicite seul, ancre = slot, rien ne s'ouvre) — hors du chemin de la lib depuis le `17`, mentionnée seulement comme motif de la décision « ne jamais appeler `startPictureInPicture()` ».
- **Le partage de responsabilités App Review du `04`** — caduc, il n'y a plus de responsabilité à partager.

Une section 8 « Provenance » liste les **cinq conclusions retirées** en cours de carte, pour qu'un lecteur qui retrouve une de ces phrases dans un ticket sache qu'elle est morte.

### Ce que ce ticket laisse ouvert

**La cristallisation de la skill `ios-picture-in-picture`**, second alinéa de ce ticket, n'est pas faite : c'est un artefact distinct, pas une décision, et la carte ne résout qu'un ticket par session. Graduée en ticket [`18`](18-skill-ios-picture-in-picture.md), qui absorbe la case de brouillard correspondante.
