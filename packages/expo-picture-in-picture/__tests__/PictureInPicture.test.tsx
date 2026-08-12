import type { ReactElement } from 'react';

const mockRequireNativeViewManager = jest.fn(() => 'NativeView');

jest.mock('expo-modules-core', () => ({
  requireNativeViewManager: mockRequireNativeViewManager,
  requireNativeModule: () => ({}),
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
});
