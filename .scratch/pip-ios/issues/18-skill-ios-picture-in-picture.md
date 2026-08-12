# Cristalliser la skill `ios-picture-in-picture`

Type: task
Status: resolved
Blocked by: 08

## Question

Second alinéa du ticket `08`, sorti en ticket propre : c'est un artefact distinct de la spec, et rien n'y est à décider.

Les Notes de la carte posent la condition depuis la cartographie : la skill se cristallise **une fois l'architecture validée par du code réel**, pas avant — sinon ce n'est que de la doc Apple recopiée. La condition est remplie : quatre campagnes device, un prototype qui tourne, seize tickets fermés.

**Ce que la skill porte, et que la doc Apple ne dit pas** — c'est le seul critère de sélection :

- Le comportement d'AVKit **dépend du type de contrôleur PiP** : il s'approprie la session audio sur `AVPlayerViewController`, pas sur `AVPictureInPictureVideoCallViewController`. Toute la doc Apple décrit le premier.
- Un PiP actif maintient **à lui seul** le processus et le thread JS vivants, sans background mode ni session.
- `startPictureInPicture()` est un **abonnement permanent**, pas une commande, et n'ouvre rien au premier plan. `stopPictureInPicture()` ne désarme pas.
- La contrainte d'ancre est **géométrique, pas visuelle**, et relue à chaque ouverture.
- `isPictureInPictureSuspended` ne se lève jamais ; `backgroundTimeRemaining` est l'instrument du gel.
- Le mécanisme d'intégration Fabric : déplacer la vue-composant, jamais ses enfants, et pourquoi (`RCTViewComponentView.mm:184`).
- Device physique obligatoire, un seul PiP sur tout le système, jamais interactif.

**Ce qu'elle ne porte pas** : la doc Apple d'AVKit, que le modèle sait déjà lire — et l'API JSON `https://developer.apple.com/tutorials/data/documentation/<chemin>.json` y suffit, le HTML revenant vide.

À trancher en écrivant, pas avant : la frontière avec [`SPEC.md`](../../../SPEC.md). La spec dit ce que *cette lib* fait ; la skill dit ce qu'*iOS* fait. Les faits sont les mêmes, le cadrage non — dupliquer les deux ferait diverger deux copies.

Consulter `skill-creator` et `write-a-skill`.

## Answer

**La skill est écrite et installée** : `~/.agents/skills/ios-picture-in-picture/`, symlinkée dans `~/.claude/skills/` selon la convention du poste. Un `SKILL.md` de 131 lignes et trois références — 391 lignes en tout.

```
ios-picture-in-picture/
├── SKILL.md                      # le modèle de fonctionnement d'iOS
└── references/
    ├── react-native.md           # bras H, garde de démontage, layout, pièges Expo
    ├── device-harness.md         # instruments, règles de méthode, chiffres, conclusions retirées
    └── app-review.md             # ce qui est réellement opposable
```

### La frontière avec `SPEC.md`, tranchée

C'était la seule chose que le ticket laissait ouverte, et la règle retenue est une règle de **sujet grammatical**, pas de contenu :

> **La spec a pour sujet la lib et décide. La skill a pour sujet iOS et constate.**

En conséquence la skill ne nomme **jamais** `expo-picture-in-picture`, ni `<PictureInPicture>`, ni `autoEnter`, ni `placeholder`, ni le registre des cinq garanties, ni les planchers de version *de la lib*. Là où la spec écrit une décision, la skill écrit la contrainte de plateforme qui la motive — par exemple la spec décide « `stop()` détruit le contrôleur », la skill constate « `stopPictureInPicture()` ne désarme pas, seul détruire le contrôleur désarme ».

Le test appliqué à chaque paragraphe : *resterait-il vrai si la lib n'existait pas ?* Si non, il n'entre pas.

**Ce qui est délibérément dans les deux** — et c'est le prix assumé pour que la skill soit autoportante : les faits nus (tableau de l'ancre, table des ratios, chiffres de coût, mécanisme du bras H). Le risque de divergence est réel mais borné : ce sont des **mesures**, qui ne changeront que si quelqu'un remesure, auquel cas les deux doivent bouger ensemble. Les **décisions**, elles, ne vivent qu'à un seul endroit.

### Ce qui a été écarté

- **La doc Apple d'AVKit**, sauf là où elle induit en erreur — c'était le critère de sélection du ticket, appliqué tel quel. Le tableau d'ouverture de `SKILL.md` (deux `contentSource`, deux comportements) est la seule chose qui compte y être dite sur le lecteur.
- **Le récit de la carte** : aucun numéro de ticket, aucune chronologie de session. Un agent qui charge la skill n'a pas à savoir qu'il y a eu seize tickets.
- **Les liens vers `SPEC.md` et vers la carte** : la skill vit au niveau utilisateur, ces chemins n'existent pas depuis là. Elle est autoportante.

### Deux choix non demandés, à signaler

1. **Niveau utilisateur, pas projet.** La connaissance porte sur iOS, pas sur ce dépôt — la garder locale la rendrait inutile au chantier d'écriture de la lib, qui sera un autre répertoire.
2. **Rédigée en français**, comme la carte et la spec. Les déclencheurs de la `description` sont bilingues de fait : les identifiants AVKit, `Picture-in-Picture`, `React Native` s'écrivent pareil, et une phrase `Use when …` en anglais est ajoutée pour l'appariement.

### Reste

La skill n'a **jamais été exercée** — elle n'est validée que par relecture. Son premier vrai test sera le chantier d'écriture de la lib, qui dira ce qui manque. C'est l'étape 6 de `skill-creator`, et elle est hors de cette carte.
