import { requireNativeView } from 'expo';
import { useEffect, useLayoutEffect, type ComponentType, type ReactNode } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import ExpoPictureInPictureModule from './ExpoPictureInPictureModule';
import type { PictureInPictureProps } from './PictureInPicture.types';
import { watchRunawayAnimationFrames } from './runawayAnimationFrames';
import { usePictureInPicture } from './usePictureInPicture';

type NativeEventHandler = (event: { nativeEvent: Record<string, never> }) => void;

type NativeMessageHandler = (event: { nativeEvent: { message: string } }) => void;

type NativeViewProps = Pick<PictureInPictureProps, 'children' | 'style'> & {
  autoEnter: boolean;
  reviveBackgroundRenderers: boolean;
  windowAspectRatio: number | undefined;
  onStart: NativeEventHandler;
  onStop: NativeEventHandler;
  onStartFailed: NativeMessageHandler;
  onRestoreRequested: NativeEventHandler;
  onDeveloperError: NativeMessageHandler;
};

/**
 * iOS keeps the window open until it gets an answer. Always answer, even when the app has no callback
 * or its callback throws; the app's error still surfaces afterwards.
 */
async function respondToRestoreRequest(
  request: PictureInPictureProps['onRestoreRequested']
): Promise<void> {
  try {
    await request?.();
  } finally {
    await ExpoPictureInPictureModule.finishRestore();
  }
}

/**
 * Moves the projected view back before Fabric unmounts it. Without this, unmounting the host while the
 * window is open crashes in Debug and silently empties the window in Release.
 *
 * Keep `useLayoutEffect`: its cleanup runs before Fabric queues the unmount on the main queue, whereas
 * a `useEffect` cleanup runs too late. Keep the empty deps: any dependency would pull the view out of
 * an open window on a prop change.
 */
function useUnmountGuard(): void {
  useLayoutEffect(
    () => () => {
      void ExpoPictureInPictureModule.prepareUnmount();
    },
    []
  );
}

function useRunawayAnimationFrameWarning(): void {
  useEffect(() => (__DEV__ ? watchRunawayAnimationFrames() : undefined), []);
}

let mountedHosts = 0;

/**
 * Two hosts would compete for the only native projection. Counted in an effect because React may
 * discard a render.
 *
 * The check is JS only: if an error boundary catches the error, the native side uses the host that was
 * laid out last.
 */
function useSingleHost(): void {
  useLayoutEffect(() => {
    if (mountedHosts > 0) {
      throw new Error(
        'expo-picture-in-picture: two <PictureInPicture> hosts are mounted at the same time, when ' +
          'there is only one <PictureInPicture> host per app. Keep just one, mounted above the ' +
          'navigation, and pass it as children the content to project — it is that content that ' +
          'changes, not the host.'
      );
    }

    mountedHosts += 1;
    return () => {
      mountedHosts -= 1;
    };
  }, []);
}

/**
 * Native developer errors have no promise to reject. Rethrowing asynchronously sends them to LogBox in
 * development and to the global error handler in production.
 */
function reportDeveloperError(message: string): void {
  setTimeout(() => {
    throw new Error(message);
  });
}

function PlainView({ children, style }: NativeViewProps) {
  return <View style={style}>{children}</View>;
}

const NativeView: ComponentType<NativeViewProps> =
  Platform.OS === 'ios' ? requireNativeView<NativeViewProps>('ExpoPictureInPicture') : PlainView;

/** Separate component so that state changes re-render the placeholder, not the projected subtree. */
function Placeholder({ children }: { children: ReactNode }) {
  const { isActive } = usePictureInPicture();

  return isActive ? <View style={StyleSheet.absoluteFill}>{children}</View> : null;
}

/**
 * Shows its children, live, in the iOS Picture in Picture window when the app goes to the background.
 *
 * Mount one host per app, above your navigation, and change its children. A second host throws. The
 * host must stay mounted and occupy a non-zero rectangle on screen; it may be transparent or covered.
 *
 * The children are scaled to fit the window, not laid out again. They are not interactive there.
 *
 * Arm it with the `autoEnter` prop or with {@link PictureInPicture.start}. Read its state with
 * {@link usePictureInPicture}.
 */
function PictureInPictureHost({
  children,
  style,
  autoEnter,
  aspectRatio,
  reviveBackgroundRenderers,
  placeholder,
  onStart,
  onStop,
  onStartFailed,
  onRestoreRequested,
}: PictureInPictureProps) {
  useSingleHost();
  useUnmountGuard();
  useRunawayAnimationFrameWarning();

  return (
    <View style={style}>
      {/* Fabric unmounts by index: a sibling mounted while the native view is in the window would have
          the wrong one and crash. */}
      <View collapsable={false} style={styles.slot}>
        <NativeView
          autoEnter={autoEnter ?? false}
          reviveBackgroundRenderers={reviveBackgroundRenderers ?? false}
          windowAspectRatio={aspectRatio}
          onStart={() => onStart?.()}
          onStop={() => onStop?.()}
          onStartFailed={({ nativeEvent }) => onStartFailed?.(new Error(nativeEvent.message))}
          onRestoreRequested={() => respondToRestoreRequest(onRestoreRequested)}
          onDeveloperError={({ nativeEvent }) => reportDeveloperError(nativeEvent.message)}
          style={styles.slot}>
          {children}
        </NativeView>
      </View>
      {placeholder ? <Placeholder>{placeholder}</Placeholder> : null}
    </View>
  );
}

// Not `flex: 1`: its zero basis would collapse a host that has no fixed height.
const styles = StyleSheet.create({
  slot: { flexGrow: 1 },
});

/**
 * Arms the window: it opens the next time the app goes to the background, never in the foreground.
 * Controls the same setting as the `autoEnter` prop. Calling it twice has no effect.
 *
 * Rejects when no host is mounted. It does not reject when Picture in Picture is unavailable; read
 * {@link usePictureInPicture} for that.
 */
async function start(): Promise<void> {
  await ExpoPictureInPictureModule.start();
}

/**
 * Disarms the window: it no longer opens when the app goes to the background. If the window is open,
 * the content returns to the app and `onStop` is not called.
 *
 * Closing the window by hand does not disarm it.
 */
async function stop(): Promise<void> {
  await ExpoPictureInPictureModule.stop();
}

export const PictureInPicture = Object.assign(PictureInPictureHost, { start, stop });
