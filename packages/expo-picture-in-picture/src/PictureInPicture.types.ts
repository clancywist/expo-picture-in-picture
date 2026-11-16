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
  /**
   * **Opt-in, for projected content that stops drawing in the background.** Some native renderers
   * switch themselves off when the app leaves the foreground — VLC's `VLCOpenGLES2VideoView` is the
   * measured case: the frame is decoded and thrown away undrawn, so the window shows a still picture
   * over running sound. With this on, while the window is open, the library sends the two foreground
   * notifications to the projected subtree only — every 0.5 s — which re-arms such a renderer.
   *
   * **Off by default, and the cost is the reason.** It re-enables background GPU work the renderer
   * disables on purpose, and it wakes anything in the subtree that answers `applicationStateChanged:`,
   * not one renderer alone. Nothing app-wide is posted: `AppState` and every other observer still see
   * a backgrounded app. **A renderer created while the window is open cannot be revived** — VLC's
   * initialiser returns no video view in the background — so a remount under an open window keeps its
   * sound and loses its picture until the app recreates it in the foreground.
   */
  reviveBackgroundRenderers?: boolean;
  style?: StyleProp<ViewStyle>;
  onStart?: () => void;
  onStop?: () => void;
  onStartFailed?: (error: Error) => void;
  onRestoreRequested?: () => void | Promise<void>;
};
