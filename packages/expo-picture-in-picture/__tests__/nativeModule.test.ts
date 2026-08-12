const mockIsPictureInPictureSupported = jest.fn(() => false);
const mockRequireNativeModule = jest.fn(() => ({
  isPictureInPictureSupported: mockIsPictureInPictureSupported,
}));

jest.mock('expo-modules-core', () => ({ requireNativeModule: mockRequireNativeModule }));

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
});
