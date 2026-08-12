# Contraintes App Review pour un PiP non-vidéo

Type: research
Status: resolved
Blocked by: 01

## Question

Le PiP d'iOS est conçu autour de la lecture vidéo et des appels. Notre v1 vise de l'UI arbitraire. C'est le risque produit numéro un : une librairie qui fait rejeter les apps de ses utilisateurs est morte-née, quelle que soit sa qualité technique.

À établir :

1. Que disent les App Store Review Guidelines sur l'usage du background mode `audio` / `voip` sans lecture audio ni appel réel ? (guideline 2.5.4 et voisines)
2. Existe-t-il une jurisprudence de rejets pour usage détourné du PiP ou d'un background mode ? Rapports de développeurs, fils des forums Apple.
3. ~~Entitlement soumis à approbation ?~~ **Répondu par le ticket `01`** : aucun, tant qu'on ne touche pas à la caméra. Le risque s'est entièrement déplacé sur l'usage des background modes.
4. Existe-t-il un usage **légitime** qui couvre notre cas — par exemple une app qui joue réellement de l'audio et veut afficher son UI de lecteur en PiP ?
5. Quelle part du risque incombe à l'app hôte plutôt qu'à la librairie, et que doit-on documenter pour que l'utilisateur de la lib sache ce qu'il signe ?

## ⚠️ Enjeu relevé par le ticket `02` — traiter en premier

La recherche sur la survie du thread JS a fait remonter une source production (Fora Soft) qui classe le PiP parmi « the top three causes of App Store rejections we see on video apps », et énumère cinq motifs de rejet. Le second vise **mot pour mot le cas d'usage v1** :

> « Non-video content — floating widgets, tickers, note overlays, game HUDs are rejected; `ActivityKit` Live Activities is suggested instead. »

La v1 visait « timer, lecteur audio, carte, score de match, suivi de livraison ». C'est la même liste.

Ce ticket ne porte donc plus sur des contraintes à documenter, mais sur **la viabilité de la destination**. À trancher en priorité :

6. Cette affirmation tient-elle ? C'est une source tierce, non Apple, fondée sur des retours d'expérience et non sur une règle citable. Chercher la guideline exacte, des rejets rapportés sur les forums, et surtout des **contre-exemples** : des apps non-vidéo qui font du PiP et sont passées.
7. **`ActivityKit` / Live Activities est-il la bonne réponse au besoin d'origine ?** Live Activities affiche du contenu vivant hors de l'app, avec la bénédiction explicite d'Apple, sans background mode détourné. Si c'est le bon outil pour « voir un élément de mon app quand j'en suis sorti », alors la librairie PiP n'a peut-être pas de raison d'être sous cette forme — et il faut le découvrir maintenant, pas après le spike.
8. Si le PiP non-vidéo est effectivement rejeté : reste-t-il un périmètre défendable ? Par exemple une lib réservée aux apps ayant *déjà* une justification `audio` légitime — lecteurs média voulant projeter leur UI de lecture plutôt qu'une simple vidéo.

Le point 7 peut redessiner la destination. Si Live Activities couvre le besoin, la conclusion honnête de cette carte peut être « ne pas construire cette librairie », et c'est un résultat de valeur.

Le point 5 alimente directement le contrat lib ↔ app hôte (`06`).

Produire un résumé markdown lié à ce ticket, avec une conclusion tranchée : risque acceptable ou non, et sous quelles conditions.

## Answer

Asset : [App Review et PiP non-vidéo : la règle citable, la jurisprudence, et les apps témoins](../assets/04-app-review-pip-non-video.md)

**Risque acceptable. La destination tient, mais la promesse v1 doit être réécrite et le mode `audio` s'avère plus contraignant techniquement que juridiquement.**

**6. L'affirmation Fora Soft ne tient pas comme règle — falsifiée par deux apps vivantes.** Le PiP n'est **nommé nulle part** dans les App Store Review Guidelines : il n'existe aucune règle interdisant le PiP non-vidéo. La source est une agence visio/WebRTC décrivant ce qu'elle observe « on video apps », sans citer Apple, et dont l'une des deux références de guideline (« 4.0 ») ne correspond à aucun texte publié. Deux contre-exemples en vente, remis à jour à deux jours d'intervalle en octobre 2025 : [Pop Out Timer Stopwatch Clock](https://apps.apple.com/us/app/pop-out-timer-stopwatch-clock/id1352722326) (en ligne depuis 2018, à abonnement) est **littéralement un widget flottant** — chronomètre / pomodoro / horloge en PiP ; [Picture in Picture Notes](https://apps.apple.com/us/app/picture-in-picture-notes-pip/id1618652473) est **littéralement un « note overlay »**. Deux des quatre catégories déclarées « rejetées » sont donc à la vente. Le risque reste réel mais variable : sans texte opposable, un rejet « 4.0 Design » est à la discrétion du testeur.

**1–2. Le motif de rejet documenté n'est pas celui qu'on cherchait.** Ce n'est pas « PiP non-vidéo », c'est **déclarer `audio` sans produire de son**, avec un texte de rejet Apple reproduit à l'identique dans plusieurs cas : « declares support for audio in the UIBackgroundModes key […] but still did not include features that require persistent audio ». Les règles applicables sont **2.5.4** (background modes) et surtout **2.5.1** (« use APIs and frameworks for their intended purposes » — plus une exigence oubliée : *indiquer l'intégration dans la description App Store*).

**4. Un usage légitime existe et devient la cible : les apps ayant déjà une justification `audio`** — média, podcast, radio, téléphonie. Elles ne prennent aucun risque de revue supplémentaire.

**5. Partage de responsabilité** — la lib porte l'`Info.plist` (config plugin) et la session audio (natif) ; l'app hôte porte la production de contenu audible, la justification devant App Review, et la mention dans sa description. Détail en tableau dans l'asset, à reprendre tel quel au ticket `06`.

**7. Live Activities n'invalide pas la destination, mais démolit la liste de cas d'usage v1.** Une Live Activity **ne flotte pas au-dessus de l'app en cours d'utilisation** — en plein écran ailleurs, il n'en reste que la pilule de la Dynamic Island. Elle est plafonnée à 8 h, 4 Ko de données, sans accès réseau, sans animations custom. Mais elle **n'a pas besoin d'un processus vivant** : mise à jour par push serveur, app tuée — soit exactement le mur du ticket `02`, contourné par conception. Conséquence : sur les cinq cas d'usage annoncés, **score de match** et **suivi de livraison** sont les exemples canoniques d'Apple pour ActivityKit, et le **lecteur audio** est déjà couvert par le Now Playing système. Ce qui reste et justifie la lib est ce que Live Activities ne sait pas faire : **projeter une UI React Native quelconque en superposition de l'app active**. La promesse honnête n'est plus « voir une donnée de mon app quand j'en suis sorti » mais « garder un morceau vivant de mon UI sous les yeux **pendant que j'utilise une autre app** ». La spec devra ouvrir sur cette comparaison.

**8. Périmètre défendable, en trois cercles de risque croissant** : (1) apps à justification `audio` préexistante — aucun risque ajouté, **cible v1 recommandée** ; (2) apps sans audio — risque 2.5.4 documenté, c'est là que vivent les deux apps témoins ; (3) le PiP comme simple moyen de survie en arrière-plan — usage détourné visé par 2.5.1, **à exclure de la doc et à ne pas faciliter par l'API**.

### Découverte majeure, hors périmètre du ticket — amende le ticket `02`

Un ingénieur DTS d'Apple ([forum 764096](https://developer.apple.com/forums/thread/764096)) : le mode `audio` « allows your app to remain awake **while your audio session is active**, which isn't quite the same as guaranteeing it will not be suspended » — et parmi les causes de suspension, « your app stopped playing audio (went silent) for "too long" ». **Déclarer le mode ne suffit donc pas : c'est la session réellement active qui maintient le processus.** Chaînée aux conclusions du ticket `02`, la contrainte devient : contenu PiP vivant → processus vivant → session audio réellement active → **l'app hôte doit produire du son en continu**. Ce qui referme le piège, puisque jouer du *silence* pour tenir le processus est précisément le motif de rejet documenté — question posée à Apple en 2021 et [restée sans réponse](https://developer.apple.com/forums/thread/672329).

Deux réserves : la déclaration DTS porte sur le maintien en vie en général, pas sur une app en PiP — AVKit tient peut-être la session lui-même ; et les deux apps témoins semblent contredire l'exigence. Non tranchable sur pièces → nouveau ticket `09` (observation des apps témoins sur device) et test ajouté au spike `05`.

### Note d'outillage

`WebSearch` échoue sur une erreur de configuration du harness, pas de réseau. **`https://lite.duckduckgo.com/lite/?q=` fonctionne** et a débloqué ce ticket, de même que `itunes.apple.com/lookup` et l'API GitHub. Reporté dans les Notes de la carte.
