# Using expo-picture-in-picture

Shows a live React Native view in the iOS Picture in Picture window. On Android and web it renders the
children in place and `isSupported` is `false`, so shared code can import it. This file covers what the
types do not tell you; props are documented in `src/PictureInPicture.types.ts`.

**Arming** is the core idea. `autoEnter`, `PictureInPicture.start()` and `PictureInPicture.stop()` all set
one app-wide armed state. While armed, the window opens every time the app goes to the background.

## Integrate

1. Install with `npx expo install expo-picture-in-picture`, then rebuild the native app with
   `npx expo run:ios --device`. Requires Expo SDK 57+ and a development build. No config plugin entry,
   `Info.plist` key or background mode is needed for the library itself.
2. Mount one `<PictureInPicture>` above the navigation container, with a fixed size, and swap its children.
3. Arm it with `autoEnter={condition}` where the condition is app state, for example "a timer is running".
4. Pass `onRestoreRequested` to navigate to the matching screen. If it returns a promise, iOS keeps the
   window open until the promise settles.
5. Hide the feature when `isSupported` is `false`.

Done when, on a real iPhone, the window opens on leaving the app, updates there, and the view is back in
place after tapping the window and after calling `stop()` while it is open. Simulators cannot show it: ask the user to run this
check and report it as untested until they do.

## Rules

- **One host.** A second mounted `<PictureInPicture>` throws. Lift the host up instead of adding one per
  screen.
- **Pair `start()` with `stop()`.** An arming by `start()` outlives the host and applies to the next one.
  `autoEnter` ends when its host unmounts.
- **Put `<Suspense>` inside the host, not above it.** Hiding the host pulls the content out of an open
  window, which stays black.
- **Style the content, not only the host.** The host's `style` stays in the app; the window shows the
  children on black.
- **Read `isActive` for state.** `onStop` fires when iOS closes the window, not after `stop()`.
- **Design for scaling.** The content is scaled from its size in the app, not laid out again. Changes to
  `aspectRatio` apply the next time the window opens.
- **Animate with `react-native-reanimated`.** A `requestAnimationFrame` loop runs unthrottled in the
  background.
- **Keep the content passive.** The window receives no touches. `Modal` renders outside the host and does
  not appear in it.

## Behavior that looks like a bug

| What you see | Why |
| --- | --- |
| `start()` resolves and nothing opens | Expected: the window opens when the app goes to the background. |
| The window opens again after the user tapped it to come back | Still armed. Call `stop()`. |
| The window stays open over the app after returning with the app switcher | iOS closes it only on a tap. To close it yourself, call `stop()`, wait for `isActive` to be `false`, then arm again. |
| Nothing opens and `onStartFailed` does not fire | iOS reports nothing when the host is unarmed, unmounted, without size or off screen. Check `isPossible` before leaving the app. The user may also have turned off Settings › General › Picture in Picture. |
| The window freezes when the iPhone is locked | iOS suspends the app after about 10 seconds. It continues after unlock. |
| `could not find its native module` | Expo Go, or a native build made before the install. Rebuild. |
| Still picture over running sound | A native renderer stopped in the background. For VLC 3, set `reviveBackgroundRenderers` (experimental). Skia, maps and WebRTC views are untested. |

`unstable_trace` is for maintainers of the library. It is not part of the public API.
