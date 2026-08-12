# 08 — `start()` et `stop()` impératifs

**Parent :** [Écrire la lib `expo-picture-in-picture`](../../issues/01-ecrire-la-lib-expo-picture-in-picture.md)

**Ce qu'il faut construire :** un développeur branche un bouton « épingler / dépingler » sur la projection. Le bouton s'active et se désactive tout seul selon l'état, et l'utilisateur choisit quand la fenêtre le suit — au lieu de la subir à chaque sortie de l'app.

**Bloqué par :** 06 — Désarmer pour de bon ; 07 — État observable et contrainte d'ancre.

**Statut :** ready-for-agent

**Ce que la doc doit dire sans ambiguïté, parce que c'est contre-intuitif :**

> **`start()` arme, il ne projette pas.** La fenêtre s'ouvre au prochain passage en arrière-plan, **jamais au premier plan**.

**`autoEnter`, `start()` et `stop()` désignent le même armement** — il n'y a qu'un seul mécanisme natif dessous. La distinction « auto par élément + manuel » envisagée pendant la cartographie **ne recouvre pas deux comportements natifs distincts** : c'est une distinction que la lib inventerait.

**Phrase à ne pas écrire dans la doc :** « les deux déclencheurs sont le même comportement sous deux noms ». Ce qui s'écrit : *la lib arme l'auto-inline ; l'appel explicite n'a été prouvé équivalent que sur une ancre racine, configuration que la lib n'emprunte pas.*

- [ ] `start()` arme, en singleton — avec un hôte unique, la cible est sans ambiguïté.
- [ ] `stop()` désarme, par le chemin du ticket 06.
- [ ] L'app d'exemple porte un bouton « épingler / dépingler » qui reflète l'état et se désactive quand la projection ne mènerait à rien.
- [ ] `start()` **rejette** sur erreur de développeur ; les conditions d'environnement **ne rejettent jamais** et se lisent dans l'état.
- [ ] Armer deux fois de suite est légal et sans effet de bord.
- [ ] Un test device vérifie qu'un `start()` au premier plan **n'ouvre rien** et n'est pas un échec — c'est le comportement attendu, et le premier malentendu que rencontrera un utilisateur de la lib.
