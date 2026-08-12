# Signaler le gel à l'app hôte : `onSuspend` / `onResume` ?

Type: grilling
Status: resolved
Blocked by: —

## Question

Graduation du ticket `13`, qui a rendu la question décidable en trouvant l'instrument. La condition qui gèle le contenu est connue — **le device verrouillé, et rien d'autre** — et elle est détectable en API publique : `backgroundTimeRemaining` vaut l'infini device déverrouillé, passe à une valeur finie dans la seconde qui suit le verrouillage, et la suspension tombe une dizaine de secondes plus tard.

Le ticket `13` s'arrête là exprès. Ce qui reste n'est pas une mesure, c'est un arbitrage sur la surface publique arrêtée au ticket `07`.

**Le prix.** Rien ne notifie ce changement : il faut le sonder. Une lib qui expose `onSuspend` impose donc un timer permanent à toute app qui l'utilise, pour un événement qui ne survient qu'au verrouillage. À quelle cadence, et est-ce que ça vaut son coût — le ticket `11` a chiffré la fenêtre à ~2 % de CPU, et un instrument qui pèserait dans cet ordre de grandeur se remarquerait.

**L'asymétrie.** `onSuspend` est un préavis — il se tire avant la suspension, donc il peut partir. `onResume` n'a pas d'émetteur : le processus repart sans que rien ne le lui dise, et la lib ne peut que constater après coup un saut d'horloge. Deux événements de nature différente sous un nom symétrique, ou un seul, ou aucun.

**La question sous-jacente : qu'en ferait l'app hôte ?** Une fenêtre gelée pendant que l'utilisateur a le téléphone verrouillé dans sa poche n'a peut-être aucune conséquence à traiter. Si personne ne sait quoi faire du callback, le contrat `06` — « ne rien promettre qu'on ne tienne » — dit de ne pas l'exposer et de documenter la limite en prose.

À trancher pour la spec `08` : l'énoncé de la limite (elle y entre de toute façon), et si `PipState` gagne un champ, l'API un callback, ou ni l'un ni l'autre.

## Correction aux deux prémisses du ticket

Les deux objections que le ticket avançait contre l'exposition sont fausses, et il faut le dire avant la décision pour qu'on ne croie pas qu'elle repose dessus.

UIKit publie deux notifications documentées, sur la condition exacte que le `13` a isolée :

| API | Apple |
|---|---|
| [`protectedDataWillBecomeUnavailableNotification`](https://developer.apple.com/documentation/uikit/uiapplication/protecteddatawillbecomeunavailablenotification) | « posts **shortly before** protected files are locked down and become inaccessible » |
| [`protectedDataDidBecomeAvailableNotification`](https://developer.apple.com/documentation/uikit/uiapplication/protecteddatadidbecomeavailablenotification) | « posts when the protected files become available » |
| [`isProtectedDataAvailable`](https://developer.apple.com/documentation/uikit/uiapplication/isprotecteddataavailable) | « `false` **if data protection is enabled and the device is currently locked** » |

- **« Rien ne notifie ce changement : il faut le sonder »** — faux. Le canal est événementiel, aucun timer permanent n'est requis, et le prix que le ticket mettait en balance n'existe pas.
- **« `onResume` n'a pas d'émetteur »** — faux. Le déverrouillage en a un. L'asymétrie que le ticket décrivait n'existe pas non plus.

Deux réserves à ne pas écraser : la corrélation entre la protection des données et l'expiration de l'assertion d'arrière-plan est **plausible et non mesurée** — c'est de la lecture de doc, du même niveau de preuve que les deux conclusions que cette carte a déjà retirées (bras A du `09`, exclusion premier plan / PiP du `12`) ; et sur un device **sans code de déverrouillage**, `isProtectedDataAvailable` reste `true` en permanence, donc rien ne serait publié alors que le verrou suspendrait quand même.

## Answer

**La lib n'expose rien. `PipState` ne gagne aucun champ, l'API aucun callback. La limite entre dans la spec `08` en prose.**

La décision ne tient pas au prix — il s'est effondré — mais aux deux questions qui restaient :

- **Aucun usage actionnable.** Le gel ne survient que device verrouillé, c'est-à-dire quand personne ne regarde la fenêtre, et la reprise est exacte (460 puis 2 746 ticks sans un numéro sauté au `13`). Une app qui veut resynchroniser une horloge au réveil le fait déjà avec `AppState`, sans PiP. Le seul usage propre au PiP — écrire « en pause » dans la fenêtre pendant le préavis — est un piège : le `13` a relevé que les valeurs finies de `backgroundTimeRemaining` sont bruitées (4, 3, 2, 29, 28, 1, 25…), donc rien ne garantirait que l'image parte avant le gel.
- **Hors périmètre.** Le gel n'est pas un fait du PiP : c'est le cycle de vie iOS, déclenché par le verrou, qui frapperait l'app à l'identique sans aucune fenêtre ouverte. Le mécanisme est public et tient en trois lignes d'`addObserver` que l'app écrit sans nous. Réexporter ça sous un nom à nous ajoute une surface à maintenir, une réserve à documenter et une campagne device à produire, pour zéro capacité neuve. Même arbitrage que le refus du mode headless au `06` et l'absence de `willStart`/`willStop` au `07`.

### Vocabulaire — « suspendu » et « figée » ne désignent pas la même chose

**`isPictureInPictureSuspended` existe déjà dans AVKit, il ne désigne pas ça, et il est resté à `0` sur deux campagnes entières** (976 échantillons au `12`, la course complète du `13`). Nommer le gel « suspended » dans une lib qui enveloppe AVKit réutiliserait un terme du framework à contre-sens.

- **Processus suspendu** — la cause, côté système.
- **Fenêtre figée** — l'effet, côté utilisateur.

Deux mots, deux référents, aucun recouvrement avec le vocabulaire d'AVKit. La spec nomme la cause et décrit l'effet.

### Ce qui entre dans la spec `08`

> **Suspension du processus.** Quand le device est verrouillé, iOS suspend le processus de l'app une dizaine de secondes plus tard, fenêtre PiP ouverte ou non. La fenêtre reste alors affichée, figée sur sa dernière image ; le contenu cesse d'être mis à jour jusqu'au déverrouillage, où il reprend exactement où il s'était arrêté. Mesuré sur iPhone 17 Pro Max / iOS 26.5.2, deux épisodes de 175 s et 180 s, aucun tick perdu à la reprise.
>
> Aucune autre condition observée ne fige la fenêtre — ni l'écran éteint seul, ni la fenêtre rangée contre le bord, ni une app en plein écran par-dessus. **Observé, non garanti** : trois provocations de 3 min et 45 min déverrouillées, c'est une absence d'observation, pas une preuve d'impossibilité.
>
> Une app qui a besoin de détecter la condition s'abonne elle-même à `protectedDataWillBecomeUnavailableNotification` / `protectedDataDidBecomeAvailableNotification`. **Non vérifié sur device**, et silencieux sur un device sans code de déverrouillage.

Le « observé, non garanti » applique la règle du contrat `06` : les mesures entrent comme **observations datées, pas comme engagements**. Le « non vérifié sur device » est le prix assumé de donner un pointeur utile sans payer une campagne pour une note en marge d'une capacité qu'on a décidé de ne pas offrir.

### Effet sur la surface d'API

`isSuspended` retiré de [`assets/07-api-publique.tsx`](../assets/07-api-publique.tsx) — sorti au `12`, sans remplaçant ici ; l'asset le déclarait encore avec un commentaire renvoyant à une instruction sur device qui a eu lieu et a conclu par la négative. Un fichier typecheké qui porte un champ mort est un piège pour le `08`, qui est un assemblage et ne devrait pas corriger ses sources en chemin. L'exclusion `onSuspend`/`onResume` est versée à la section « Hors surface, à dessein ».
