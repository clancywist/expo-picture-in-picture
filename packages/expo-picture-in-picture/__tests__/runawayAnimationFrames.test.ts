import type { PipState } from '../src/PictureInPicture.types';

let publishPipState: (state: PipState) => void;
let publishAppState: (state: string) => void;

const mockRemove = jest.fn();

jest.mock('react-native', () => ({
  AppState: {
    currentState: 'active',
    addEventListener: (_event: string, listener: (state: string) => void) => {
      publishAppState = listener;
      return { remove: mockRemove };
    },
  },
}));

jest.mock('../src/usePictureInPicture', () => ({
  watchPipState: (listener: (state: PipState) => void) => {
    publishPipState = listener;
    listener({ isSupported: true, isPossible: true, isActive: false });
    return () => {};
  },
}));

const IDLE: PipState = { isSupported: true, isPossible: true, isActive: false };
const PROJECTING: PipState = { isSupported: true, isPossible: true, isActive: true };

// Fake clock: the probe measures a rate, which must not depend on the machine running the tests.
let now = 0;

let scheduled: (() => void)[];
let warnings: string[];

beforeEach(() => {
  jest.resetModules();
  now = 0;
  scheduled = [];
  warnings = [];
  jest.spyOn(Date, 'now').mockImplementation(() => now);
  jest.spyOn(console, 'warn').mockImplementation((message: string) => {
    warnings.push(message);
  });
  globalThis.requestAnimationFrame = ((callback: () => void) => {
    scheduled.push(callback);
    return scheduled.length;
  }) as typeof globalThis.requestAnimationFrame;
});

afterEach(() => jest.restoreAllMocks());

async function watch(): Promise<() => void> {
  const { watchRunawayAnimationFrames } = await import('../src/runawayAnimationFrames');
  return watchRunawayAnimationFrames();
}

function project(): void {
  publishPipState(PROJECTING);
  publishAppState('background');
}

function loop(calls: number, seconds: number): void {
  for (let n = 0; n < calls; n += 1) {
    now += (seconds * 1000) / calls;
    globalThis.requestAnimationFrame(() => {});
  }
}

describe('runaway animation loop probe', () => {
  it('calls out the loop that runs faster than any screen', async () => {
    await watch();
    project();

    loop(119_000, 1);

    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('requestAnimationFrame');
    expect(warnings[0]).toContain('react-native-reanimated');
  });

  // Warning about a normally paced loop would teach developers to ignore the warning.
  it('leaves a screen-paced loop alone', async () => {
    await watch();
    project();

    loop(120, 1);

    expect(warnings).toHaveLength(0);
  });

  it('warns only once, whatever happens next', async () => {
    await watch();
    project();

    loop(119_000, 1);
    loop(119_000, 1);

    expect(warnings).toHaveLength(1);
  });

  // Loops are paced in the foreground, and the JS thread is not kept alive with the window closed.
  it('counts nothing until the window is open in the background', async () => {
    const original = globalThis.requestAnimationFrame;
    await watch();

    publishPipState(PROJECTING);

    expect(globalThis.requestAnimationFrame).toBe(original);
  });

  it('gives its rAF back to the app when the window closes', async () => {
    const original = globalThis.requestAnimationFrame;
    await watch();
    project();
    expect(globalThis.requestAnimationFrame).not.toBe(original);

    publishPipState(IDLE);

    expect(globalThis.requestAnimationFrame).toBe(original);
  });

  it('gives its rAF back to the app on return to the foreground', async () => {
    const original = globalThis.requestAnimationFrame;
    await watch();
    project();

    publishAppState('active');

    expect(globalThis.requestAnimationFrame).toBe(original);
  });

  // The probe patches a global of the host app, so it must always remove itself.
  it('gives its rAF back to the app when it stops', async () => {
    const original = globalThis.requestAnimationFrame;
    const stop = await watch();
    project();

    stop();

    expect(globalThis.requestAnimationFrame).toBe(original);
    expect(mockRemove).toHaveBeenCalled();
  });

  it('lets through the rAF calls it counts', async () => {
    await watch();
    project();
    const callback = jest.fn();

    globalThis.requestAnimationFrame(callback);
    scheduled.forEach((run) => run());

    expect(callback).toHaveBeenCalled();
  });

  // A running loop may keep its reference to the wrapper, which must go on working after removal.
  it('still honours rAF calls taken while it was installed', async () => {
    await watch();
    project();
    const patched = globalThis.requestAnimationFrame;
    publishAppState('active');
    const callback = jest.fn();

    patched(callback);
    scheduled.forEach((run) => run());

    expect(callback).toHaveBeenCalled();
  });

  // Counting every call of a runaway loop is not free, so the probe stops after its warning.
  it('removes itself as soon as it has warned', async () => {
    const original = globalThis.requestAnimationFrame;
    await watch();
    project();

    loop(119_000, 1);

    expect(globalThis.requestAnimationFrame).toBe(original);
  });
});
