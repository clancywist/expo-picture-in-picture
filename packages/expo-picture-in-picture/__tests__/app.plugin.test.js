const withPictureInPicture = require('../app.plugin.js');

const hostConfig = () => ({
  name: 'app-hote',
  slug: 'app-hote',
  ios: {
    bundleIdentifier: 'com.exemple.hote',
    infoPlist: { CFBundleDisplayName: 'Hôte' },
  },
});

describe('config plugin', () => {
  it('rend la config de l’app hôte strictement inchangée', () => {
    const before = hostConfig();
    expect(withPictureInPicture(hostConfig())).toEqual(before);
  });

  it('n’ajoute aucun background mode ni entitlement', () => {
    const after = withPictureInPicture(hostConfig());

    expect(after.ios.infoPlist.UIBackgroundModes).toBeUndefined();
    expect(after.ios.entitlements).toBeUndefined();
    expect(Object.keys(after.ios.infoPlist)).toEqual(['CFBundleDisplayName']);
  });
});
