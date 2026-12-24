import { requireNativeModule } from 'expo';
import { Platform } from 'react-native';

export type NativePipFlags = {
  isPossible: boolean;
  isActive: boolean;
};

export type NativePictureInPictureModule = {
  isPictureInPictureSupported(): boolean;
  getState(): NativePipFlags;
  addListener(
    event: 'onStateChange',
    listener: (flags: NativePipFlags) => void
  ): { remove(): void };
  start(): Promise<void>;
  stop(): Promise<void>;
  finishRestore(): Promise<void>;
  prepareUnmount(): Promise<void>;

  traceEnable(): Promise<string>;
  traceDisable(): Promise<void>;
  traceReset(): Promise<void>;
  traceMark(message: string): Promise<void>;
  traceTap(name: string): Promise<void>;
  tracePath(): string;
};

/** Lets a cross-platform app import the library everywhere: Picture in Picture is just unsupported. */
const unsupportedPlatformModule: NativePictureInPictureModule = {
  isPictureInPictureSupported: () => false,
  getState: () => ({ isPossible: false, isActive: false }),
  addListener: () => ({ remove: () => {} }),
  start: async () => {},
  stop: async () => {},
  finishRestore: async () => {},
  prepareUnmount: async () => {},
  traceEnable: async () => '',
  traceDisable: async () => {},
  traceReset: async () => {},
  traceMark: async () => {},
  traceTap: async () => {},
  tracePath: () => '',
};

/**
 * Expo Go and an unlinked module fail with the same `Cannot find native module`, but need different
 * fixes. Throws at import, because nothing in the library works without the module.
 */
function requireModuleOrExplain(): NativePictureInPictureModule {
  try {
    return requireNativeModule<NativePictureInPictureModule>('ExpoPictureInPicture');
  } catch (cause) {
    throw new Error(
      'expo-picture-in-picture could not find its native module. This library contains native ' +
        'code: it does not work in Expo Go, it needs a dev client — `npx expo run:ios`. If the app ' +
        'is already running on a dev client, then the module is not linked into it: run ' +
        '`expo prebuild --platform ios` then `pod install`, and rebuild.',
      { cause }
    );
  }
}

export default Platform.OS === 'ios' ? requireModuleOrExplain() : unsupportedPlatformModule;
