# Protocole d'observation — ticket `09`

Asset du ticket [`09-observation-apps-temoins`](../issues/09-observation-apps-temoins.md).

**La question unique** : un contenu PiP **vivant** survit-il en arrière-plan sur iOS courant ? Et si oui, au prix de quoi — son audible, session silencieuse activée, ou rien du tout ?

Deux pistes indépendantes. La piste 1 manipule la variable, la piste 2 l'observe dans la nature. Chacune vaut seule ; les deux ensemble se contrôlent mutuellement.

---

## Préalables

- Metro debout, app installée sur l'iPhone (iOS 26.5.2), build Xcode — **pas Expo Go**.
- Une horloge externe (le Mac) pour la piste 2. Pour la piste 1 l'app mesure elle-même.
- **Ne jamais dépasser 15 minutes d'arrière-plan** : la vidéo dure 900 s, au-delà le compteur s'arrête et produit un faux « gelé ».
- Réglages → Général → Images dans l'image → « Démarrer automatiquement » activé.

---

## Piste 1 — expérience contrôlée (notre app)

### T0 — smoke test (30 s)

Ouvrir l'app. Attendu : **`PiP supporté : oui`** en haut, et le compteur qui défile dans la vue intégrée.

- `PiP supporté : NON` → vous êtes sur le simulateur, pas sur le device.
- Compteur figé → l'asset n'est pas chargé, me le signaler.

### Boucle commune à chaque bras

1. Appuyer sur le bouton du bras. La fenêtre PiP s'ouvre.
2. **Noter la valeur du compteur** au moment de partir.
3. Balayer vers le haut, ouvrir Safari en plein écran.
4. **À 60 s : fixer la fenêtre PiP 30 secondes en continu, sans toucher l'écran.** Le dégradé bouge-t-il à chaque frame ? Le compteur avance-t-il de seconde en seconde ?
5. Pendant l'attente, ouvrir le centre de contrôle : **« Now Playing » affiche-t-il l'app ?**
6. À 3 minutes, revenir dans l'app. **Lire le verdict affiché.**

**Le rattrapage au réveil ne menace pas cette piste.** `currentTime` d'`AVPlayer` est l'horloge de lecture réelle : elle ne peut que s'arrêter puis reprendre, jamais sauter en avant. Le verdict chiffré de l'étape 6 est donc ici une preuve de premier ordre — au contraire de la piste 2, où le compteur d'une app tierce peut être recalculé depuis une date stockée. L'étape 4 reste utile pour dater le moment du gel, mais elle n'est pas indispensable sur cette piste.

**Les mesures se logguent toutes seules.** Chaque bras émet dans Metro une ligne `[PIP] RESULT arm=… dWall=… dVideo=… ratio=…`, que je lis directement. Vous n'avez rien à recopier pour la piste 1.

### T1 — bras C : son audible *(témoin positif)*

Vidéo non muette, session activée, **bip de 880 Hz toutes les 2 secondes**.

À noter en plus : entendez-vous les bips depuis l'autre bout de la pièce pendant les 3 minutes ?

> **Si C gèle, arrêtez tout.** Le protocole est cassé et A et B ne veulent plus rien dire. Signalez-le-moi.

### T2 — bras A : muet, session **non activée** *(le falsificateur)*

`setActive(true)` n'est jamais appelé. Catégorie `.playback` configurée, rien de plus — exactement la condition que l'ingénieur DTS du ticket `04` prétend insuffisante.

À noter en plus : lancer de la musique (Musique / Spotify), **puis** armer le bras. La musique continue-t-elle ?

### T3 — bras B : muet, session **activée** *(le décisif)*

`audioMixingMode = doNotMix` → `setActive(true)` est appelé, sans qu'aucun son ne sorte. C'est très exactement ce que fait `UIPiPView` (ticket `03`).

À noter en plus : même test musique. Attendu ici, à l'inverse de A : la musique se coupe.

Si A survit, B ne fait que confirmer (B est plus permissif que A) — passez vite. Si A gèle, **B est le test le plus important de toute la carte**.

### Table d'interprétation

| C | A | B | Ce que ça tranche |
|---|---|---|---|
| continue | **continue** | continue | **L'amendement du ticket `04` est faux.** Une session simplement *configurée* suffit. Le contrat envers l'app hôte se desserre au maximum. |
| continue | gelé | **continue** | **Le DTS a raison, et on tient la recette** : session activée, silencieuse. Cas `UIPiPView`. Contrat vivable : la lib active une session muette elle-même. |
| continue | gelé | gelé | **Son audible obligatoire.** Cible v1 réduite aux apps média. Conclusion la plus contraignante de la carte. |
| **gelé** | — | — | Protocole cassé. Ne rien conclure. |

**Réserve à garder en tête** : `AVPlayerViewController` gère peut-être sa session par-dessus `expo-video`. Un résultat positif est un indice fort, pas une preuve transposable telle quelle à la route A (vues natives arbitraires). D'où la piste 2.

---

## Piste 2 — apps témoins (boîtes noires)

Deux apps en vente qui font déjà ce que la lib veut faire, remises à jour en octobre 2025.

- [Pop Out Timer Stopwatch Clock](https://apps.apple.com/us/app/pop-out-timer-stopwatch-clock/id1352722326) — **priorité**, son contenu est indiscutablement vivant.
- [Picture in Picture Notes](https://apps.apple.com/us/app/picture-in-picture-notes-pip/id1618652473) — contenu statique, gratuit.

### O1 — survie en arrière-plan *(l'observation qui compte)*

Lancer le chronomètre, le passer en PiP, quitter l'app, ouvrir Safari. Attendre **3 minutes** montre en main.

> ⚠️ **Le piège du rattrapage.** Un chrono qui affiche la bonne valeur *à l'instant où vous regardez* peut l'avoir recalculée au réveil depuis une date de départ stockée — sans avoir jamais tourné. **La seule preuve valable est de fixer la fenêtre 30 secondes en continu, au milieu de l'attente, et de voir les chiffres changer sous vos yeux.**

### O2 — au prix de quoi ?

Si ça continue : volume à fond, entend-on quelque chose ? « Now Playing » au centre de contrôle ? Tester en **mode silencieux physique**, puis **avec de la musique déjà en cours** — coupée (session non mixable) ou maintenue (mixable) ?

### O3 — interactivité

Toucher un bouton *du contenu de l'app* dans la fenêtre PiP. Attendu : rien (ticket `01`, cité d'Apple). Ne pas confondre avec les contrôles système de lecture, qui eux sont toujours actifs.

### O4 — FaceTime

PiP actif, lancer un appel FaceTime depuis une autre app. La fenêtre survit ou meurt ? C'est la régression [forum 792440](https://developer.apple.com/forums/thread/792440), rapportée sur iOS 18 et sans réponse d'Apple — vous êtes sur 26. Faisable aussi avec notre app.

### O5 — rendu : net ou pixelisé ?

Capture d'écran de la fenêtre PiP, puis zoom dans Photos. Texte **net** → vues natives (route A). Texte **pixelisé / rééchelonné** → rastérisation (route B), comme `UIPiPView` et `swiftui-pipify`.

*Ne s'observe que sur les témoins.* Notre app affiche une vidéo, toujours rastérisée par nature : l'observation n'y a aucun sens.

### O6 — fenêtre

Taille, ratio, redimensionnement au pincement, positions d'ancrage. Contraintes qui alimenteront l'API du ticket `07`.

### O7 — le delta entre les deux apps

Même passe, en accéléré, sur *Picture in Picture Notes*. Son contenu est statique : **l'écart de comportement entre les deux apps est lui-même une information**. Si le contenu statique survit et le chrono gèle, la ligne de partage est le besoin de mise à jour, pas le PiP.

---

## À me remonter

Piste 1 — les chiffres arrivent seuls par Metro. Il ne me manque que ce que la machine ne voit pas, pour chaque bras :

- « Now Playing » présent au centre de contrôle ?
- musique d'une autre app coupée ou maintenue ?
- son audible (bras C : entendez-vous les bips) ?

Piste 2 :

- O1 : les chiffres changeaient-ils sous vos yeux, oui ou non ?
- O2 à O7, dans l'ordre où ça vient. Captures bienvenues, surtout pour O5.

Si vous ne devez faire que deux choses : **le bras A** et **O1**.
