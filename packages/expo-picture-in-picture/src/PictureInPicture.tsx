import { requireNativeViewManager } from 'expo-modules-core';
import { useEffect, useLayoutEffect, type ComponentType, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import ExpoPictureInPictureModule from './ExpoPictureInPictureModule';
import type { PictureInPictureProps } from './PictureInPicture.types';
import { watchRunawayAnimationFrames } from './runawayAnimationFrames';
import { usePictureInPicture } from './usePictureInPicture';

type NativeEventHandler = (event: { nativeEvent: Record<string, never> }) => void;

type NativeMessageHandler = (event: { nativeEvent: { message: string } }) => void;

type NativeViewProps = Pick<PictureInPictureProps, 'children' | 'style'> & {
  autoEnter: boolean;
  reviveBackgroundRenderers: boolean;
  windowAspectRatio?: number;
  onStart: NativeEventHandler;
  onStop: NativeEventHandler;
  onStartFailed: NativeMessageHandler;
  onRestoreRequested: NativeEventHandler;
  onDeveloperError: NativeMessageHandler;
};

/**
 * **Answering the system is never the app's job.** The library notifies the app, waits for its reply
 * — asynchronous allowed — then always answers "restored" to iOS, including when the app is not
 * listening or its callback fails. Until iOS has its answer it does not close the window, and the
 * projected view stays out of the React tree.
 *
 * The app callback's failure is not swallowed for all that: it resurfaces once the system is served.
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
 * **The unmount guard.** Unmounting the host while the window is projected would let Fabric destroy a
 * view that is no longer at the parent it knows about. The two failure modes look nothing alike, and
 * that is what makes this guard indispensable: in **Debug** the `RCTViewComponentView` assertion
 * crashes the app while naming both views, in **Release** the window empties silently — the bug is
 * then invisible in production. The cleanup therefore puts the view back first, and only then lets
 * the unmount proceed.
 *
 * **`useLayoutEffect`, never `useEffect`, and `async` is enough**: the cleanup runs inside
 * `commitMutationEffects`, *before* Fabric queues its unmount transaction on the main queue, so a
 * block posted from there still gets in ahead of it — margin measured on device, 5 to 7 ms. A passive
 * cleanup would run after the unmount and would guard nothing.
 *
 * No dependencies: they would make the cleanup run on the first prop change, which is to say hand the
 * view back to the app while the window is still open.
 */
function useUnmountGuard(): void {
  useLayoutEffect(
    () => () => {
      void ExpoPictureInPictureModule.prepareUnmount();
    },
    []
  );
}

/** The dev probe for runaway `rAF` loops — nothing is installed in production. */
function useRunawayAnimationFrameWarning(): void {
  useEffect(() => (__DEV__ ? watchRunawayAnimationFrames() : undefined), []);
}

let mountedHosts = 0;

/**
 * **One host per app**, whose content the app changes. Mounting two is a developer error: both would
 * arm the same projection — there is only one native mechanism underneath — on two different anchors,
 * and which one goes into the window would no longer be a question the library could settle. It
 * refuses the second rather than designating one.
 *
 * The count is kept in an effect and not in render: a render can be thrown away and redone, and
 * counting there would make the library shout about a host that was never mounted.
 *
 * **The guard is on the JS side, and that is where its limit lies**: the native side anchors to the
 * last host that went through layout, refusing nothing. An app that catches this error — a React
 * error boundary — therefore ends up with both of its hosts and the ambiguity the rule refuses, this
 * time without a sound.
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
 * Developer errors that only the native side sees reject no promise: the AVKit delegate they come out
 * of is not on the path of any call from the app. Rethrowing them out of band is what gives them the
 * noise their family deserves — LogBox in dev, fatal failure in production — where a `console.error`
 * would drown and an exception handed back to the native side would be read by nobody.
 */
function reportDeveloperError(message: string): void {
  setTimeout(() => {
    throw new Error(message);
  });
}

const NativeView: ComponentType<NativeViewProps> =
  requireNativeViewManager<NativeViewProps>('ExpoPictureInPicture');

/**
 * The placeholder is a separate component, and that is not a convenience split: the state of the
 * projection changes on every opening and every closing, and reading it from the host would re-render
 * the **projected subtree** on each one. Here nothing is read until the app has supplied a
 * placeholder, and when it does, only the placeholder re-renders.
 */
function Placeholder({ children }: { children: ReactNode }) {
  const { isActive } = usePictureInPicture();

  return isActive ? <View style={StyleSheet.absoluteFill}>{children}</View> : null;
}

/**
 * The projection host: what it wraps goes into the Picture in Picture window, alive.
 *
 * **Arming does not open the window.** `autoEnter` sets up a permanent subscription; the window opens
 * *during the transition* to the background, never while the app is in the foreground. An arming that
 * "does nothing" on screen is the expected behaviour, not a breakage.
 *
 * **And closing the window does not disarm**: the subscription survives a close requested by the
 * user, and the window comes back every time the app leaves the foreground. Setting `autoEnter` back
 * to `false`, or calling {@link PictureInPicture.stop}, is what undoes it for good — the view returns
 * to its place, and the next backgrounding opens nothing. Disarming with the window closed is legal
 * and has no effect.
 *
 * **`autoEnter` and {@link PictureInPicture.start} set the same intent**, held once for the whole app:
 * arming by the prop and disarming by the call — or the other way round — is legal.
 *
 * **`onStop` does not answer for disarming**: that event says iOS closed the window, whereas
 * disarming is the app's own act. Tracking the state of the projection by counting events therefore
 * leaves an app one disarming behind — this state is read, it is not counted.
 *
 * **One host per app, whose content the app changes**: mounting a second one throws on the spot. The
 * host must stay mounted and occupy a non-zero rectangle within its window's bounds. The condition is
 * geometric: it may have zero opacity or be covered by an opaque screen. An already open window, for
 * its part, survives its anchor disappearing: navigating elsewhere while projecting does not close it.
 *
 * **`onStartFailed` says AVKit tried to open and failed — and its limit is total**: when it is the
 * anchor that disqualifies, iOS opens nothing **and signals nothing**, so it does not fire. On that
 * path it is {@link usePictureInPicture} that carries the information, and it alone. Nor does it say
 * anything about environment conditions, which open no window without being failures: an incapable
 * device, another PiP already active on the system.
 *
 * **`onRestoreRequested` is not a button in the window — the whole window is that button.** It reads
 * as *the user tapped the window to come back into the app; put your UI away*. The view itself
 * returns to its place whatever the closing path, without the app having to deal with it.
 *
 * **`placeholder` fills the vacated slot while the window is open** — the space itself is reserved
 * either way: layout is computed on the React tree, whether or not the native view has been moved, so
 * there is no layout jump either on opening or on closing. The default is the bare hole. What is
 * passed here **does not go into the window**: it is the only portion of the host that stays with the
 * app while projecting.
 *
 * **The window takes the shape of the element as it appears in the app**: the ratio is derived from
 * the measured slot, and `aspectRatio` takes precedence when the app imposes one. Only the *shape* is
 * transmitted — iOS picks the scale freely, from 145 to 418 px wide across the measurements — but it
 * does not clamp: a flat bar and a tall thumbnail are both granted, to within ~0.5%.
 *
 * **A JS animation driven by `requestAnimationFrame` inside the projected content burns battery.** In
 * the background, rAF is no longer paced by the vsync: it loops as fast as the JS thread allows, for a
 * display that itself stays at 60 frames/s. The library **does not touch it** — it warns in dev, once,
 * when it sees one. Animating with `react-native-reanimated`, which does not go through the JS thread,
 * removes the loop.
 *
 * **The content is scaled into the window, not re-laid out for it**: React Native computed the
 * children against the slot's geometry and no layout pass can be run from the window, so the subtree
 * is zoomed and centred, keeping its ratio. Nothing is cropped and nothing is distorted, but text
 * enlarged this way is a bitmap stretched rather than text redrawn. A fixed-size host is the only
 * shape tested.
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
      {placeholder ? <Placeholder>{placeholder}</Placeholder> : null}
    </View>
  );
}

// `flexGrow` and not `flex`: the latter sets a basis of 0, and a host whose height the app has not
// fixed — it then measures against its content — would collapse to nothing.
const styles = StyleSheet.create({
  slot: { flexGrow: 1 },
});

/**
 * Arms the projection, later and imperatively — the host being unique, the target is unambiguous and
 * there is nothing to pass it.
 *
 * > **`start()` arms, it does not project.** The window opens on the next backgrounding, **never in
 * > the foreground**: a `start()` that does nothing on screen has succeeded.
 *
 * `autoEnter`, `start()` and `stop()` **designate the same arming**, because there is only one native
 * mechanism underneath: arming by one and disarming by the other is legal, and arming twice in a row
 * has no side effect.
 *
 * **What rejects and what does not**: developer error rejects — arming with no host mounted.
 * Environment conditions **never** reject: an incapable device or a disqualified anchor leave the
 * promise standing, and are read from {@link usePictureInPicture}. An arming they refuse recovers by
 * itself as soon as the condition comes back.
 */
async function start(): Promise<void> {
  await ExpoPictureInPictureModule.start();
}

/**
 * Disarms: the next backgrounding opens nothing. Disarming with the window closed is legal and has no
 * effect.
 *
 * **This is not "close the window"**, and that is the distinction that matters: closing leaves the
 * subscription in place, and the window comes back on the next backgrounding. This call, and it
 * alone, is what rids the unpinning user of it.
 */
async function stop(): Promise<void> {
  await ExpoPictureInPictureModule.stop();
}

export const PictureInPicture = Object.assign(PictureInPictureHost, { start, stop });
