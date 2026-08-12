# Survie du thread JS en arrière-plan sur iOS

Type: research
Status: resolved
Blocked by: —

## Question

La décision « contenu vivant » repose entièrement sur une hypothèse non vérifiée : **iOS suspend le thread JavaScript quand l'app passe en arrière-plan**, ce qui figerait le contenu PiP à l'instant précis où il devient utile.

À établir :

1. Dans quelles conditions exactes le thread JS de React Native continue-t-il de tourner en arrière-plan sur iOS ? Quels `UIBackgroundModes` le maintiennent éveillé, et pour combien de temps ?
2. Le mode `audio` suffit-il, ou faut-il une session audio réellement active ? Que vaut `voip` aujourd'hui, compte tenu du fait qu'Apple pousse CallKit / PushKit ?
3. Comment les libs RN existantes tiennent-elles un rendu vivant en arrière-plan (LiveKit, react-native-callkeep, expo-av, expo-video) ?
4. Existe-t-il une voie où le contenu PiP reste vivant **sans** que JS tourne — c'est-à-dire un rendu piloté côté natif à partir d'un état poussé avant le passage en arrière-plan ?
5. Combien de temps une app tient-elle réellement avant suspension si aucun background mode ne s'applique ?

Le point 4 est le plus important : s'il existe, il desserre radicalement la contrainte imposée à l'app hôte et change le contrat de la librairie.

Produire un résumé markdown lié à ce ticket.

## Answer

Asset : [Survie du thread JS en arrière-plan : ce qui maintient une app iOS en vie](../assets/02-survie-js-arriere-plan.md)

**L'hypothèse posée à la cartographie est confirmée, et il n'existe pas de contournement.**

1. **Cinq secondes**, puis suspension — cité d'Apple. `beginBackgroundTask` prolonge d'une durée qu'Apple ne documente pas (`backgroundTimeRemaining` à l'exécution), et ne pas la clore fait *terminer* l'app. Le thread JS de RN étant un thread ordinaire du processus, il gèle avec lui. `HeadlessJS` est Android seulement : aucune échappatoire côté React Native.

2. **Le mode `audio` est requis pour le PiP**, cité d'Apple : « Your app also needs this capability to enable advanced playback features like AirPlay streaming and Picture in Picture playback ». Aucun mode `UIBackgroundModes` n'est dédié au PiP — les treize valeurs ne l'incluent pas. Session audio `.playback` / `.moviePlayback` puis `setActive`. Émettre réellement du son n'est *probablement* pas requis — l'exigence est déclarative — mais ce n'est pas confirmé par Apple. Oubli de la capability = « PiP will silently fail to start — no runtime error, just nothing happens ». Le mode `voip` nous est interdit : le déclarer sans téléphonie réelle est « an automatic reject ».

3. **Pas de voie sans JS pour du contenu piloté par la donnée.** La route B exige d'empiler activement des buffers ; la route A repose sur notre hiérarchie de vues, qui gèle avec le processus. Seule échappatoire entrevue, non vérifiée : les animations Core Animation validées auprès du render server *avant* suspension pourraient continuer — mais cela ne couvre que de l'animation pré-programmée, jamais un chronomètre réel ou un score. À tester au spike, à ne pas inscrire au contrat avant preuve.

4. **Contrat imposé à l'app hôte** : déclarer le background mode (automatisable par le config plugin), configurer la session audio (automatisable côté natif), et **assumer la déclaration devant App Review** — seul point qu'aucune lib ne peut porter à la place de son utilisateur. Le marché réel se restreint donc aux apps possédant déjà une justification `audio` : média, podcast, téléphonie.

**Découverte hors périmètre, remontée au ticket *Contraintes App Review pour un PiP non-vidéo*** : une source production classe le PiP dans les trois premiers motifs de rejet sur les apps vidéo, et cite parmi eux « floating widgets, tickers, note overlays, game HUDs are rejected; ActivityKit Live Activities is suggested instead » — soit mot pour mot le cas d'usage v1. À traiter en priorité : ce n'est plus une contrainte à documenter, c'est la viabilité de la destination.
