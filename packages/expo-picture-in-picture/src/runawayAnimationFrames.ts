import { AppState } from 'react-native';

import { watchPipState } from './usePictureInPicture';

// **This probe counts, it does not re-pace — a reasoned decision, not to be undone in the belief it
// is a fix.** Re-pacing the loop onto the display would be the obvious "correction", and it would
// require patching a global belonging to the host app, for all of its code and not only for the
// projected content. That intervention is not the library's to make. Full reasoning in `SPEC.md` §4.7.

// No screen goes above 120 Hz, and a runaway loop is three orders of magnitude higher: there is
// nothing in between to adjudicate, so this threshold does not need fine tuning.
const RUNAWAY_PER_SECOND = 400;

const WINDOW_MS = 1000;

let original: typeof globalThis.requestAnimationFrame | null = null;
let calls = 0;
let since = 0;

/** Once per run, never once per episode: repeated on every opening it would stop being read. */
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

/** Counted at *scheduling* time and not on the callback: a loop schedules one per turn. */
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

  // Captured in the closure, not read back from the module: a loop already running keeps the
  // reference it had at the start and goes on calling the probe after it is removed. Fetching the
  // original through the module would then find `null`, and the loop would die on a probe that no
  // longer exists — a crash caused by the instrument, in the one case it observes.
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
 * Only counts while the window is open **and** the app is in the background: that is the only
 * conjunction in which the pathology exists. In the foreground, rAF is paced normally and counting
 * every one of its calls would be paying for a probe for nothing.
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
