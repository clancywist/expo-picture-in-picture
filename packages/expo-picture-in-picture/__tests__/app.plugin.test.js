const withPictureInPicture = require('../app.plugin.js');

const hostConfig = () => ({
  name: 'host-app',
  slug: 'host-app',
  ios: {
    bundleIdentifier: 'com.example.host',
    infoPlist: { CFBundleDisplayName: 'Host' },
  },
});

describe('config plugin', () => {
  it('returns the host app config strictly unchanged', () => {
    const before = hostConfig();
    expect(withPictureInPicture(hostConfig())).toEqual(before);
  });

  it('adds no background mode and no entitlement', () => {
    const after = withPictureInPicture(hostConfig());

    expect(after.ios.infoPlist.UIBackgroundModes).toBeUndefined();
    expect(after.ios.entitlements).toBeUndefined();
    expect(Object.keys(after.ios.infoPlist)).toEqual(['CFBundleDisplayName']);
  });
});
