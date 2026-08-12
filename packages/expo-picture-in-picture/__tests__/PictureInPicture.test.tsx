import type { ReactElement } from 'react';

const mockRequireNativeViewManager = jest.fn(() => 'NativeView');
const mockFinishRestore = jest.fn();
const mockPrepareUnmount = jest.fn();
const mockStart = jest.fn(() => Promise.resolve());
const mockStop = jest.fn(() => Promise.resolve());
const mockLayoutEffects: { effect: () => (() => void) | void; deps: unknown[] }[] = [];

jest.mock('expo-modules-core', () => ({
  requireNativeViewManager: mockRequireNativeViewManager,
  requireNativeModule: () => ({
    finishRestore: mockFinishRestore,
    prepareUnmount: mockPrepareUnmount,
    start: mockStart,
    stop: mockStop,
  }),
}));

// Ce seam n'a pas de moteur de rendu — il n'a donc pas non plus de dispatcher de hooks, et
// `useLayoutEffect` est posé ici. C'est aussi ce qui fait de lui l'oracle du *choix* du hook : une
// garde repassée en `useEffect` n'enregistrerait plus rien et les démontages ci-dessous tomberaient.
// Il ne dit en revanche rien de l'ordonnancement réel, qui est la seule chose qui la rend correcte.
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useLayoutEffect: (effect: () => () => void, deps: unknown[]) =>
    mockLayoutEffects.push({ effect, deps }),
}));

beforeEach(() => {
  mockLayoutEffects.length = 0;
  mockPrepareUnmount.mockReset();
});

// L'hôte est appelé comme une fonction plutôt que rendu : ce qui se vérifie ici est exactement ce
// que l'hôte passe à la vue native, pas ce qu'il affiche.
async function render(props: Record<string, unknown>): Promise<ReactElement> {
  const { PictureInPicture } = await import('../src/PictureInPicture');
  return (PictureInPicture as unknown as (p: Record<string, unknown>) => ReactElement)({
    children: null,
    ...props,
  });
}

function runLayoutEffects(): (() => void)[] {
  return mockLayoutEffects.map(({ effect }) => effect()).filter((cleanup) => cleanup !== undefined);
}

describe('hôte de projection', () => {
  it('n’arme rien tant que le développeur ne l’a pas demandé', async () => {
    expect((await render({})).props.autoEnter).toBe(false);
  });

  it('arme dès le montage quand autoEnter est posé', async () => {
    expect((await render({ autoEnter: true })).props.autoEnter).toBe(true);
  });

  // La surface publique est `() => void`. Passer le handler natif tel quel livrerait l'événement
  // Expo à l'app : une fuite d'API que rien ne rattrape ensuite, puisqu'elle compile.
  it('ne laisse pas l’événement natif atteindre le callback de l’app', async () => {
    const onStart = jest.fn();

    (await render({ onStart })).props.onStart({ nativeEvent: {} });

    expect(onStart).toHaveBeenCalledWith();
  });

  it('encaisse l’ouverture de la fenêtre quand l’app n’écoute pas', async () => {
    const element = await render({});

    expect(() => element.props.onStart({ nativeEvent: {} })).not.toThrow();
  });

  it('ne laisse pas l’événement natif atteindre le callback de fermeture', async () => {
    const onStop = jest.fn();

    (await render({ onStop })).props.onStop({ nativeEvent: {} });

    expect(onStop).toHaveBeenCalledWith();
  });

  it('encaisse la fermeture de la fenêtre quand l’app n’écoute pas', async () => {
    const element = await render({});

    expect(() => element.props.onStop({ nativeEvent: {} })).not.toThrow();
  });
});

// La prop publique et la prop native ne portent pas le même nom, et l'écart est délibéré :
// `aspectRatio` est aussi un style Yoga, alors que celle-ci ne décrit que la fenêtre. Un renommage
// d'un seul côté ne casse aucun build et ne se verrait que sur device, à la forme de la fenêtre.
describe('ratio de la fenêtre', () => {
  it('laisse la fenêtre prendre la forme du slot quand rien n’est imposé', async () => {
    expect((await render({})).props.windowAspectRatio).toBeUndefined();
  });

  it('transmet au natif le ratio que l’app impose', async () => {
    expect((await render({ aspectRatio: 390 / 72 })).props.windowAspectRatio).toBe(390 / 72);
  });
});

// L'utilisateur a tapé la fenêtre — il n'y a pas d'autre chemin de retour. Répondre au système
// n'est jamais à la charge de l'app : ce qui se vérifie ici, c'est que la lib répond quoi qu'elle
// fasse. Sans réponse, iOS ne ferme pas la fenêtre et la vue reste orpheline hors de l'arbre React.
describe('demande de retour dans l’app', () => {
  beforeEach(() => mockFinishRestore.mockReset());

  it('prévient l’app, puis répond au système', async () => {
    const ordre: string[] = [];
    const onRestoreRequested = jest.fn(async () => {
      ordre.push('app');
    });
    mockFinishRestore.mockImplementation(() => {
      ordre.push('lib');
    });

    const element = await render({ onRestoreRequested });
    await element.props.onRestoreRequested({ nativeEvent: {} });

    expect(onRestoreRequested).toHaveBeenCalledWith();
    expect(ordre).toEqual(['app', 'lib']);
  });

  it('répond au système quand l’app n’écoute pas', async () => {
    const element = await render({});

    await element.props.onRestoreRequested({ nativeEvent: {} });

    expect(mockFinishRestore).toHaveBeenCalled();
  });

  it('répond au système même quand le callback de l’app échoue', async () => {
    const onRestoreRequested = jest.fn(() => Promise.reject(new Error('route inconnue')));
    const element = await render({ onRestoreRequested });

    await expect(element.props.onRestoreRequested({ nativeEvent: {} })).rejects.toThrow(
      'route inconnue'
    );
    expect(mockFinishRestore).toHaveBeenCalled();
  });
});

// `autoEnter`, `start()` et `stop()` désignent le même armement : il n'y a qu'un seul mécanisme
// natif dessous. Ce que ce seam verrouille, c'est que la lib n'en invente pas un second côté JS —
// que l'armement impératif descend au natif au lieu d'être émulé au-dessus de la prop.
describe('armement impératif', () => {
  beforeEach(() => {
    mockStart.mockReset().mockResolvedValue(undefined);
    mockStop.mockReset().mockResolvedValue(undefined);
  });

  it('arme par le natif', async () => {
    const { PictureInPicture } = await import('../src/PictureInPicture');

    await PictureInPicture.start();

    expect(mockStart).toHaveBeenCalled();
  });

  it('désarme par le natif', async () => {
    const { PictureInPicture } = await import('../src/PictureInPicture');

    await PictureInPicture.stop();

    expect(mockStop).toHaveBeenCalled();
  });

  it('armer deux fois de suite est légal', async () => {
    const { PictureInPicture } = await import('../src/PictureInPicture');

    await expect(PictureInPicture.start().then(() => PictureInPicture.start())).resolves.toBeUndefined();
  });

  // L'erreur de développeur — un armement sans hôte monté — remonte telle quelle. L'avaler ici
  // laisserait le développeur devant une fenêtre qui ne s'ouvre jamais, sans rien pour le lui dire.
  it('laisse remonter l’erreur de développeur que le natif lève', async () => {
    mockStart.mockRejectedValue(new Error('aucun hôte monté'));
    const { PictureInPicture } = await import('../src/PictureInPicture');

    await expect(PictureInPicture.start()).rejects.toThrow('aucun hôte monté');
  });
});

// Le développeur démonte son hôte — logout, changement de route, remontage à chaud — pendant que la
// fenêtre est projetée.
describe('garde de démontage', () => {
  it('remet la vue en place quand l’hôte est démonté', async () => {
    await render({});

    for (const cleanup of runLayoutEffects()) cleanup();

    expect(mockPrepareUnmount).toHaveBeenCalled();
  });

  it('ne remet rien en place tant que l’hôte est monté', async () => {
    await render({});

    runLayoutEffects();

    expect(mockPrepareUnmount).not.toHaveBeenCalled();
  });

  it('pose la garde une fois pour toutes, et non à chaque rendu', async () => {
    await render({ autoEnter: true, onStart: jest.fn() });

    expect(mockLayoutEffects).toEqual([{ effect: expect.any(Function), deps: [] }]);
  });
});
