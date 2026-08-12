import type { ReactElement } from 'react';

const mockRequireNativeViewManager = jest.fn(() => 'NativeView');
const mockFinishRestore = jest.fn();

jest.mock('expo-modules-core', () => ({
  requireNativeViewManager: mockRequireNativeViewManager,
  requireNativeModule: () => ({ finishRestore: mockFinishRestore }),
}));

// L'hôte est appelé comme une fonction plutôt que rendu : ce seam n'a pas de moteur de rendu, et
// ce qui se vérifie ici est exactement ce que l'hôte passe à la vue native, pas ce qu'il affiche.
async function render(props: Record<string, unknown>): Promise<ReactElement> {
  const { PictureInPicture } = await import('../src/PictureInPicture');
  return (PictureInPicture as unknown as (p: Record<string, unknown>) => ReactElement)({
    children: null,
    ...props,
  });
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
