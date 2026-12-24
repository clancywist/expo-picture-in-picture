import type { ReactElement } from 'react';

const mockRequireNativeView = jest.fn(() => 'NativeView');
const mockFinishRestore = jest.fn();
const mockPrepareUnmount = jest.fn();
const mockStart = jest.fn(() => Promise.resolve());
const mockStop = jest.fn(() => Promise.resolve());
const mockLayoutEffects: { effect: () => (() => void) | void; deps: unknown[] }[] = [];

jest.mock('expo', () => ({
  requireNativeView: mockRequireNativeView,
  requireNativeModule: () => ({
    finishRestore: mockFinishRestore,
    prepareUnmount: mockPrepareUnmount,
    start: mockStart,
    stop: mockStop,
  }),
}));

const mockPlatform = { OS: 'ios' };

jest.mock('react-native', () => ({
  Platform: mockPlatform,
  View: 'View',
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: 'absoluteFill' },
}));

const mockPipState = jest.fn(() => ({ isSupported: true, isPossible: true, isActive: false }));

jest.mock('../src/usePictureInPicture', () => ({ usePictureInPicture: () => mockPipState() }));

// No renderer here, so `useLayoutEffect` is stubbed. This also catches a switch to `useEffect`, but it
// cannot check the ordering against Fabric, which needs a device.
jest.mock('react', () => ({
  ...jest.requireActual('react'),
  useLayoutEffect: (effect: () => () => void, deps: unknown[]) =>
    mockLayoutEffects.push({ effect, deps }),
  useEffect: () => {},
}));

// Mounted hosts are counted in the module, so each test loads a fresh copy.
beforeEach(() => {
  jest.resetModules();
  mockLayoutEffects.length = 0;
  mockPlatform.OS = 'ios';
  mockPrepareUnmount.mockReset();
  mockPipState.mockReset().mockReturnValue({ isSupported: true, isPossible: true, isActive: false });
});

// Called as a function: the tests check what the host passes to the native view.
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

/** The view that holds the native view's place while it is in the window. */
function slotOf(host: ReactElement): ReactElement {
  return childrenOf(host)[0];
}

async function render(props: Record<string, unknown>): Promise<ReactElement> {
  return slotOf(await renderHost(props)).props.children;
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

/** Also runs the layout effects, for tests about mounting. */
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

  // Passing the native handler straight through would leak the Expo event to the app and still compile.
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

// Fabric unmounts by index and asserts it. While the native view is in the window, any sibling would
// have the wrong index, so the native view must be the only child of a view that Fabric cannot flatten.
describe('isolation of the native view', () => {
  it('has no sibling, even with a placeholder', async () => {
    const slot = slotOf(await renderHost({ placeholder: 'placeholder' }));

    expect(slot.type).toBe('View');
    expect(slot.props.collapsable).toBe(false);
    expect(slot.props.children.type).toBe('NativeView');
  });
});

describe('other platforms', () => {
  it('shows the children in place without the native view', async () => {
    mockPlatform.OS = 'android';
    mockRequireNativeView.mockClear();

    const element = await render({ children: 'content', autoEnter: true });
    const plain = (element.type as (props: unknown) => ReactElement)(element.props);

    expect(mockRequireNativeView).not.toHaveBeenCalled();
    expect(plain.type).toBe('View');
    expect(plain.props.children).toBe('content');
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

  // A remount is not a second host. The refusal below proves that hosts are still being counted.
  it('lets a host remount after the first one unmounts', async () => {
    const unmount = await mountHost();
    unmount();

    await mountHost();

    await expect(mountHost()).rejects.toThrow();
  });
});

// No promise is in flight to carry this error, so it is thrown asynchronously.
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

// The names differ on purpose: `aspectRatio` is also a Yoga style. Renaming one side still compiles.
describe('window ratio', () => {
  it('lets the window take the shape of the slot when nothing is imposed', async () => {
    expect((await render({})).props.windowAspectRatio).toBeUndefined();
  });

  it('passes the ratio the app imposes down to the native side', async () => {
    expect((await render({ aspectRatio: 390 / 72 })).props.windowAspectRatio).toBe(390 / 72);
  });
});

// Must stay off by default: it turns background GPU work back on.
describe('background renderer revival', () => {
  it('is off when the app does not ask for it', async () => {
    expect((await render({})).props.reviveBackgroundRenderers).toBe(false);
  });

  it('reaches the native side under the name the Swift reads', async () => {
    expect((await render({ reviveBackgroundRenderers: true })).props.reviveBackgroundRenderers).toBe(true);
  });
});

// iOS does not close the window until it gets an answer, so the library must always send one.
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

// Imperative arming must reach the native side, not be emulated on top of the prop.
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

  // Swallowing this error would leave a window that never opens, with no explanation.
  it('lets the developer error the native side throws come back up', async () => {
    mockStart.mockRejectedValue(new Error('no host mounted'));
    const { PictureInPicture } = await import('../src/PictureInPicture');

    await expect(PictureInPicture.start()).rejects.toThrow('no host mounted');
  });
});

// The placeholder overlays the empty slot while the content is in the window.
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

  // The content is still in the app: the placeholder would cover it.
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

  // `isActive` covers every way of closing the window.
  it('removes the placeholder on close', async () => {
    const placeholder = <mark />;
    const host = await renderHost({ placeholder });
    mockPipState.mockReturnValue({ isSupported: true, isPossible: true, isActive: true });
    expect(renderPlaceholder(host)).not.toBeNull();

    mockPipState.mockReturnValue({ isSupported: true, isPossible: true, isActive: false });

    expect(renderPlaceholder(host)).toBeNull();
  });

  // Reading the state in the host would re-render the projected content on every open and close.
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
