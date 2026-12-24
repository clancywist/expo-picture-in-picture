import { useSyncExternalStore } from 'react';

import ExpoPictureInPictureModule, { type NativePipFlags } from './ExpoPictureInPictureModule';
import { derivePipState } from './pipState';
import type { PipState } from './PictureInPicture.types';

const readers = new Set<() => void>();

let snapshot: PipState | null = null;
let isSupported: boolean | null = null;
let listening = false;

function toState(flags: NativePipFlags): PipState {
  // A device capability: it never changes, so read it once.
  isSupported ??= ExpoPictureInPictureModule.isPictureInPictureSupported();
  return derivePipState({ isSupported, ...flags });
}

/** Keeps the same object when nothing changed: `useSyncExternalStore` loops on a new reference. */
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
 * Never removes the native subscription. The native side emits only on transitions, so a reader that
 * mounts later would otherwise start from stale state.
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

/** The same state for code outside React, sharing the single native subscription. */
export function watchPipState(listener: (state: PipState) => void): () => void {
  const stop = subscribe(() => listener(getSnapshot()));
  listener(getSnapshot());
  return stop;
}

/**
 * Returns the current Picture in Picture state. Works anywhere in the tree and updates without polling.
 *
 * When the window does not open, check `isPossible`: iOS reports no error if the host is unmounted, has
 * no size or is off screen. `isPossible` tracks the host only while the window is closed.
 *
 * The iOS setting that starts Picture in Picture automatically cannot be read. When it is off, the
 * window does not open.
 */
export function usePictureInPicture(): PipState {
  return useSyncExternalStore(subscribe, getSnapshot);
}
