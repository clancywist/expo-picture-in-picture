import { requireNativeModule } from 'expo-modules-core';

export type NativePictureInPictureModule = {
  isPictureInPictureSupported(): boolean;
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
