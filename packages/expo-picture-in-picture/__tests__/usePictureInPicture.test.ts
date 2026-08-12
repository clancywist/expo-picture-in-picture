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

// Ce seam n'a pas de moteur de rendu — `useSyncExternalStore` est donc posé ici, ce qui donne prise
// sur les deux moitiés du contrat : ce que le hook rend, et ce que React réveille.
let store: { subscribe: (reader: () => void) => () => void; getSnapshot: () => PipState };

jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useSyncExternalStore: (subscribe: () => () => void, getSnapshot: () => PipState) => {
    store = { subscribe, getSnapshot };
    return getSnapshot();
  },
}));

// L'état vit dans un magasin de module, pas dans un contexte : chaque test doit repartir d'un
// magasin neuf, sans quoi l'état d'un test précédent serait déjà lu.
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

describe('état de la projection', () => {
  it('rend l’état que le natif tient', async () => {
    mockGetState.mockReturnValue({ isPossible: true, isActive: false });

    expect(await readState()).toEqual({ isSupported: true, isPossible: true, isActive: false });
  });

  // Le PiP ne fonctionne pas du tout en simulateur, et un device incapable n'est pas une condition
  // passagère : l'app doit pouvoir cacher sa fonctionnalité au lieu de la désactiver.
  it('nomme un device incapable, simulateur compris', async () => {
    mockIsSupported.mockReturnValue(false);

    expect((await readState()).unavailabilityReason).toBe('unsupported-device');
  });

  it('n’interroge plus le natif une fois l’état lu — il attend une publication', async () => {
    await readState();
    store.subscribe(() => {});
    mockGetState.mockClear();

    store.getSnapshot();
    store.getSnapshot();

    expect(mockGetState).not.toHaveBeenCalled();
  });

  it('rend le même objet tant que le natif n’a rien publié', async () => {
    await readState();
    store.subscribe(() => {});

    expect(store.getSnapshot()).toBe(store.getSnapshot());
  });

  it('ne réveille personne quand le natif republie le même état', async () => {
    await readState();
    const reader = jest.fn();
    store.subscribe(reader);

    publishFromNative({ isPossible: false, isActive: false });

    expect(reader).not.toHaveBeenCalled();
  });

  it('met l’état à jour sur publication du natif et réveille les lecteurs', async () => {
    await readState();
    const reader = jest.fn();
    store.subscribe(reader);

    publishFromNative({ isPossible: true, isActive: true });

    expect(reader).toHaveBeenCalled();
    expect(store.getSnapshot()).toEqual({ isSupported: true, isPossible: true, isActive: true });
  });

  it('sert tous les lecteurs de l’arbre d’un seul abonnement natif', async () => {
    await readState();
    const premier = jest.fn();
    const second = jest.fn();
    store.subscribe(premier);
    store.subscribe(second);

    publishFromNative({ isPossible: true, isActive: false });

    expect(mockAddListener).toHaveBeenCalledTimes(1);
    expect(premier).toHaveBeenCalled();
    expect(second).toHaveBeenCalled();
  });

  it('relit le natif en s’abonnant', async () => {
    await readState();
    mockGetState.mockReturnValue({ isPossible: true, isActive: false });

    store.subscribe(() => {});

    expect(store.getSnapshot().isPossible).toBe(true);
  });

  it('cesse de réveiller un lecteur démonté', async () => {
    await readState();
    const reader = jest.fn();
    const unsubscribe = store.subscribe(reader);
    unsubscribe();

    publishFromNative({ isPossible: true, isActive: false });

    expect(reader).not.toHaveBeenCalled();
  });
});
