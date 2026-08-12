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

export default requireNativeModule<NativePictureInPictureModule>('ExpoPictureInPicture');
