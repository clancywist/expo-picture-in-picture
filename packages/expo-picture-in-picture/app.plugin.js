/**
 * Le config plugin est publié **vide de contenu natif**, et c'est un engagement, pas un oubli.
 *
 * La lib n'exige rien de l'app hôte : aucune clé `Info.plist`, aucun entitlement, aucun background
 * mode, aucune session audio. Un PiP actif maintient à lui seul le processus et le thread JS
 * vivants. Déclarer `audio` sans produire de son est le seul motif de rejet App Store réellement
 * documenté sur ce terrain (guideline 2.5.4) — rien n'étant déclaré ici, il n'y a rien à défendre.
 *
 * Le plugin n'existe que comme point d'ancrage et par convention des modules Expo. Un test vérifie
 * qu'il rend la config inchangée : lui faire écrire une capacité système est une régression.
 *
 * @template T
 * @param {T} config
 * @returns {T}
 */
function withPictureInPicture(config) {
  return config;
}

module.exports = withPictureInPicture;
