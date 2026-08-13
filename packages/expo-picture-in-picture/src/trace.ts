import { AppState, type NativeEventSubscription } from 'react-native';

import ExpoPictureInPictureModule from './ExpoPictureInPictureModule';

// Device trace harness — maintainer surface, outside the library's public contract. It exists to
// prove the mechanism guarantees on device, where no automated test can go.
//
// Nothing here runs until `enable()` has been called.

let heartbeat: ReturnType<typeof setInterval> | null = null;
let appStateSubscription: NativeEventSubscription | null = null;
let jsTicks = 0;

async function mark(message: string): Promise<void> {
  await ExpoPictureInPictureModule.traceMark(message);
}

/**
 * Opens the trace file on the device and starts the three instruments.
 *
 * The JS heartbeat is a `setInterval`, and this is **the only legitimate use of a JS timer in this
 * harness**: here its freezing *is* the measurement — it says the JS thread has gone quiet. Driving a
 * sequence of steps with the same timer would be the opposite mistake, since it freezes along with the
 * process, in the exact case these runs instrument. Steps are driven by taps, via {@link tap}.
 */
async function enable(): Promise<string> {
  const path = await ExpoPictureInPictureModule.traceEnable();

  if (!heartbeat) {
    heartbeat = setInterval(() => {
      jsTicks += 1;
      void mark(`jstick/${jsTicks}`);
    }, 1000);
  }

  if (!appStateSubscription) {
    appStateSubscription = AppState.addEventListener('change', (state) => {
      void mark(`app/${state}`);
    });
  }

  return path;
}

async function disable(): Promise<void> {
  if (heartbeat) {
    clearInterval(heartbeat);
    heartbeat = null;
  }
  appStateSubscription?.remove();
  appStateSubscription = null;
  await ExpoPictureInPictureModule.traceDisable();
}

async function reset(): Promise<void> {
  jsTicks = 0;
  await ExpoPictureInPictureModule.traceReset();
}

/** Marks an operator tap. Only these markers count as steps in the analysis. */
async function tap(name: string): Promise<void> {
  await ExpoPictureInPictureModule.traceTap(name);
}

async function startRun(label: string): Promise<void> {
  await mark(`run/start/${label}`);
}

async function endRun(label: string): Promise<void> {
  await mark(`run/end/${label}`);
}

export const unstable_trace = {
  enable,
  disable,
  reset,
  mark,
  tap,
  startRun,
  endRun,
  path: () => ExpoPictureInPictureModule.tracePath(),
};
