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

// Le temps est piloté : la sonde juge un débit, et un débit lu sur l'horloge réelle ferait dépendre
// le verdict de la vitesse de la machine qui exécute la suite.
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

/** Une boucle qui reprogramme un rAF par tour, sur `seconds` secondes d'horloge. */
function loop(calls: number, seconds: number): void {
  for (let n = 0; n < calls; n += 1) {
    now += (seconds * 1000) / calls;
    globalThis.requestAnimationFrame(() => {});
  }
}

describe('sonde des boucles d’animation emballées', () => {
  it('dénonce la boucle qui reboucle plus vite que n’importe quel écran', async () => {
    await watch();
    project();

    loop(119_000, 1);

    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toContain('requestAnimationFrame');
    expect(warnings[0]).toContain('react-native-reanimated');
  });

  // 60 Hz, 120 Hz : une boucle cadencée n'est pas la pathologie, et la dénoncer apprendrait au
  // développeur à ne plus lire les avertissements de cette lib.
  it('laisse tranquille une boucle cadencée sur l’écran', async () => {
    await watch();
    project();

    loop(120, 1);

    expect(warnings).toHaveLength(0);
  });

  it('n’avertit qu’une fois, quoi qu’il arrive ensuite', async () => {
    await watch();
    project();

    loop(119_000, 1);
    loop(119_000, 1);

    expect(warnings).toHaveLength(1);
  });

  // Au premier plan rAF est cadencé normalement : compter chacun de ses appels serait payer une
  // sonde pour rien, et la fenêtre fermée il n'y a pas de thread JS vivant à surveiller.
  it('ne compte rien tant que la fenêtre n’est pas ouverte en arrière-plan', async () => {
    const original = globalThis.requestAnimationFrame;
    await watch();

    publishPipState(PROJECTING);

    expect(globalThis.requestAnimationFrame).toBe(original);
  });

  it('rend son rAF à l’app quand la fenêtre se ferme', async () => {
    const original = globalThis.requestAnimationFrame;
    await watch();
    project();
    expect(globalThis.requestAnimationFrame).not.toBe(original);

    publishPipState(IDLE);

    expect(globalThis.requestAnimationFrame).toBe(original);
  });

  it('rend son rAF à l’app au retour au premier plan', async () => {
    const original = globalThis.requestAnimationFrame;
    await watch();
    project();

    publishAppState('active');

    expect(globalThis.requestAnimationFrame).toBe(original);
  });

  // La sonde s'installe sur un global de l'app hôte : le seul mode d'échec qui compte ici est
  // qu'elle y reste.
  it('rend son rAF à l’app quand elle s’arrête', async () => {
    const original = globalThis.requestAnimationFrame;
    const stop = await watch();
    project();

    stop();

    expect(globalThis.requestAnimationFrame).toBe(original);
    expect(mockRemove).toHaveBeenCalled();
  });

  it('laisse passer les rAF qu’elle compte', async () => {
    await watch();
    project();
    const callback = jest.fn();

    globalThis.requestAnimationFrame(callback);
    scheduled.forEach((run) => run());

    expect(callback).toHaveBeenCalled();
  });
});
