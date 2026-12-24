<div align="center">

# expo-picture-in-picture

**Put any React Native view in the iOS Picture in Picture window. Live, not a video.**

[![npm](https://img.shields.io/npm/v/expo-picture-in-picture?color=5b5be0)](https://www.npmjs.com/package/expo-picture-in-picture)
[![CI](https://github.com/clancywist/expo-picture-in-picture/actions/workflows/ci.yml/badge.svg)](https://github.com/clancywist/expo-picture-in-picture/actions/workflows/ci.yml)
![Platform: iOS](https://img.shields.io/badge/platform-iOS-black)
![Expo SDK 57+](https://img.shields.io/badge/Expo%20SDK-57%2B-black)
[![License: MIT](https://img.shields.io/badge/license-MIT-black)](https://github.com/clancywist/expo-picture-in-picture/blob/main/LICENSE)

<img src="https://raw.githubusercontent.com/clancywist/expo-picture-in-picture/main/docs/demo.gif" alt="A React Native counter keeps counting in a floating window above other apps" width="320" />

</div>

Wrap a component. When the user leaves your app, it floats above whatever they open next, and it keeps
rendering: same React tree, same state, same timers.

```tsx
<PictureInPicture autoEnter style={{ height: 120 }}>
  <WorkoutTimer />
</PictureInPicture>
```

- **Any view.** Text, images, SVG, your own components. No video file, no frame encoding.
- **Really live.** State updates, and children can mount and unmount while the window is open.
- **Nothing to configure.** No background mode, no entitlement, no `Info.plist` key, no audio session.
- **Small API.** One component, one hook, two functions, all typed.

## What can you build?

If you can render it in React Native, you can float it. These four are plain `View` and `Text`:

<table>
<tr>
<td width="50%"><img src="https://raw.githubusercontent.com/clancywist/expo-picture-in-picture/main/docs/workout.png" alt="An orange card with a 42 second rest timer" /><br /><b>Workout timer</b><br />The rest between two sets, over a music app</td>
<td width="50%"><img src="https://raw.githubusercontent.com/clancywist/expo-picture-in-picture/main/docs/recipe.png" alt="A cream card with step 1 of 4 of a recipe" /><br /><b>Recipe</b><br />The current step while the user replies to a message</td>
</tr>
<tr>
<td width="50%"><img src="https://raw.githubusercontent.com/clancywist/expo-picture-in-picture/main/docs/prices.png" alt="A dark card with a bar chart and a price" /><br /><b>Live chart</b><br />Prices, scores, auction bids, a server dashboard</td>
<td width="50%"><img src="https://raw.githubusercontent.com/clancywist/expo-picture-in-picture/main/docs/teleprompter.png" alt="A black card with three lines of a script" /><br /><b>Teleprompter</b><br />A script above the Camera app</td>
</tr>
</table>

Their code is in [`example/demos.tsx`](https://github.com/clancywist/expo-picture-in-picture/blob/main/example/demos.tsx).
More ideas:

- **Progress:** a ride, a delivery, a long upload, an AI task that is still running.
- **Text that moves:** lyrics, a livestream's chat, a live transcript, translated subtitles.
- **Focus:** a Pomodoro session, a parking meter, an exam clock.
- **Notes to keep in view:** a shopping list, a phone script, directions for the next turn.
- **Players without PiP:** a VLC picture, with an [experimental option](#vlc-and-other-native-renderers).

## Install

```sh
npx expo install expo-picture-in-picture
npx expo run:ios --device
```

You need Expo SDK 57 or later, a development build (not Expo Go) and **a real iPhone**: Picture in
Picture does not work on the simulator. On Android and web, your view renders in place and `isSupported` is
`false`, so you can share the code.

## Quick start

```tsx
import { PictureInPicture, usePictureInPicture } from 'expo-picture-in-picture';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

function Counter() {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(id);
  }, []);

  return <Text style={{ backgroundColor: 'black', color: 'white', fontSize: 48 }}>{seconds}</Text>;
}

export default function App() {
  const { isSupported } = usePictureInPicture();

  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: 24 }}>
      <PictureInPicture
        autoEnter
        style={{ height: 120 }}
        placeholder={<Text>Playing in the floating window</Text>}>
        <Counter />
      </PictureInPicture>
      {!isSupported && <Text>Picture in Picture is not available on this device.</Text>}
    </View>
  );
}
```

Run it, go to the home screen, and the counter follows you.

> [!IMPORTANT]
> `autoEnter` and `start()` **arm** the window. It opens when the user leaves the app, never while your
> app is on screen. It stays open if the user returns with the app switcher, until they tap it or you
> call `stop()`.

### Let the user turn it on

```tsx
<Button title="Pin" onPress={() => PictureInPicture.start()} />
<Button title="Unpin" onPress={() => PictureInPicture.stop()} />
```

Tapping the window brings the user back but does not unpin it: it opens again the next time they leave the
app. To put it out of the way without closing it, they can drag it off the side of the screen.

### Go to the right screen when the user comes back

```tsx
<PictureInPicture autoEnter onRestoreRequested={() => router.navigate('/workout')}>
```

## API

### `<PictureInPicture>`

Mount **one** per app, above your navigation, and change its children.

| Prop | Type | Description |
| --- | --- | --- |
| `children` | `ReactNode` | What the window shows. |
| `autoEnter` | `boolean` | Open the window each time the app goes to the background. Default `false`. |
| `placeholder` | `ReactNode` | Fills the empty place in the app while the window is open. |
| `aspectRatio` | `number` | Width divided by height. Defaults to the shape of the view. |
| `style` | `ViewStyle` | Style of the view in the app. Give it a fixed size. |
| `onStart` | `() => void` | The window opened. |
| `onStop` | `() => void` | iOS closed the window. |
| `onStartFailed` | `(error: Error) => void` | iOS tried to open the window and failed. |
| `onRestoreRequested` | `() => void \| Promise<void>` | The user tapped the window to come back. |
| `reviveBackgroundRenderers` | `boolean` | [Experimental](#vlc-and-other-native-renderers). Default `false`. |

### `PictureInPicture.start()` and `PictureInPicture.stop()`

Arm and disarm the window. They control the same setting as `autoEnter` and return a promise. `start()`
rejects if no `<PictureInPicture>` is mounted.

### `usePictureInPicture()`

Works in any component and updates by itself.

| Field | Type | Description |
| --- | --- | --- |
| `isSupported` | `boolean` | The device can show Picture in Picture. |
| `isPossible` | `boolean` | iOS can open the window now. `false` until armed. |
| `isActive` | `boolean` | The window is open. |
| `unavailabilityReason` | `string \| undefined` | `'unsupported-device'` or `'not-currently-possible'`. |

## Good to know

- **The window is not interactive.** A tap brings the user back to your app.
- **The content is scaled, not laid out again.** Design it at a small, fixed size.
- **The window background is black.** `style` stays in the app, so give the content its own colors.
- **Locking the iPhone pauses it.** iOS suspends the app after about 10 seconds. The window then keeps its
  last image and continues after unlock.
- **There is one window for the whole system.** Another app's window can prevent yours from opening.
- **Modals stay out.** React Native's `Modal` renders outside the view, so it does not reach the window.
- **Metal views are untested.** Skia, maps and WebRTC views may stop drawing in the background.
- **Prefer Reanimated for animations.** `requestAnimationFrame` is not throttled in the background and
  drains the battery. The library warns you about it in development.

### The window does not open?

1. Use a real iPhone, and check `isSupported`.
2. Check that `isPossible` is `true` before you leave the app. If not, the view is not armed, not mounted,
   has no size or is off screen.
3. Turn on **Settings › General › Picture in Picture › Start PiP Automatically**.
4. Close the Picture in Picture window of any other app.

### VLC and other native renderers

Some native views stop drawing when the app leaves the screen. VLC then shows a still picture while the
sound continues. `reviveBackgroundRenderers` keeps VLC 3 drawing:

```tsx
<PictureInPicture autoEnter reviveBackgroundRenderers style={{ aspectRatio: 16 / 9 }}>
  <VLCPlayer source={{ uri }} style={{ flex: 1 }} />
</PictureInPicture>
```

It relies on VLC internals, so it is **experimental** and may change in any release. To keep playing in the
background, your app also needs the `audio` background mode, as any player does.

## Picture in Picture or Live Activities?

| | This library | Live Activities |
| --- | --- | --- |
| Floats above other apps | ✅ | ❌ |
| Any React component | ✅ | ❌ SwiftUI |
| Works on the Lock Screen | ❌ pauses | ✅ |
| Works when the app is not running | ❌ | ✅ with push |

Choose Live Activities for small, structured data that changes slowly. Choose this library to keep a live
part of your app in view while people use another one.

## App Review

No App Review guideline forbids Picture in Picture for content other than video, and this library declares
no special capability. Apps such as
[Pop Out Timer](https://apps.apple.com/us/app/pop-out-timer-stopwatch-clock/id1352722326) and
[Picture in Picture Notes](https://apps.apple.com/us/app/picture-in-picture-notes-pip/id1618652473) do
this on the App Store (they are not made with this library). The reviewer still has the last word. Show
something useful in the window; do not use it only to keep your app running.

## Coding agents

The package ships an [`AGENTS.md`](https://github.com/clancywist/expo-picture-in-picture/blob/main/packages/expo-picture-in-picture/AGENTS.md)
with integration rules and common mistakes. Point your agent to it:

```text
Read node_modules/expo-picture-in-picture/AGENTS.md before you use expo-picture-in-picture.
```

## Contributing

Bug reports and pull requests are welcome. Include your iPhone model, iOS version and Expo SDK. To work on
the library, start with the
[contributor guide](https://github.com/clancywist/expo-picture-in-picture/blob/main/AGENTS.md).

## License

MIT
