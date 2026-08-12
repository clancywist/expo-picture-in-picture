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

jest.mock('react-native', () => ({
  View: 'View',
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: 'absoluteFill' },
}));

const mockPipState = jest.fn(() => ({ isSupported: true, isPossible: true, isActive: false }));

jest.mock('../src/usePictureInPicture', () => ({ usePictureInPicture: () => mockPipState() }));

// Ce seam n'a pas de moteur de rendu — il n'a donc pas non plus de dispatcher de hooks, et
// `useLayoutEffect` est posé ici. C'est aussi ce qui fait de lui l'oracle du *choix* du hook : une
// garde repassée en `useEffect` n'enregistrerait plus rien et les démontages ci-dessous tomberaient.
// Il ne dit en revanche rien de l'ordonnancement réel, qui est la seule chose qui la rend correcte.
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useLayoutEffect: (effect: () => () => void, deps: unknown[]) =>
    mockLayoutEffects.push({ effect, deps }),
  useEffect: () => {},
}));

// L'hôte unique se compte dans un module, pas dans un contexte : sans magasin neuf, un test qui
// monte un hôte laisserait le suivant croire qu'un second est en train de monter.
beforeEach(() => {
  jest.resetModules();
  mockLayoutEffects.length = 0;
  mockPrepareUnmount.mockReset();
  mockPipState.mockReset().mockReturnValue({ isSupported: true, isPossible: true, isActive: false });
});

// L'hôte est appelé comme une fonction plutôt que rendu : ce qui se vérifie ici est exactement ce
// que l'hôte passe à la vue native, pas ce qu'il affiche.
async function renderHost(props: Record<string, unknown>): Promise<ReactElement> {
  const { PictureInPicture } = await import('../src/PictureInPicture');
  return (PictureInPicture as unknown as (p: Record<string, unknown>) => ReactElement)({
    children: null,
    ...props,
  });
}

function childrenOf(host: ReactElement): [ReactElement, ReactElement | null] {
  return host.props.children;
}

async function render(props: Record<string, unknown>): Promise<ReactElement> {
  return childrenOf(await renderHost(props))[0];
}

/** Le remplacement est un composant à part — il faut l'appeler pour voir ce qu'il rend. */
function renderPlaceholder(host: ReactElement): ReactElement | null {
  const element = childrenOf(host)[1];
  if (!element) return null;
  return (element.type as (props: unknown) => ReactElement | null)(element.props);
}

function runLayoutEffects(from = 0): (() => void)[] {
  return mockLayoutEffects
    .slice(from)
    .map(({ effect }) => effect())
    .filter((cleanup) => cleanup !== undefined);
}

/** Les autres cas n'ont besoin que de ce que l'hôte rend ; ceux-ci portent sur le montage lui-même. */
async function mountHost(): Promise<() => void> {
  const posed = mockLayoutEffects.length;
  await render({});
  const cleanups = runLayoutEffects(posed);

  return () => {
    for (const cleanup of cleanups) cleanup();
  };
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

describe('échec d’ouverture de la fenêtre', () => {
  it('livre l’échec à l’app en Error, et non en événement natif', async () => {
    const onStartFailed = jest.fn();

    (await render({ onStartFailed })).props.onStartFailed({
      nativeEvent: { message: 'PiP indisponible' },
    });

    expect(onStartFailed).toHaveBeenCalledWith(expect.any(Error));
    expect(onStartFailed.mock.calls[0][0].message).toBe('PiP indisponible');
  });

  it('encaisse l’échec quand l’app n’écoute pas', async () => {
    const element = await render({});

    expect(() =>
      element.props.onStartFailed({ nativeEvent: { message: 'PiP indisponible' } })
    ).not.toThrow();
  });
});

describe('hôte unique', () => {
  it('refuse un second hôte en nommant la cause et le correctif', async () => {
    await mountHost();

    await expect(mountHost()).rejects.toThrow(
      /un seul hôte <PictureInPicture>[\s\S]*n’en garder qu’un/i
    );
  });

  // Changer de route, se déconnecter, recharger à chaud : l'hôte s'en va et revient, et ce
  // remontage-là n'est pas un second hôte. Le refus qui suit est ce qui distingue un compte juste
  // d'un compte qui aurait simplement cessé de compter.
  it('laisse remonter un hôte après le démontage du premier', async () => {
    const unmount = await mountHost();
    unmount();

    await mountHost();

    await expect(mountHost()).rejects.toThrow();
  });
});

// L'ancre a quitté l'arbre des vues pendant qu'iOS ouvrait la fenêtre : celle-ci restera vide. Rien
// n'attend cette nouvelle côté app — aucune promesse n'est en cours — donc elle est relancée hors
// bande, où plus rien ne peut l'avaler : LogBox en dev, échec fatal en prod.
describe('erreur de développeur signalée par le natif', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('relance le message hors de la pile de l’app', async () => {
    const element = await render({});

    element.props.onDeveloperError({ nativeEvent: { message: 'hôte détaché' } });

    expect(() => jest.runAllTimers()).toThrow('hôte détaché');
  });

  it('ne le fait pas remonter dans l’appelant natif, qui n’en ferait rien', async () => {
    const element = await render({});

    expect(() =>
      element.props.onDeveloperError({ nativeEvent: { message: 'hôte détaché' } })
    ).not.toThrow();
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

// Pendant que le contenu est parti dans la fenêtre, l'app ne garde pas un trou. Tout est en JS :
// une vue externe tient le slot de layout, la vue native s'en va, le remplacement se superpose.
describe('remplacement pendant la projection', () => {
  it('pose le style de l’app sur la vue qui garde le slot, et non sur celle qui part', async () => {
    const style = { height: 72 };

    const host = await renderHost({ style });

    expect(host.props.style).toBe(style);
    expect(childrenOf(host)[0].props.style).not.toBe(style);
  });

  it('laisse le trou nu quand l’app n’a rien à y mettre', async () => {
    mockPipState.mockReturnValue({ isSupported: true, isPossible: true, isActive: true });

    expect(renderPlaceholder(await renderHost({}))).toBeNull();
  });

  // Le contenu est encore chez l'app : le superposer maintenant le doublerait à l'écran.
  it('ne montre rien tant que la fenêtre n’est pas ouverte', async () => {
    const placeholder = <mark />;

    expect(renderPlaceholder(await renderHost({ placeholder }))).toBeNull();
  });

  it('superpose le remplacement à l’emplacement libéré', async () => {
    const placeholder = <mark />;
    mockPipState.mockReturnValue({ isSupported: true, isPossible: true, isActive: true });

    const overlay = renderPlaceholder(await renderHost({ placeholder }));

    expect(overlay?.props.children).toBe(placeholder);
    expect(overlay?.props.style).toBe('absoluteFill');
  });

  // Quel que soit le chemin de fermeture : c'est `isActive` qui le porte, et il vient de KVO.
  it('retire le remplacement à la fermeture', async () => {
    const placeholder = <mark />;
    const host = await renderHost({ placeholder });
    mockPipState.mockReturnValue({ isSupported: true, isPossible: true, isActive: true });
    expect(renderPlaceholder(host)).not.toBeNull();

    mockPipState.mockReturnValue({ isSupported: true, isPossible: true, isActive: false });

    expect(renderPlaceholder(host)).toBeNull();
  });

  // L'état de la projection change à chaque ouverture et à chaque fermeture. Le lire dans l'hôte
  // ferait re-rendre le sous-arbre projeté à chacune, pour un remplacement que l'app n'a même pas
  // demandé — d'où un composant à part, qui n'est monté que s'il y a quelque chose à montrer.
  it('ne lit l’état de la projection que lorsque l’app a un remplacement', async () => {
    await renderHost({});

    expect(mockPipState).not.toHaveBeenCalled();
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

    expect(mockLayoutEffects).toEqual([
      { effect: expect.any(Function), deps: [] },
      { effect: expect.any(Function), deps: [] },
    ]);
  });
});
