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

// This seam has no renderer — so it has no hook dispatcher either, and `useLayoutEffect` is stubbed
// here. That is also what makes it the oracle for the *choice* of hook: a guard moved back to
// `useEffect` would register nothing and the unmounts below would collapse. It says nothing, on the
// other hand, about the actual ordering, which is the only thing that makes the guard correct.
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useLayoutEffect: (effect: () => () => void, deps: unknown[]) =>
    mockLayoutEffects.push({ effect, deps }),
  useEffect: () => {},
}));

// The single host is counted in a module, not in a context: without a fresh store, a test that mounts
// a host would leave the next one believing a second is on its way up.
beforeEach(() => {
  jest.resetModules();
  mockLayoutEffects.length = 0;
  mockPrepareUnmount.mockReset();
  mockPipState.mockReset().mockReturnValue({ isSupported: true, isPossible: true, isActive: false });
});

// The host is called as a function rather than rendered: what is checked here is exactly what the host
// passes to the native view, not what it displays.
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

/** The placeholder is a separate component — it has to be called to see what it renders. */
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

/** The other cases only need what the host renders; these ones are about the mounting itself. */
async function mountHost(): Promise<() => void> {
  const posed = mockLayoutEffects.length;
  await render({});
  const cleanups = runLayoutEffects(posed);

  return () => {
    for (const cleanup of cleanups) cleanup();
  };
}

describe('projection host', () => {
  it('arms nothing until the developer asks for it', async () => {
    expect((await render({})).props.autoEnter).toBe(false);
  });

  it('arms from mount when autoEnter is set', async () => {
    expect((await render({ autoEnter: true })).props.autoEnter).toBe(true);
  });

  // The public surface is `() => void`. Passing the native handler straight through would hand the
  // Expo event to the app: an API leak that nothing catches afterwards, since it compiles.
  it('does not let the native event reach the app callback', async () => {
    const onStart = jest.fn();

    (await render({ onStart })).props.onStart({ nativeEvent: {} });

    expect(onStart).toHaveBeenCalledWith();
  });

  it('absorbs the window opening when the app is not listening', async () => {
    const element = await render({});

    expect(() => element.props.onStart({ nativeEvent: {} })).not.toThrow();
  });

  it('does not let the native event reach the close callback', async () => {
    const onStop = jest.fn();

    (await render({ onStop })).props.onStop({ nativeEvent: {} });

    expect(onStop).toHaveBeenCalledWith();
  });

  it('absorbs the window closing when the app is not listening', async () => {
    const element = await render({});

    expect(() => element.props.onStop({ nativeEvent: {} })).not.toThrow();
  });
});

describe('window failing to open', () => {
  it('delivers the failure to the app as an Error, not as a native event', async () => {
    const onStartFailed = jest.fn();

    (await render({ onStartFailed })).props.onStartFailed({
      nativeEvent: { message: 'PiP unavailable' },
    });

    expect(onStartFailed).toHaveBeenCalledWith(expect.any(Error));
    expect(onStartFailed.mock.calls[0][0].message).toBe('PiP unavailable');
  });

  it('absorbs the failure when the app is not listening', async () => {
    const element = await render({});

    expect(() =>
      element.props.onStartFailed({ nativeEvent: { message: 'PiP unavailable' } })
    ).not.toThrow();
  });
});

describe('single host', () => {
  it('refuses a second host while naming the cause and the fix', async () => {
    await mountHost();

    await expect(mountHost()).rejects.toThrow(
      /only one <PictureInPicture> host[\s\S]*keep just one/i
    );
  });

  // Changing route, logging out, hot reloading: the host goes away and comes back, and that remount is
  // not a second host. The refusal that follows is what tells a correct count apart from one that has
  // simply stopped counting.
  it('lets a host remount after the first one unmounts', async () => {
    const unmount = await mountHost();
    unmount();

    await mountHost();

    await expect(mountHost()).rejects.toThrow();
  });
});

// The anchor left the view tree while iOS was opening the window: the window will stay empty. Nothing
// on the app side is waiting for that news — no promise is in flight — so it is rethrown out of band,
// where nothing can swallow it any more: LogBox in dev, fatal failure in production.
describe('developer error reported by the native side', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('rethrows the message outside the app stack', async () => {
    const element = await render({});

    element.props.onDeveloperError({ nativeEvent: { message: 'host detached' } });

    expect(() => jest.runAllTimers()).toThrow('host detached');
  });

  it('does not send it back up into the native caller, which would do nothing with it', async () => {
    const element = await render({});

    expect(() =>
      element.props.onDeveloperError({ nativeEvent: { message: 'host detached' } })
    ).not.toThrow();
  });
});

// The public prop and the native prop do not share a name, and the difference is deliberate:
// `aspectRatio` is also a Yoga style, whereas this one describes nothing but the window. Renaming one
// side breaks no build and would only show up on device, in the shape of the window.
describe('window ratio', () => {
  it('lets the window take the shape of the slot when nothing is imposed', async () => {
    expect((await render({})).props.windowAspectRatio).toBeUndefined();
  });

  it('passes the ratio the app imposes down to the native side', async () => {
    expect((await render({ aspectRatio: 390 / 72 })).props.windowAspectRatio).toBe(390 / 72);
  });
});

// Off unless asked for: waking background renderers re-enables GPU work they disable on purpose, so an
// app that projects ordinary views must never pay for it by default.
describe('background renderer revival', () => {
  it('is off when the app does not ask for it', async () => {
    expect((await render({})).props.reviveBackgroundRenderers).toBe(false);
  });

  it('reaches the native side under the name the Swift reads', async () => {
    expect((await render({ reviveBackgroundRenderers: true })).props.reviveBackgroundRenderers).toBe(true);
  });
});

// The user tapped the window — there is no other way back. Answering the system is never the app's
// job: what is checked here is that the library answers whatever the app does. Without an answer, iOS
// does not close the window and the view stays orphaned outside the React tree.
describe('request to come back into the app', () => {
  beforeEach(() => mockFinishRestore.mockReset());

  it('notifies the app, then answers the system', async () => {
    const order: string[] = [];
    const onRestoreRequested = jest.fn(async () => {
      order.push('app');
    });
    mockFinishRestore.mockImplementation(() => {
      order.push('lib');
    });

    const element = await render({ onRestoreRequested });
    await element.props.onRestoreRequested({ nativeEvent: {} });

    expect(onRestoreRequested).toHaveBeenCalledWith();
    expect(order).toEqual(['app', 'lib']);
  });

  it('answers the system when the app is not listening', async () => {
    const element = await render({});

    await element.props.onRestoreRequested({ nativeEvent: {} });

    expect(mockFinishRestore).toHaveBeenCalled();
  });

  it('answers the system even when the app callback fails', async () => {
    const onRestoreRequested = jest.fn(() => Promise.reject(new Error('unknown route')));
    const element = await render({ onRestoreRequested });

    await expect(element.props.onRestoreRequested({ nativeEvent: {} })).rejects.toThrow(
      'unknown route'
    );
    expect(mockFinishRestore).toHaveBeenCalled();
  });
});

// `autoEnter`, `start()` and `stop()` designate the same arming: there is only one native mechanism
// underneath. What this seam locks down is that the library does not invent a second one on the JS
// side — that imperative arming goes down to the native side instead of being emulated over the prop.
describe('imperative arming', () => {
  beforeEach(() => {
    mockStart.mockReset().mockResolvedValue(undefined);
    mockStop.mockReset().mockResolvedValue(undefined);
  });

  it('arms through the native side', async () => {
    const { PictureInPicture } = await import('../src/PictureInPicture');

    await PictureInPicture.start();

    expect(mockStart).toHaveBeenCalled();
  });

  it('disarms through the native side', async () => {
    const { PictureInPicture } = await import('../src/PictureInPicture');

    await PictureInPicture.stop();

    expect(mockStop).toHaveBeenCalled();
  });

  it('arming twice in a row is legal', async () => {
    const { PictureInPicture } = await import('../src/PictureInPicture');

    await expect(PictureInPicture.start().then(() => PictureInPicture.start())).resolves.toBeUndefined();
  });

  // The developer error — arming with no host mounted — comes back up as it is. Swallowing it here
  // would leave the developer in front of a window that never opens, with nothing to tell them why.
  it('lets the developer error the native side throws come back up', async () => {
    mockStart.mockRejectedValue(new Error('no host mounted'));
    const { PictureInPicture } = await import('../src/PictureInPicture');

    await expect(PictureInPicture.start()).rejects.toThrow('no host mounted');
  });
});

// While the content is away in the window, the app does not keep a hole. Everything is JS: an outer
// view holds the layout slot, the native view leaves, the placeholder overlays it.
describe('placeholder while projecting', () => {
  it('puts the app style on the view that keeps the slot, not on the one that leaves', async () => {
    const style = { height: 72 };

    const host = await renderHost({ style });

    expect(host.props.style).toBe(style);
    expect(childrenOf(host)[0].props.style).not.toBe(style);
  });

  it('leaves the hole bare when the app has nothing to put in it', async () => {
    mockPipState.mockReturnValue({ isSupported: true, isPossible: true, isActive: true });

    expect(renderPlaceholder(await renderHost({}))).toBeNull();
  });

  // The content is still with the app: overlaying it now would show it twice on screen.
  it('shows nothing until the window is open', async () => {
    const placeholder = <mark />;

    expect(renderPlaceholder(await renderHost({ placeholder }))).toBeNull();
  });

  it('overlays the placeholder on the vacated slot', async () => {
    const placeholder = <mark />;
    mockPipState.mockReturnValue({ isSupported: true, isPossible: true, isActive: true });

    const overlay = renderPlaceholder(await renderHost({ placeholder }));

    expect(overlay?.props.children).toBe(placeholder);
    expect(overlay?.props.style).toBe('absoluteFill');
  });

  // Whatever the closing path: `isActive` is what carries it, and it comes from KVO.
  it('removes the placeholder on close', async () => {
    const placeholder = <mark />;
    const host = await renderHost({ placeholder });
    mockPipState.mockReturnValue({ isSupported: true, isPossible: true, isActive: true });
    expect(renderPlaceholder(host)).not.toBeNull();

    mockPipState.mockReturnValue({ isSupported: true, isPossible: true, isActive: false });

    expect(renderPlaceholder(host)).toBeNull();
  });

  // The state of the projection changes on every opening and every closing. Reading it in the host
  // would re-render the projected subtree on each one, for a placeholder the app did not even ask for
  // — hence a separate component, mounted only when there is something to show.
  it('only reads the projection state once the app has a placeholder', async () => {
    await renderHost({});

    expect(mockPipState).not.toHaveBeenCalled();
  });
});

// The developer unmounts their host — logout, route change, hot reload — while the window is projected.
describe('unmount guard', () => {
  it('puts the view back when the host is unmounted', async () => {
    await render({});

    for (const cleanup of runLayoutEffects()) cleanup();

    expect(mockPrepareUnmount).toHaveBeenCalled();
  });

  it('puts nothing back while the host is mounted', async () => {
    await render({});

    runLayoutEffects();

    expect(mockPrepareUnmount).not.toHaveBeenCalled();
  });

  it('sets the guard once and for all, not on every render', async () => {
    await render({ autoEnter: true, onStart: jest.fn() });

    expect(mockLayoutEffects).toEqual([
      { effect: expect.any(Function), deps: [] },
      { effect: expect.any(Function), deps: [] },
    ]);
  });
});
