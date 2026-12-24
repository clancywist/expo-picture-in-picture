import type { ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';

/**
 * - `unsupported-device`: permanent, for example on the simulator or on Android. Hide the feature.
 * - `not-currently-possible`: may change, for example when no host is armed or it is off screen.
 */
export type PipUnavailabilityReason = 'unsupported-device' | 'not-currently-possible';

export type PipState = {
  /** The device can show Picture in Picture. Always `false` on the simulator, Android and web. */
  isSupported: boolean;
  /** iOS can open the window now. Stays `false` until the host is armed. */
  isPossible: boolean;
  /** The window is open. */
  isActive: boolean;
  /** Set when `isSupported` or `isPossible` is `false`. */
  unavailabilityReason?: PipUnavailabilityReason;
};

export type PictureInPictureProps = {
  /** The content to show in the window. */
  children: ReactNode;
  /**
   * Opens the window each time the app goes to the background, never in the foreground. Closing the
   * window does not turn this off; set it to `false` or call `PictureInPicture.stop()`.
   *
   * @default false
   */
  autoEnter?: boolean;
  /** Fills the host's place in the app while the window is open. It is never shown in the window. */
  placeholder?: ReactNode;
  /** Width divided by height of the window. Defaults to the ratio of the host in the app. */
  aspectRatio?: number;
  /**
   * Keeps native renderers drawing when they stop in the background, such as VLC's
   * `VLCOpenGLES2VideoView`, which otherwise shows a still picture while its sound plays.
   *
   * While the window is open, every 0.5 s, the library calls `applicationStateChanged:` on the
   * projected views that implement it. This turns background GPU work back on. A VLC view created while
   * the app is in the background cannot be revived.
   *
   * @experimental May change or be removed in any release.
   * @default false
   */
  reviveBackgroundRenderers?: boolean;
  /** Style of the host in the app. Give it a fixed size. */
  style?: StyleProp<ViewStyle>;
  /** The window opened. */
  onStart?: () => void;
  /** iOS closed the window. Not called after `PictureInPicture.stop()`; read `isActive` instead. */
  onStop?: () => void;
  /**
   * iOS tried to open the window and failed. Not called when the host is unmounted, has no size or is
   * off screen: iOS reports nothing then, so check `isPossible`.
   */
  onStartFailed?: (error: Error) => void;
  /**
   * The user tapped the window to return to the app. Navigate to the matching screen here. If you
   * return a promise, the window closes when it settles.
   */
  onRestoreRequested?: () => void | Promise<void>;
};
