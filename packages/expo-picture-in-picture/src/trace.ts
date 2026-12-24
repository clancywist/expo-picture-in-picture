import { AppState, type NativeEventSubscription } from 'react-native';

import ExpoPictureInPictureModule from './ExpoPictureInPictureModule';

// Device trace harness for maintainers. Not part of the public API; does nothing until `enable()`.

let heartbeat: ReturnType<typeof setInterval> | null = null;
let appStateSubscription: NativeEventSubscription | null = null;
let jsTicks = 0;

async function mark(message: string): Promise<void> {
  await ExpoPictureInPictureModule.traceMark(message);
}

/**
 * Opens the trace file on the device and starts the instruments.
 *
 * The heartbeat is a `setInterval` on purpose: when it stops, the JS thread has stopped. Never drive
 * test steps with a timer, which would freeze too; use {@link tap}.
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

/** Marks an operator tap. The analysis counts only these markers as steps. */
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
