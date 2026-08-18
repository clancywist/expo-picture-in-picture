# expo-picture-in-picture

Project a **live** React Native subtree into the iOS Picture in Picture window. The content keeps
updating while the user is in another app, and the window floats above whatever they are using.

iOS only. Expo SDK 57 / React Native 0.86 or later, New Architecture, physical device.

![The example app: a React Native counter in the app, then the same counter still counting in the
Picture in Picture window over the home screen and another
app.](https://raw.githubusercontent.com/clancywist/expo-picture-in-picture/main/docs/demo.gif)

The counter above is a plain `<View>` with a `setInterval`. Nothing in that window is a video: the app
leaves the foreground, and the same React subtree carries on rendering inside the floating window. The
app that recorded it is in `example/`.

## Is this the right tool?

**The competitor is not another PiP library, it is Live Activities**, and Live Activities wins wherever
the data is structured, fits in 4 KB and updates slowly — without requiring a live process. A match
score, a delivery tracker: use `ActivityKit`. An audio player is already covered by the system Now
Playing.

What is left to Picture in Picture is exclusive, and it is this library's whole promise:

> **Keep a live piece of your UI in front of the user while they use another app**, with arbitrary
> pixels, with no 4 KB or 8 h ceiling, with no server push to build, and reusing the React components
> your app already has.

A Live Activity does not float above the app in use: full screen elsewhere, all that is left of it is
the Dynamic Island pill. That is the whole difference.

## Install

```sh
npx expo install expo-picture-in-picture
npx expo run:ios --device
```

This library contains native code, so it does not run in Expo Go — a dev client is required. It adds
nothing to your app: **no `Info.plist` key, no entitlement, no background mode, no audio session, no
sound.** The config plugin ships empty of native content, and a test fails if it ever starts writing
anything.

## Use

```tsx
import { PictureInPicture, usePictureInPicture } from 'expo-picture-in-picture';

function App() {
  const { isSupported, isPossible, isActive } = usePictureInPicture();

  return (
    <PictureInPicture
      autoEnter
      style={{ height: 72 }}
      placeholder={<Text>Playing in the floating window…</Text>}
      onRestoreRequested={() => navigation.navigate('Player')}>
      <MiniPlayer />
    </PictureInPicture>
  );
}
```

**One host per app, mounted above your navigation, whose children you change.** Mounting a second one
throws. The host may be invisible or covered — the constraint is geometric, not visual — but it must
stay mounted and occupy a non-zero rectangle on screen.

**`autoEnter` arms; it does not open the window.** The window opens on the next backgrounding, never
while your app is in the foreground. An arming that does nothing on screen has succeeded.
`PictureInPicture.start()` and `.stop()` set and clear the same arming, imperatively.

The full behaviour of every prop, every callback and their limits lives in the TSDoc on the symbols
themselves — your editor shows it on hover. This README does not restate it, so there is only one place
to correct when a fact changes.

## What this library guarantees

Five mechanism guarantees, and that is the whole contract:

1. The subtree is reparented into the window and **keeps rendering there**.
2. Structurally re-rendering the projected subtree is legal — children may mount and unmount.
3. The view **comes back to its place** when PiP ends, whatever the closing path.
4. Unmounting the host itself, window open, **does not break your app**.
5. An **already open window survives its anchor disappearing** — navigating elsewhere does not close it.

**Where the evidence comes from.** All five were proven on device on the throwaway prototype this
library was written from — iPhone 17 Pro Max, iOS 26.5.2, Expo SDK 57 / RN 0.86, a single device — and
are recorded in `SPEC.md` §4.1 with the run behind each one. **No device run has yet been made on this
package.** The protocols are written and ready in `TESTING.md`; until they have been run, treat the five
as carried over from the prototype, not as re-measured on this code. The automated tests that do run
cover the JS layer and the shape of the API — none of them covers a mechanism guarantee, and none can:
they have no device.

## What this library does not claim

- **Nothing about your content.** It guarantees a mechanism. What becomes of touch, of modals or of
  layout is React Native's and iOS's business.
- **Process survival in the background is a side effect**, documented and never sold. There is no
  headless mode and no invisible window, deliberately: keeping a process alive is not a use of Picture
  in Picture this library supports.
- **Video-call and WebRTC streams are not the target** — those SDKs already ship their own PiP.

## Hard limits

- **The content is never interactive** in the window. Taps do not reach it; tapping the window brings
  the user back to your app.
- **One PiP for the whole system.** Another app's PiP blocks yours, and the reverse.
- **A physical device is mandatory.** `isSupported` is false on the simulator, where PiP does not work
  at all.
- **The window never opens while your app is in the foreground.**

**Process suspension.** When the device is locked, iOS suspends the app's process some ten seconds
later, PiP window open or not. The window then stays on screen, **frozen on its last frame**; the
content stops updating until unlock, where it resumes exactly where it stopped. Measured on the
prototype, iPhone 17 Pro Max / iOS 26.5.2: two episodes of 175 s and 180 s, not one tick lost on
resume. No other observed condition freezes the window — not the screen off on its own, not the window
stashed against the edge, not another app full screen on top. **Observed, not guaranteed**: that is an
absence of observation, not proof of impossibility.

So the liveness guarantee is qualified: an active PiP keeps the process and the JS thread alive **as
long as the window is actually being rendered**. The content can freeze and resume; it is never
promised to be continuous.

**Content exclusions, indicative and not authoritative** — this library does not carry the burden of
proof on third-party components:

- React Native's `Modal` presents itself outside the view tree.
- The subtree is **scaled to the window, not re-laid out for it**: nothing is cropped and nothing is
  distorted, but a zoomed-up piece of text is a bitmap enlarged, not text redrawn bigger. A fixed-size
  host is the only shape tested.
- Safe-area insets are moot once the view has left your app's UIKit tree.
- **Metal / Skia: a hypothesis to test, not a fact.** A developer states that `CAMetalLayer` does not
  render in the background; the Apple source they cite does not say that. Untested here.

## Measurements

**No figure below was measured on this package.** They all come from the prototype, on **iPhone 17 Pro
Max / iOS 26.5.2, Release build, no background mode, no audio session**, and are recorded with their
runs in `SPEC.md` §4.9. They are dated observations, and this library promises **no refresh rate, no
battery budget and no maximum duration** — those depend above all on your content and your user's
device.

| measured on the prototype | figure |
|---|---|
| open window, in the background | **~2% CPU**, whatever the content's regime — less than the same app idle in the foreground (3.9%), the compositing going to the system compositor |
| frame rate granted to the window | **median 60.0 frames/s**, no throttling, for an arbitrary UIKit layer |
| endurance | **1 h 00 min 45 s**, 3,398 ticks with no skipped number, thermal state nominal throughout, indifferent to memory pressure |
| incoming FaceTime call | window stays active during the ring, moves aside when answered, comes back on its own when it ends |
| memory | **no limit to announce** — the slope observed was the measuring probe's, not a property of PiP |

**One thing to know before you animate.** A JS animation driven by `requestAnimationFrame` inside the
projected content burns battery: in the background, `rAF` is no longer paced by the vsync and loops as
fast as the JS thread allows, for a window that is rendered at 60 frames/s regardless. That cost is the
loop's, not Picture in Picture's. The library warns once in dev when it sees one; animating with
`react-native-reanimated`, which does not go through the JS thread, removes it.

## App Review

**No published rule forbids non-video Picture in Picture**, and this library declares no system
capability — no background mode, no audio session, no Now Playing. There is therefore no declaration to
justify, and the one rejection reason actually documented in this area — declaring `audio` without
producing sound, guideline 2.5.4 — does not apply.

The residual risk is **discretionary**: with no text to point to, a "4.0 Design" rejection remains at
the reviewer's discretion. Two apps doing exactly this are on sale. That is the honest position; it is
not a promise of approval.

## Maintainer surface

`unstable_trace` is exported and is **not part of the public contract**. It is the device trace harness
used to prove the mechanism guarantees where no automated test can go. The `unstable_` prefix is the
whole statement: no semantic-versioning guarantee, and it may change shape or disappear in any release,
patch included. Nothing it installs runs until `enable()` is called. Do not build on it.

## Where things are documented

One fact, one place. If you find the same statement twice, one of the two is going to be wrong. The two
long documents live in the repository, not in the published package.

| | |
|---|---|
| **README** | positioning, install, the enumerable contract, hard limits, measurements with their provenance |
| **TSDoc**, on the symbols | the behaviour and the limits of each prop, callback and function — the authority for anything specific |
| `SPEC.md` | the mechanism, the decisions and their reasoning, the evidence behind each claim |
| `TESTING.md` | how it is proven: the three seams, the device protocols, and what is not covered |

**Provenance, and its two general caveats**: the whole evidence base is a single device and a single OS,
with most campaigns run in a single session. The Wayfinder map that produced it — sixteen closed
tickets, four device campaigns, five withdrawn conclusions — is in `.scratch/pip-ios/map.md` in the
repository.

## License

MIT
