# 13 — Documentation publique et publication npm

**Parent :** [Écrire la lib `expo-picture-in-picture`](../../issues/01-ecrire-la-lib-expo-picture-in-picture.md)

**Ce qu'il faut construire :** un développeur tombe sur le package, comprend **en trois lignes** si c'est le bon outil pour lui ou s'il devrait prendre Live Activities, installe, et n'est surpris par rien ensuite. Le package est publié sur npm.

**Bloqué par :** 05 — Garde de démontage ; 09 — Ratio de la fenêtre ; 10 — Placeholder ; 11 — `rAF` ; 12 — Régimes d'échec.

**Statut :** ready-for-agent

## Le positionnement, en tête de la doc

Le concurrent n'est pas une autre lib PiP, c'est **Live Activities**, et il gagne partout où la donnée est structurée, tient dans 4 Ko et se met à jour lentement — sans exiger de processus vivant. Score de match et suivi de livraison sont ses exemples canoniques ; le lecteur audio est déjà couvert par le Now Playing système. Une Live Activity **ne flotte pas au-dessus de l'app en cours d'utilisation** : en plein écran ailleurs, il n'en reste que la pilule de la Dynamic Island.

Ce qui reste au PiP est exclusif et c'est toute la promesse :

> **Garder un morceau vivant de son UI sous les yeux pendant qu'on utilise une autre app**, avec des pixels arbitraires, sans plafond de 4 Ko ni de 8 h, sans push serveur à monter, et en réutilisant les composants React qui existent déjà dans l'app.

## Ce que la doc doit porter

- [ ] Le discriminant contre Live Activities, en tête, avec les cas où il faut préférer Live Activities.
- [ ] **Le registre des cinq garanties de mécanisme** — c'est le contrat, et il est énumérable.
- [ ] Ce que la lib **ne revendique pas** : aucune promesse sur le contenu, la survie du processus en arrière-plan comme **effet de bord documenté et jamais vendu**, les flux visio hors cible.
- [ ] Les **limites dures** : jamais interactif, un seul PiP sur tout le système, device physique obligatoire, la fenêtre ne s'ouvre pas au premier plan.
- [ ] Les **exclusions de contenu, indicatives et non faisant foi** : les modales RN se présentent hors de l'arbre de vues, la géométrie est héritée de la position d'origine, les insets sont sans objet. Pour Metal / Skia : **hypothèse à tester, pas un fait** — un développeur affirme que `CAMetalLayer` ne rend pas en arrière-plan, mais la source Apple qu'il invoque ne dit pas cela.
- [ ] La lib **n'exige rien** de l'app hôte : aucune clé `Info.plist`, aucun entitlement, aucun background mode, aucune session audio, aucun son.

## La suspension du processus — texte à reprendre tel quel

> **Suspension du processus.** Quand le device est verrouillé, iOS suspend le processus de l'app une dizaine de secondes plus tard, fenêtre PiP ouverte ou non. La fenêtre reste alors affichée, **figée sur sa dernière image** ; le contenu cesse d'être mis à jour jusqu'au déverrouillage, où il reprend exactement où il s'était arrêté. Mesuré sur iPhone 17 Pro Max / iOS 26.5.2 : deux épisodes de 175 s et 180 s, aucun tick perdu à la reprise. Aucune autre condition observée ne fige la fenêtre — ni l'écran éteint seul, ni la fenêtre rangée contre le bord, ni une app en plein écran par-dessus. **Observé, non garanti.**

- [ ] **Vocabulaire tenu dans toute la doc** : « processus suspendu » pour la cause, « fenêtre figée » pour l'effet. **Ne jamais dire « suspended »** — c'est un terme d'AVKit qui désigne autre chose et qui est resté à zéro sur deux campagnes entières.
- [ ] La garantie de vivacité est énoncée **qualifiée** : « un PiP actif maintient le processus et le thread JS vivants » devient **« tant que la fenêtre est effectivement rendue »**.

## Les relevés — observations datées, jamais des engagements

- [ ] Chaque chiffre entre **avec matériel, OS et date**, et la doc dit explicitement que la lib ne promet ni fréquence de rafraîchissement, ni budget batterie, ni durée maximale.
- [ ] Une fenêtre ouverte en arrière-plan coûte **~2 % de CPU**, quel que soit le régime du contenu — **moins que la même app au repos au premier plan** (3,9 %), la composition partant au compositeur système.
- [ ] iOS accorde **le plein 60 Hz sans throttling** à une couche UIKit arbitraire.
- [ ] Tenue mesurée : **1 h 00 min 45 s**, 3 398 ticks sans un numéro sauté, thermique nominal, indifférente à la pression mémoire.
- [ ] Aucune régression FaceTime : la fenêtre reste active pendant la sonnerie, se range à la prise d'appel, revient d'elle-même au raccroché.
- [ ] **Aucune limite mémoire annoncée** — la pente relevée était celle de la sonde, pas une propriété du PiP.

## La note de risque App Review — honnête, pas un modèle de texte

Il n'y a **aucune déclaration à justifier** : la lib ne déclare aucune capacité système.

- [ ] Le texte dit : aucune règle publiée n'interdit le PiP non-vidéo, la lib ne déclare aucune capacité, le risque résiduel est **discrétionnaire** — sans texte opposable, un rejet « 4.0 Design » reste à l'appréciation du testeur. Deux apps faisant exactement cela sont en vente.
- [ ] **Ce que la doc ne doit pas faciliter** : le PiP comme simple moyen de survie en arrière-plan — usage détourné visé par la guideline 2.5.1. C'est déjà refermé par l'API, la doc ne doit pas rouvrir la porte.

## Publication

- [ ] Le package est publié sur npm sous **`expo-picture-in-picture`**.
- [ ] La CI porte les seams B et C ; le seam A est documenté comme **manuel sur device physique** et non exécutable en CI.
- [ ] Licence, changelog et README npm en place.
- [ ] La doc renvoie à `SPEC.md` et à la carte Wayfinder pour la provenance, en signalant les **deux réserves générales** : un seul device, un seul OS, et la plupart des campagnes en une seule session.
