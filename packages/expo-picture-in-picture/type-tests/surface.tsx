// Pins the public API: `tsc` fails if a type widens or narrows. This file never runs.

import {
  PictureInPicture,
  usePictureInPicture,
  type PictureInPictureProps,
  type PipState,
  type PipUnavailabilityReason,
} from 'expo-picture-in-picture';
import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import { Text, View } from 'react-native';

const arm: () => Promise<void> = PictureInPicture.start;
const disarm: () => Promise<void> = PictureInPicture.stop;

function ReadState() {
  const state: PipState = usePictureInPicture();

  const isSupported: boolean = state.isSupported;
  const isPossible: boolean = state.isPossible;
  const isActive: boolean = state.isActive;
  const reason: PipUnavailabilityReason | undefined = state.unavailabilityReason;

  const label: string = [isSupported, isPossible, isActive, reason ?? 'available'].join(' ');
  return <Text onPress={() => void arm().then(disarm)}>{label}</Text>;
}

function EveryProp() {
  const children: ReactNode = <ReadState />;
  const placeholder: ReactNode = <View />;
  const style: StyleProp<ViewStyle> = { height: 72 };
  const aspectRatio: number = 390 / 72;

  const props: PictureInPictureProps = {
    children,
    autoEnter: true,
    placeholder,
    aspectRatio,
    reviveBackgroundRenderers: true,
    style,
    onStart: () => {},
    onStop: () => {},
    onStartFailed: (error: Error) => void error.message,
    onRestoreRequested: async () => {},
  };

  return <PictureInPicture {...props} />;
}

export const minimal = (
  <PictureInPicture>
    <EveryProp />
  </PictureInPicture>
);
