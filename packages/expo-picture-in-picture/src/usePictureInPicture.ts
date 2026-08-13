import { useSyncExternalStore } from 'react';

import ExpoPictureInPictureModule, { type NativePipFlags } from './ExpoPictureInPictureModule';
import { derivePipState } from './pipState';
import type { PipState } from './PictureInPicture.types';

const readers = new Set<() => void>();

let snapshot: PipState | null = null;
let isSupported: boolean | null = null;
let listening = false;

function toState(flags: NativePipFlags): PipState {
  // A device capability, not a passing condition: it is read once.
  isSupported ??= ExpoPictureInPictureModule.isPictureInPictureSupported();
  return derivePipState({ isSupported, ...flags });
}

/**
 * The snapshot is only replaced when the state has genuinely changed, and not merely to save a
 * render: `useSyncExternalStore` re-renders in a loop for as long as two consecutive reads fail to
 * return the *same* object.
 */
function adopt(flags: NativePipFlags): void {
  const next = toState(flags);
  if (
    snapshot &&
    snapshot.isSupported === next.isSupported &&
    snapshot.isPossible === next.isPossible &&
    snapshot.isActive === next.isActive
  ) {
    return;
  }

  snapshot = next;
  for (const wake of [...readers]) wake();
}

function getSnapshot(): PipState {
  snapshot ??= toState(ExpoPictureInPictureModule.getState());
  return snapshot;
}

/**
 * **One native subscription for the whole tree, and it is never torn down.** It keeps the snapshot
 * current even when nobody is reading, so that a reader mounted later does not start from a stale
 * state: the native side only emits on transitions, and a missed publication is not recoverable.
 */
function subscribe(reader: () => void): () => void {
  readers.add(reader);

  if (!listening) {
    listening = true;
    ExpoPictureInPictureModule.addListener('onStateChange', adopt);
    // The host may have armed between the first read and this subscription.
    adopt(ExpoPictureInPictureModule.getState());
  }

  return () => {
    readers.delete(reader);
  };
}

/**
 * The same state, outside React. Its only reader is the dev probe for animation loops, which has no
 * tree to live in: it shares the single native subscription instead of opening a second one.
 */
export function watchPipState(listener: (state: PipState) => void): () => void {
  const stop = subscribe(() => listener(getSnapshot()));
  listener(getSnapshot());
  return stop;
}

/**
 * The state of the projection, readable **anywhere in the tree** — the host does not have to be an
 * ancestor. It updates itself, by KVO on the native side: **nothing is polled**.
 *
 * `unavailabilityReason` never goes beyond what AVKit gives: `unsupported-device` when the device
 * cannot do PiP at all — which is the case on the simulator, where it does not work at all — and
 * `not-currently-possible` otherwise. The former cannot be fixed, and the app may hide its feature
 * rather than disable it.
 *
 * **Caveat on `isPossible`: it only tracks the anchor while inactive.** With the window open it stays
 * true even though the anchor has gone — an open window survives that disappearance. Reading it as
 * "the anchor is projectable" is therefore only valid while the window is closed.
 *
 * **It is what carries anchor failure, because nothing else does.** When the host does not satisfy
 * the geometric constraint — a non-zero rectangle within its window's bounds, and not hidden — iOS
 * opens nothing **and signals nothing**: no start, no start failure, therefore no `onStartFailed`.
 * The condition is re-read on every opening and never at arming time: a refused arming recovers by
 * itself as soon as the anchor comes back, and no controller has to be rebuilt.
 *
 * **One condition stays out of reach**: the iOS "start PiP automatically" setting has no public read.
 * Turned off, it shows up only as a window that does not open — indistinguishable from a disqualified
 * anchor.
 */
export function usePictureInPicture(): PipState {
  return useSyncExternalStore(subscribe, getSnapshot);
}
