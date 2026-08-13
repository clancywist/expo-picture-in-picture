/**
 * The config plugin ships **empty of native content**, and that is a commitment, not an oversight.
 *
 * The library requires nothing of the host app: no `Info.plist` key, no entitlement, no background
 * mode, no audio session. An active PiP keeps the process and the JS thread alive all on its own.
 * Declaring `audio` without producing sound is the only App Store rejection reason actually
 * documented in this area (guideline 2.5.4) — with nothing declared here, there is nothing to defend.
 *
 * The plugin exists only as an anchor point and by Expo module convention. A test checks that it
 * returns the config unchanged: making it write a system capability is a regression.
 */
function withPictureInPicture(config) {
  return config;
}

module.exports = withPictureInPicture;
