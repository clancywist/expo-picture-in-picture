import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';

export type PipUnavailabilityReason = 'unsupported-device' | 'not-currently-possible';

export type PipState = {
  isSupported: boolean;
  isPossible: boolean;
  isActive: boolean;
  unavailabilityReason?: PipUnavailabilityReason;
};

export type PictureInPictureProps = {
  children: ReactNode;
  autoEnter?: boolean;
  placeholder?: ReactNode;
  aspectRatio?: number;
  style?: StyleProp<ViewStyle>;
  onStart?: () => void;
  onStop?: () => void;
  onStartFailed?: (error: Error) => void;
  onRestoreRequested?: () => void | Promise<void>;
};
