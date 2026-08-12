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
 * **Expo Go et un module natif non lié se présentent au JS de la même façon** : le module n'est pas
 * là, et `Cannot find native module` ne nomme ni l'une ni l'autre cause. Les deux se réparent
 * pourtant différemment, d'où un message qui les sépare et donne le correctif de chacune.
 *
 * L'échec est ici au premier import, et non retardé jusqu'au premier appel : plus rien de cette lib
 * ne fonctionne, et l'apprendre au montage vaut mieux que l'apprendre à l'ouverture d'une fenêtre.
 */
function requireModuleOrExplain(): NativePictureInPictureModule {
  try {
    return requireNativeModule<NativePictureInPictureModule>('ExpoPictureInPicture');
  } catch (cause) {
    throw new Error(
      'expo-picture-in-picture n’a pas trouvé son module natif. La lib contient du code natif : ' +
        'elle ne fonctionne pas dans Expo Go, il faut un dev client — `npx expo run:ios`. Si l’app ' +
        'tourne déjà sur un dev client, c’est que le module n’y est pas lié : relancer ' +
        '`expo prebuild --platform ios` puis `pod install`, et reconstruire.',
      { cause }
    );
  }
}

export default requireModuleOrExplain();
