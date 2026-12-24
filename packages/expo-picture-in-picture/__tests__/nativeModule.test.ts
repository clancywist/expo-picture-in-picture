const mockIsPictureInPictureSupported = jest.fn(() => false);
const mockRequireNativeModule = jest.fn(() => ({
  isPictureInPictureSupported: mockIsPictureInPictureSupported,
}));

const mockPlatform = { OS: 'ios' };

jest.mock('expo', () => ({ requireNativeModule: mockRequireNativeModule }));
jest.mock('react-native', () => ({ Platform: mockPlatform }));

beforeEach(() => {
  jest.resetModules();
  mockRequireNativeModule.mockClear();
  mockPlatform.OS = 'ios';
});

// Must match `Name(...)` in the Swift module. A mismatch still builds and fails only on the device.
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

  it.each(['android', 'web'])('is importable and unsupported on %s', async (os) => {
    mockPlatform.OS = os;

    const nativeModule = (await import('../src/ExpoPictureInPictureModule')).default;

    expect(mockRequireNativeModule).not.toHaveBeenCalled();
    expect(nativeModule.isPictureInPictureSupported()).toBe(false);
    expect(nativeModule.getState()).toEqual({ isPossible: false, isActive: false });
    await expect(nativeModule.start()).resolves.toBeUndefined();
  });

  // Expo Go, a missing prebuild and a missing `pod install` all fail with the same original error.
  it('names the causes and their fixes when the native module is missing', async () => {
    mockRequireNativeModule.mockImplementationOnce(() => {
      throw new Error("Cannot find native module 'ExpoPictureInPicture'");
    });

    await expect(import('../src/ExpoPictureInPictureModule')).rejects.toThrow(
      /Expo Go[\s\S]*expo run:ios[\s\S]*prebuild[\s\S]*pod install/
    );
  });
});
