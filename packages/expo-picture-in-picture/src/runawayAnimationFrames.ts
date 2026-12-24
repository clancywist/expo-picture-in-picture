import { AppState } from 'react-native';

import { watchPipState } from './usePictureInPicture';

// Warns, and deliberately does not throttle: that would mean patching a global of the host app for all
// of its code, not only for the projected content.

// Screens stop at 120 Hz and a runaway loop is about a thousand times faster, so any value between works.
const RUNAWAY_PER_SECOND = 400;

const WINDOW_MS = 1000;

let original: typeof globalThis.requestAnimationFrame | null = null;
let calls = 0;
let since = 0;

/** Warn once per app run. */
let warned = false;

function warn(rate: number): void {
  warned = true;
  console.warn(
    `[expo-picture-in-picture] A requestAnimationFrame loop is running at ~${Math.round(rate)} ` +
      'calls/s while the app is in the background. In the background, rAF is no longer paced by the ' +
      'vsync: it loops as fast as the JS thread allows, and burns battery without displaying ' +
      'anything more — the window itself is rendered at 60 frames/s regardless. The cost is the ' +
      'loop’s, not Picture in Picture’s. Animating with react-native-reanimated, which does not go ' +
      'through the JS thread, removes it.'
  );
}

/** Counts scheduling rather than callbacks: a loop schedules one frame per turn. */
function countScheduling(): void {
  calls += 1;

  const now = Date.now();
  const elapsed = now - since;
  if (elapsed < WINDOW_MS) return;

  const rate = (calls * 1000) / elapsed;
  calls = 0;
  since = now;

  if (rate <= RUNAWAY_PER_SECOND) return;

  warn(rate);
  uninstall();
}

function install(): void {
  if (original || warned) return;

  // Captured in the closure: a loop that is already running may keep calling this wrapper after
  // `uninstall()` has cleared `original`.
  const scheduleFrame = globalThis.requestAnimationFrame;
  original = scheduleFrame;
  calls = 0;
  since = Date.now();

  globalThis.requestAnimationFrame = (callback) => {
    countScheduling();
    return scheduleFrame(callback);
  };
}

function uninstall(): void {
  if (!original) return;

  globalThis.requestAnimationFrame = original;
  original = null;
}

/**
 * Counts only while the window is open and the app is in the background, the only state where
 * `requestAnimationFrame` runs unpaced.
 */
export function watchRunawayAnimationFrames(): () => void {
  let projecting = false;
  let backgrounded = AppState.currentState !== 'active';

  const apply = () => (projecting && backgrounded ? install() : uninstall());

  const stopWatchingState = watchPipState((state) => {
    projecting = state.isActive;
    apply();
  });

  const appStateSubscription = AppState.addEventListener('change', (state) => {
    backgrounded = state !== 'active';
    apply();
  });

  return () => {
    stopWatchingState();
    appStateSubscription.remove();
    uninstall();
  };
}
