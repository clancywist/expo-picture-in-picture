const mockIsPictureInPictureSupported = jest.fn(() => false);
const mockRequireNativeModule = jest.fn(() => ({
  isPictureInPictureSupported: mockIsPictureInPictureSupported,
}));

jest.mock('expo-modules-core', () => ({ requireNativeModule: mockRequireNativeModule }));

beforeEach(() => jest.resetModules());

// The name requested here has to be exactly the `Name(...)` of the Swift module: a mismatch breaks no
// build and throws `Cannot find native module` on the first launch on device.
describe('native module', () => {
  it('requests the module under the name declared on the Swift side', async () => {
    await import('../src/ExpoPictureInPictureModule');

    expect(mockRequireNativeModule).toHaveBeenCalledWith('ExpoPictureInPicture');
  });

  it('reports device support exactly as the native side gives it', async () => {
    const nativeModule = (await import('../src/ExpoPictureInPictureModule')).default;
    mockIsPictureInPictureSupported.mockReturnValue(true);

    expect(nativeModule.isPictureInPictureSupported()).toBe(true);
  });

  // Expo Go, a prebuild not re-run, a `pod install` not run: all three arrive here in the same shape.
  // The original message names none of the three, and none of them is fixed the way the others are.
  it('names the causes and their fixes when the native module is missing', async () => {
    mockRequireNativeModule.mockImplementationOnce(() => {
      throw new Error("Cannot find native module 'ExpoPictureInPicture'");
    });

    await expect(import('../src/ExpoPictureInPictureModule')).rejects.toThrow(
      /Expo Go[\s\S]*expo run:ios[\s\S]*prebuild[\s\S]*pod install/
    );
  });
});
