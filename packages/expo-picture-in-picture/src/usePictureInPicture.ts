import { useMemo } from 'react';

import ExpoPictureInPictureModule from './ExpoPictureInPictureModule';
import { derivePipState } from './pipState';
import type { PipState } from './PictureInPicture.types';

export function usePictureInPicture(): PipState {
  // Rien n'est encore armé, donc `isPossible` et `isActive` sont faux par construction et non par
  // lecture d'AVKit : `isPictureInPicturePossible` n'a de sens qu'une fois un contrôleur posé.
  return useMemo(
    () =>
      derivePipState({
        isSupported: ExpoPictureInPictureModule.isPictureInPictureSupported(),
        isPossible: false,
        isActive: false,
      }),
    []
  );
}
