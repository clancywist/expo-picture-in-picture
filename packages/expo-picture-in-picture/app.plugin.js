/**
 * Intentionally returns the config unchanged. The library needs no `Info.plist` key, entitlement or
 * background mode, and declaring `audio` without playing sound is grounds for rejection (App Review
 * guideline 2.5.4). A test enforces this.
 */
function withPictureInPicture(config) {
  return config;
}

module.exports = withPictureInPicture;
