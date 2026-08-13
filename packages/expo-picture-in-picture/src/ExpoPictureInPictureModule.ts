import { requireNativeModule } from 'expo-modules-core';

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

/**
 * **Expo Go and an unlinked native module look identical from JS**: the module is not there, and
 * `Cannot find native module` names neither cause. They are fixed differently, hence a message that
 * separates them and gives the fix for each.
 *
 * The failure is here at first import, not deferred to the first call: nothing in this library works
 * any more, and learning that at mount time beats learning it when a window should have opened.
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

export default requireModuleOrExplain();
