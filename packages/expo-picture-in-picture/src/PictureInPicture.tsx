import { requireNativeViewManager } from 'expo-modules-core';
import type { ComponentType } from 'react';

import type { PictureInPictureProps } from './PictureInPicture.types';

type NativeViewProps = Pick<PictureInPictureProps, 'children' | 'style'> & {
  autoEnter: boolean;
  onStart: (event: { nativeEvent: Record<string, never> }) => void;
};

const NativeView: ComponentType<NativeViewProps> =
  requireNativeViewManager<NativeViewProps>('ExpoPictureInPicture');

/**
 * L'hôte de la projection : ce qu'il enveloppe part vivant dans la fenêtre Picture in Picture.
 *
 * **Armer n'ouvre pas la fenêtre.** `autoEnter` pose un abonnement permanent ; la fenêtre s'ouvre
 * *pendant la transition* vers l'arrière-plan, jamais pendant que l'app est au premier plan. Un
 * armement qui ne « fait rien » à l'écran est le comportement attendu, pas une panne.
 *
 * L'hôte doit rester monté et occuper un rectangle non nul dans les bounds de sa fenêtre. La
 * condition est géométrique : il peut être d'opacité nulle ou recouvert par un écran opaque.
 *
 * **Réserve héritée, non résolue** : les enfants gardent les dimensions calculées pour la
 * géométrie d'origine, pas pour celle de la fenêtre. Un hôte de taille fixe est le seul cas testé.
 */
function PictureInPictureHost({ children, style, autoEnter, onStart }: PictureInPictureProps) {
  return (
    <NativeView autoEnter={autoEnter ?? false} onStart={() => onStart?.()} style={style}>
      {children}
    </NativeView>
  );
}

async function start(): Promise<void> {
  throw new Error(
    'expo-picture-in-picture : start() ne peut encore rien armer, l’armement impératif n’est pas implémenté.'
  );
}

async function stop(): Promise<void> {
  throw new Error(
    'expo-picture-in-picture : stop() ne peut encore rien désarmer, le désarmement n’est pas implémenté.'
  );
}

export const PictureInPicture = Object.assign(PictureInPictureHost, { start, stop });
