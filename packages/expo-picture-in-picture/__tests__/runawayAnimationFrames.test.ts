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

// Time is driven here: the probe judges a rate, and a rate read off the real clock would make the
// verdict depend on the speed of the machine running the suite.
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

/** A loop that schedules one rAF per turn, over `seconds` seconds of clock time. */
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

  // 60 Hz, 120 Hz: a paced loop is not the pathology, and calling it out would teach the developer to
  // stop reading this library's warnings.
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

  // In the foreground rAF is paced normally: counting every one of its calls would be paying for a
  // probe for nothing, and with the window closed there is no live JS thread to watch.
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

  // The probe installs itself on a global belonging to the host app: the only failure mode that matters
  // here is that it stays there.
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

  // A loop already running holds its own reference to the function as it was when it started, and
  // nothing obliges it to re-read the global on every turn. So it goes on calling the probe after the
  // probe is removed: the probe must stay a pass-through, and not go looking for an original it gave
  // back.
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

  // Once the warning is out, the probe has nothing left to say — and counting every call of a loop
  // running at 119,000 turns/s is not free, dev build or not.
  it('removes itself as soon as it has warned', async () => {
    const original = globalThis.requestAnimationFrame;
    await watch();
    project();

    loop(119_000, 1);

    expect(globalThis.requestAnimationFrame).toBe(original);
  });
});
