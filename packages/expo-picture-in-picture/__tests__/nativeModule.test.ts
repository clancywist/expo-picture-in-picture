const mockIsPictureInPictureSupported = jest.fn(() => false);
const mockRequireNativeModule = jest.fn(() => ({
  isPictureInPictureSupported: mockIsPictureInPictureSupported,
}));

jest.mock('expo-modules-core', () => ({ requireNativeModule: mockRequireNativeModule }));

beforeEach(() => jest.resetModules());

// Le nom demandé ici doit être exactement le `Name(...)` du module Swift : un écart ne casse aucun
// build et lève `Cannot find native module` au premier lancement sur device.
describe('module natif', () => {
  it('demande le module sous le nom déclaré côté Swift', async () => {
    await import('../src/ExpoPictureInPictureModule');

    expect(mockRequireNativeModule).toHaveBeenCalledWith('ExpoPictureInPicture');
  });

  it('rapporte le support du device tel que le natif le donne', async () => {
    const nativeModule = (await import('../src/ExpoPictureInPictureModule')).default;
    mockIsPictureInPictureSupported.mockReturnValue(true);

    expect(nativeModule.isPictureInPictureSupported()).toBe(true);
  });

  // Expo Go, un prebuild pas relancé, un `pod install` pas passé : les trois arrivent ici sous la
  // même forme. Le message d'origine ne nomme aucune des trois, et aucune ne se répare comme les
  // autres.
  it('nomme les causes et leurs correctifs quand le module natif manque', async () => {
    mockRequireNativeModule.mockImplementationOnce(() => {
      throw new Error("Cannot find native module 'ExpoPictureInPicture'");
    });

    await expect(import('../src/ExpoPictureInPictureModule')).rejects.toThrow(
      /Expo Go[\s\S]*expo run:ios[\s\S]*prebuild[\s\S]*pod install/
    );
  });
});
