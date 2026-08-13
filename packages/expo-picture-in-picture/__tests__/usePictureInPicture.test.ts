import type { NativePipFlags } from '../src/ExpoPictureInPictureModule';
import type { PipState } from '../src/PictureInPicture.types';

const mockIsSupported = jest.fn(() => true);
const mockGetState = jest.fn(() => ({ isPossible: false, isActive: false }));
const mockAddListener = jest.fn();

jest.mock('expo-modules-core', () => ({
  requireNativeModule: () => ({
    isPictureInPictureSupported: mockIsSupported,
    getState: mockGetState,
    addListener: mockAddListener,
  }),
}));

// This seam has no renderer — `useSyncExternalStore` is therefore stubbed here, which gives a hold on
// both halves of the contract: what the hook returns, and what React wakes up.
let store: { subscribe: (reader: () => void) => () => void; getSnapshot: () => PipState };

jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useSyncExternalStore: (subscribe: () => () => void, getSnapshot: () => PipState) => {
    store = { subscribe, getSnapshot };
    return getSnapshot();
  },
}));

// The state lives in a module store, not in a context: every test has to start from a fresh store, or
// a previous test's state would already be readable.
beforeEach(() => {
  jest.resetModules();
  mockAddListener.mockReset();
  mockIsSupported.mockReset().mockReturnValue(true);
  mockGetState.mockReset().mockReturnValue({ isPossible: false, isActive: false });
});

async function readState(): Promise<PipState> {
  const { usePictureInPicture } = await import('../src/usePictureInPicture');
  return usePictureInPicture();
}

function publishFromNative(flags: NativePipFlags): void {
  const [, listener] = mockAddListener.mock.calls[mockAddListener.mock.calls.length - 1];
  mockGetState.mockReturnValue(flags);
  listener(flags);
}

describe('projection state', () => {
  it('returns the state the native side holds', async () => {
    mockGetState.mockReturnValue({ isPossible: true, isActive: false });

    expect(await readState()).toEqual({ isSupported: true, isPossible: true, isActive: false });
  });

  // PiP does not work at all on the simulator, and an incapable device is not a passing condition: the
  // app must be able to hide its feature instead of disabling it.
  it('names an incapable device, simulator included', async () => {
    mockIsSupported.mockReturnValue(false);

    expect((await readState()).unavailabilityReason).toBe('unsupported-device');
  });

  it('stops asking the native side once the state is read — it waits for a publication', async () => {
    await readState();
    store.subscribe(() => {});
    mockGetState.mockClear();

    store.getSnapshot();
    store.getSnapshot();

    expect(mockGetState).not.toHaveBeenCalled();
  });

  it('returns the same object as long as the native side has published nothing', async () => {
    await readState();
    store.subscribe(() => {});

    expect(store.getSnapshot()).toBe(store.getSnapshot());
  });

  it('wakes nobody when the native side republishes the same state', async () => {
    await readState();
    const reader = jest.fn();
    store.subscribe(reader);

    publishFromNative({ isPossible: false, isActive: false });

    expect(reader).not.toHaveBeenCalled();
  });

  it('updates the state on a native publication and wakes its readers', async () => {
    await readState();
    const reader = jest.fn();
    store.subscribe(reader);

    publishFromNative({ isPossible: true, isActive: true });

    expect(reader).toHaveBeenCalled();
    expect(store.getSnapshot()).toEqual({ isSupported: true, isPossible: true, isActive: true });
  });

  it('serves every reader in the tree from a single native subscription', async () => {
    await readState();
    const first = jest.fn();
    const second = jest.fn();
    store.subscribe(first);
    store.subscribe(second);

    publishFromNative({ isPossible: true, isActive: false });

    expect(mockAddListener).toHaveBeenCalledTimes(1);
    expect(first).toHaveBeenCalled();
    expect(second).toHaveBeenCalled();
  });

  it('reads the native side again when subscribing', async () => {
    await readState();
    mockGetState.mockReturnValue({ isPossible: true, isActive: false });

    store.subscribe(() => {});

    expect(store.getSnapshot().isPossible).toBe(true);
  });

  it('stops waking an unmounted reader', async () => {
    await readState();
    const reader = jest.fn();
    const unsubscribe = store.subscribe(reader);
    unsubscribe();

    publishFromNative({ isPossible: true, isActive: false });

    expect(reader).not.toHaveBeenCalled();
  });
});
