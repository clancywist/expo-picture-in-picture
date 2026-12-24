# Contributing to expo-picture-in-picture

npm workspace. The library is in `packages/expo-picture-in-picture`, and `example` is the app that tests it
on a device. To use the library in an app, read `packages/expo-picture-in-picture/AGENTS.md` instead.

Run `npm install`, then `npm run typecheck` and `npm test`. CI runs both. They cover types and JS only.

## How it works

`ExpoPictureInPictureView` is a Fabric component view with the React children mounted directly on it. When
the window opens, `PipProjection` moves that view into an `AVPictureInPictureVideoCallViewController`. It
moves the view back when the window closes. React keeps rendering into it throughout.

## Guarantees

These are the contract. A change that breaks one is a breaking change:

1. The view keeps rendering in the window.
2. Its children can mount and unmount there.
3. It returns to its place in the app however the window closes.
4. Unmounting the host while the window is open does not crash the app.
5. An open window survives navigation.

## Invariants

- Move the component view itself, never its children or a wrapper. Fabric checks each child's parent.
- Keep the native view alone in its `collapsable={false}` parent. Fabric unmounts by index, so a sibling
  would crash while the view is in the window.
- Keep `useLayoutEffect` with empty deps in `useUnmountGuard`. A passive effect runs too late.
- Never call `startPictureInPicture()`. Automatic start is the only path.
- Destroy the controller to disarm. `stopPictureInPicture()` closes the window but leaves it armed.
- Declare no `Info.plist` key, entitlement, background mode or audio session. A test checks the plugin.
- Update `type-tests/surface.tsx` with any change to the public API.
- `unstable_trace` is maintainer tooling, outside semantic versioning.

## Test on an iPhone

Any change in `ios/` or to effects in `src/` needs a real iPhone; the simulator has no Picture in Picture.

```sh
cd example && npx expo prebuild --platform ios --clean && npm run ios
```

The app opens on a showcase. Tap `Open the test bench` before you follow the steps below.

Use a Debug build: Fabric's assertion crashes on a broken guarantee 2 or 4, whereas Release only shows an
empty window.

| Guarantee | Steps | Expected |
| --- | --- | --- |
| 1, 2 | Go to the home screen | The counter runs, and its dots appear and disappear |
| 3 | Tap the window; open it again, return with the app switcher, tap `6 · unpin` | The counter is back in its place both times |
| 4 | Tap `5 · unmount the host on open`, go to the home screen, wait 6 s | No crash; the counter is back in the app |
| 5 | Open the window, return with the app switcher, tap `4 · navigate elsewhere` | The window stays open |
| Disarm | Tap `6 · unpin`, go to the home screen | No window opens |
| Removed host | Tap `10 · remove the host`, go to the home screen | No window opens |
| Placeholder | Open the window, return with the app switcher, tap the window | No crash; the placeholder gives way to the counter |

For measurements, record a trace with buttons 1 to 3, pull it with `npm run trace:pull` and read it with
`npm run trace:read -- <file>`.

## Release

1. Update `version` and `CHANGELOG.md` in the package, and merge to `main`.
2. Push a tag that matches the version, such as `v0.1.1`. `.github/workflows/publish.yml` publishes to npm.
