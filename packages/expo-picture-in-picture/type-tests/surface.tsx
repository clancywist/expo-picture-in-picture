// Seam B — la surface publique, épinglée par annotations explicites. Ce fichier ne s'exécute
// jamais : il ne sert qu'à faire échouer `tsc --strict` sur toute régression de forme d'API.
// Chaque valeur est annotée du type attendu, donc un élargissement comme un rétrécissement casse.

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

  const label: string = [isSupported, isPossible, isActive, reason ?? 'disponible'].join(' ');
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
    style,
    onStart: () => {},
    onStop: () => {},
    onStartFailed: (error: Error) => void error.message,
    onRestoreRequested: async () => {},
  };

  return <PictureInPicture {...props} />;
}

// Seuls `children` sont requis.
export const minimal = (
  <PictureInPicture>
    <EveryProp />
  </PictureInPicture>
);
