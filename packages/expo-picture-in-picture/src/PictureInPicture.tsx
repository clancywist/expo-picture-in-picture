import { requireNativeViewManager } from 'expo-modules-core';
import type { ComponentType } from 'react';

import type { PictureInPictureProps } from './PictureInPicture.types';

type NativeViewProps = Pick<PictureInPictureProps, 'children' | 'style'>;

const NativeView: ComponentType<NativeViewProps> =
  requireNativeViewManager<NativeViewProps>('ExpoPictureInPicture');

function PictureInPictureHost({ children, style }: PictureInPictureProps) {
  return <NativeView style={style}>{children}</NativeView>;
}

async function start(): Promise<void> {
  throw new Error(
    'expo-picture-in-picture : start() ne peut encore rien armer, la projection n’est pas implémentée.'
  );
}

async function stop(): Promise<void> {
  throw new Error(
    'expo-picture-in-picture : stop() ne peut encore rien désarmer, la projection n’est pas implémentée.'
  );
}

export const PictureInPicture = Object.assign(PictureInPictureHost, { start, stop });
