# `expo-picture-in-picture` — implementation specification

Project a live React Native subtree into the iOS Picture-in-Picture window.

**Status**: implementation spec, settled on 11 August 2026. It is the destination artefact of the Wayfinder map `.scratch/pip-ios/map.md` and assembles sixteen closed tickets. Every claim points back to the ticket that carries it; none is added here.

**What it is not**: the library. Writing the publishable package is a separate piece of work.

**Evidence base**: iPhone 17 Pro Max, iOS 26.5.2, Expo SDK 57 / RN 0.86, a single device. Throwaway prototype: [`experiments/video-pip-probe/`](experiments/video-pip-probe).

---

## 1. The problem and the target use case

### What the library does

It projects a React Native subtree — **live, not frozen** — into the iOS PiP window. The content keeps updating while the user is elsewhere, and the window floats **above the app in use**, including above the host app itself.

### The discriminator, to be written at the top of the public documentation

The competitor is not another PiP library, it is **Live Activities** (`ActivityKit`), and it wins everywhere the data is structured, fits in 4 KB and updates slowly — without requiring a live process (ticket `04`). A match score and delivery tracking are its canonical examples; the audio player is already covered by the system Now Playing.

What is left to PiP is exclusive, and it is the library's whole promise:

> **Keep a live piece of your UI in front of the user's eyes while they use another app**, with arbitrary pixels, with no 4 KB or 8 h ceiling, with no server push to build, and reusing the React components the app already has.

A Live Activity does not float above the app in use: full screen elsewhere, all that is left of it is the Dynamic Island pill.

### What the library does not claim

- **It promises nothing about the content.** It guarantees a mechanism (§4.1). What becomes of touch, of modals or of layout is React Native's and iOS's business.
- **Process survival in the background is a side effect**, documented as such and never sold. No headless mode, no invisible or 1×1 window — that is a contract exclusion, not a preference (ticket `06`).
- **Video-call / WebRTC streams are not the target**: WebRTC SDKs already ship their own PiP.

---

## 2. Native architecture

### 2.1 Chosen route: `AVPictureInPictureVideoCallViewController`

An `AVPictureInPictureController` fed by a `ContentSource(activeVideoCallSourceView:contentViewController:)`, whose `contentViewController` is an `AVPictureInPictureVideoCallViewController`.

**Proven on device, on our own code** (ticket `05`): an ordinary UIKit `UIView` displays there **and animates there in the background** — 1,368 consecutive ticks at 1 Hz, none missing. A React Native subtree does too — 954 consecutive JS ticks.

**Route B (`CVPixelBuffer` / `CMSampleBuffer` rasterisation) does not have to be written.** It only made sense if UIKit views did not display; they do. The "arbitrary UI" variant of route B also required a private API (ticket `01`).

`AVPictureInPictureVideoCallViewController` is a bare `UIViewController` with no API of its own: **`preferredContentSize` is the only lever on size** (ticket `07`).

### 2.2 The React Native integration mechanism — "arm H"

This is the heaviest decision on the whole map, and it turns on a single line.

> **We move the `ExpoView` component view itself into the PiP view controller. We never move its children.**

**Why.** `RCTViewComponentView.mm:184` carries the assertion:

```objc
RCTAssert(childComponentView.superview == self.currentContainerView, …)
```

It compares the child's superview **to its React parent**, not to an absolute location. Now `public typealias ExpoView = ExpoFabricView`, and `ExpoFabricViewObjC : RCTViewComponentView`: **the Expo view *is* the Fabric component view**, and RN children mount directly onto it. By taking the component view along, the children keep the superview React believes they have **wherever the host view lands** — the assertion is true by construction.

**The competing mechanism is disqualified twice over.** Pouring the children into the window — which is what `insertFallbackView:` does in [`PIPController.m`](https://github.com/react-native-webrtc/react-native-webrtc/blob/master/ios/RCTWebRTC/PIPController.m) from `react-native-webrtc`, 322k downloads/week:

| build | behaviour on the first unmount of a reparented child | ticket |
|---|---|---|
| **Debug** | **hangs the app**, 3 times out of 3. Main thread frozen, no RedBox, survives `SIGKILL`, only a force quit gets rid of it | `05` (arm R+) |
| **Release** | **empties silently**: reparenting happens once at startup, later mutations are sent to the original view left behind in the app, the first unmount is final. 30 mutations of which 8 unmounts, no crash, a window that never changes appearance again | `11` |

Mechanism H is therefore not a tidiness choice: **it is the only one that delivers live content**. The `react-native-webrtc` maintainer's "we don't support arbitrary compositions there" was not caution, it was this wall.

**A happy consequence: the React tree stays single.** A second React root would have cut the PiP content off from the host app's context and state. It does not have to be written.

### 2.3 Layout of the projected view

Yoga keeps setting the projected view's frame from the original tree. Two corrections, one on each side (`PipProbeModule.swift:325-341`):

- The projected view overrides `layoutSubviews` and realigns onto `projectionHost.bounds` while it is projected.
- The host view on the PiP side (`FillHost`) realigns its subviews onto its `bounds` on every pass — necessary because it receives the projected view **before** any layout pass at all, while its bounds are still zero.

**The children's geometry: scaled, not re-laid out.** Children hold the frames Yoga computed against the app's geometry, and no shadow tree can be re-laid out from the native side — a view merely resized to the window shows the top-left corner of its content at full size. That is [react-native-webrtc#1673](https://github.com/react-native-webrtc/react-native-webrtc/issues/1673), worked around everywhere and never addressed.

The host therefore **scales and centres** the subtree instead of resizing it (`PipProjection.swift:8-40`): the natural size is taken at insertion, and a uniform `CGAffineTransform` fits it inside the window keeping its ratio — bands on the sides when the shapes differ. The projected view goes home with its transform reset, otherwise `frame` would be read through the window's scale.

Two consequences to state, and neither is a measurement: it is a zoom, not a layout pass, so text enlarged is text rasterised at its original size and stretched; and a fixed-size host remains the only shape tested. **Written from the mechanism, never run on device.**

### 2.4 Trigger — arm auto-inline, and nothing else

> **Implementation constraint, reasoned decision: never call `startPictureInPicture()`.**
> To be written as such in the code, otherwise a future contributor will undo it believing they are simplifying (ticket `17`).

The library sets `canStartPictureInPictureAutomaticallyFromInline = true` and nothing else.

The reasoning (ticket `17`):

1. **The library's anchor is never the root view** — the `<PictureInPicture>` host is structurally the slot. The only cell in the table the library borrows is "anchor = slot", where auto-inline is proven.
2. **The explicit call is only proven on the root** (ticket `14`, runs A and G), a configuration the library will never have. An unexplained anomaly in ticket `16` — explicit call alone, anchor = slot, nothing opens — is the signal that transposing it is not free.
3. **It offers no extra capability**: no foreground opening, no one-shot command. A code path with no benefit and incomplete evidence gets deleted, not tested.

**A sentence not to write in the documentation**: "the two triggers are the same behaviour under two names". What gets written is: *the library arms auto-inline; the explicit call has only been proven equivalent on a root anchor, a configuration the library does not borrow.*

### 2.5 What arming actually is

**`start()` is neither a projection nor a command: it is a permanent subscription** (ticket `14`, run G; confirmed for auto-inline in ticket `16`, run C1).

- A single arming reopens the window on **every** backgrounding, indefinitely.
- It survives a close requested by the user.
- **Neither trigger opens the window while the app is in the foreground.** The window opens *during the transition* to the background — `didStart` precedes the JS `background` marker by 0.18 to 0.23 s, 8 times out of 8 (ticket `12`).
- **AVKit offers no way to express "project once".** A one-shot could only be an emulation by the library, destroying the controller on `didStop`. v1 does not offer it.

### 2.6 Disarming is not a pass-through

> **`stopPictureInPicture()` does not disarm** (ticket `16`, control C2). It closes the current window — by way of the `restore` delegate — and the window **reopens on the next backgrounding**.

`stop()` must therefore:

1. set `canStartPictureInPictureAutomaticallyFromInline = false` again;
2. destroy the controller (the only real disarming established);
3. return the projected view to its React parent.

And since `stopPictureInPicture()` triggers the library's own `restore`, **the view restoration path has to be idempotent**, whether it comes from a user tap or from a programmatic `stop()`.

### 2.7 Restoring the view on `didStop` — mandatory

> `pictureInPictureControllerDidStopPictureInPicture` **must return the view to its React parent**, at its original index.

Closing can be triggered by the user at any moment, without the library having any say (§3.5). The prototype only restored inside its own `stop()`: the projected React view was left **orphaned in a closed controller for 2 min 24 s**, the React tree holed the whole time (ticket `14`). This is ticket `11`'s silent failure mode, this time in the foreground.

### 2.8 Unmount guard — guarantee 4

When React unmounts the host while the window is projected, **the library puts the view back before letting the unmount proceed**.

The proven implementation (ticket `12`): the cleanup of a `useLayoutEffect` posts the restoration to the native side.

```tsx
useLayoutEffect(() => () => { void NativeModule.prepareUnmount() }, [])
```

**Why `async` is enough**: the cleanup runs inside `commitMutationEffects`, **before** Fabric queues its unmount transaction on the main queue. A block posted from that cleanup therefore still gets there ahead of the native unmount. Margin measured: 5 to 7 ms. Order observed on every cycle:

```
prepare/async/entry
willMove/from=FillHost/to=RCTViewComponentView    ← view put back
willMove/from=RCTViewComponentView/to=nil         ← Fabric unmount
```

**Evidence**: 7 unmounts under an active window with the guard → **7 survivals**; 2 without the guard → **2 crashes**. In a **Debug** build, so with the assertion live. Without the guard:

```
NSInternalInconsistencyException
'Attempt to unmount a view which is mounted inside a different view.
 (parent: <RCTViewComponentView: tag = 316>, child: <PipProbeView: tag = 274>,
  index: 36, existing parent: 0)'   — RCTViewComponentView.mm:184
```

A `sync` variant gives the same order by construction and passed 5/5 in the foreground.

### 2.9 Window ratio

`preferredContentSize` set to the measured slot's ratio. **iOS respects the ratio to within ~0.5% and does not clamp** (ticket `12`):

| slot requested | window granted | ratio requested | ratio rendered |
|---|---|---|---|
| 200 × 100 | 209 × 104 | 2.000 | 2.010 |
| 440 × 478 | 192 × 209 | 0.920 | 0.919 |
| **390 × 72** | **418 × 77** | 5.417 | 5.429 |
| **120 × 300** | **145 × 363** | 0.400 | 0.399 |

A 390×72 bar gives a genuinely flat window. iOS picks the scale freely (145 to 418 px wide).

> **Implementation constraint: never arm the controller in the mount tick.** The slot measures **0×0 three times out of three** on the first layout, and an earlier run even gave `rn/absent` — the view did not exist yet. Derive **after the first layout**, falling back to a default ratio if the slot is still zero.

### 2.10 Audio session — touch nothing

> **The library sets no session, delegates none, reads none.**

**AVKit does not appropriate the session on `AVPictureInPictureVideoCallViewController`** (ticket `05`) — unlike `AVPlayerViewController`, where it cuts the user's music and takes over Now Playing without a single sound being emitted (ticket `09`). **AVKit's behaviour depends on the type of PiP controller**, and the chosen route is on the right side of that divide.

It is also what `PIPController.m` already does, never calling `AVAudioSession` — which was not an oversight but the right architecture (ticket `10`).

---

## 3. Public API

Package: **`expo-picture-in-picture`** (verified available on npm; `expo-pip` is taken). Accepted caveat: the `expo-` prefix reads as "official Expo" without being it.

Surface typechecked under `tsc --strict`: [`.scratch/pip-ios/assets/07-api-publique.tsx`](.scratch/pip-ios/assets/07-api-publique.tsx).

### 3.1 Shape: a single host, mounted above the navigation

```tsx
<PictureInPicture autoEnter placeholder={…} style={{ height: 72 }}>
  {pinned === 'player' ? <MiniPlayer /> : <RouteMap />}
</PictureInPicture>
```

**One host per app, whose content the app changes.** Mounting two is a developer error, and a noisy one.

**The wrapping component was not a matter of taste.** Mechanism H moves the component view itself, and it is its `layoutSubviews` that holds the framing inside the window: projecting the ref of any old RN `<View>` would require a view class that is not ours (ticket `07`).

**What the single host pays back**: it **dissolves** the conflict rule between candidates instead of settling it — with one host there are not two candidates — and it turns into an API constraint what was only a documentation tip: the host lives above the navigation, so navigating does not unmount it, so **navigating does not close the window**.

The cost moves without disappearing: **the projectable content has to be hoisted above the navigation, along with its state.**

### 3.2 The surface

```ts
type PipState = {
  isSupported: boolean;   // isPictureInPictureSupported() — false on the simulator
  isPossible: boolean;    // isPictureInPicturePossible — see §3.4
  isActive: boolean;
  unavailabilityReason?: 'unsupported-device' | 'not-currently-possible';
};

type PictureInPictureProps = {
  children: React.ReactNode;
  autoEnter?: boolean;          // armed from mount. Default: false
  placeholder?: React.ReactNode;
  aspectRatio?: number;         // default: derived from the measured slot (§2.9)
  style?: StyleProp<ViewStyle>;
  onStart?: () => void;
  onStop?: () => void;
  onStartFailed?: (error: Error) => void;
  onRestoreRequested?: () => void | Promise<void>;
};

function PictureInPicture(props: PictureInPictureProps): JSX.Element;
namespace PictureInPicture {
  function start(): Promise<void>;   // arms
  function stop(): Promise<void>;    // disarms
}
function usePictureInPicture(): PipState;
```

### 3.3 `autoEnter`, `start()` and `stop()` designate the same arming

This is the point the spec has to disambiguate, because tickets `14` and `17` removed the distinction contract `06` believed it was making.

| surface | effect |
|---|---|
| `autoEnter` | armed from the host's mount |
| `start()` | arms later, imperatively |
| `stop()` | disarms (§2.6) |

**There is only one native mechanism underneath**: `canStartPictureInPictureAutomaticallyFromInline`. Contract `06`'s "auto per element + manual" opt-in **does not cover two distinct native behaviours** — it is a distinction the library would be inventing (ticket `14`).

**To be documented without ambiguity**: neither one opens the window while the app is in the foreground. `start()` **arms**, it does not project. The window opens on the next backgrounding.

### 3.4 What the host must respect — the anchor constraint

> **The host must stay mounted, occupy a non-zero rectangle within its window's bounds, and not be `isHidden`.**

**The constraint is geometric, not visual** (ticket `16`, six states exercised):

| host state | window |
|---|---|
| on screen | **opens** |
| `alpha: 0` / `opacity: 0` | **opens** |
| covered by a full-frame opaque screen | **opens** |
| outside the viewport (`left: -1000`) | nothing |
| zero size | nothing |
| `isHidden` | nothing |

**`opacity: 0` and "covered by a navigation screen" are explicitly allowed.** That is what saves the shape of the API: a host hoisted above the navigation may be invisible, it only has to stay placed somewhere in the viewport with a non-zero area.

**The condition is re-read on every opening, never at arming time**:

- a refused arming **recovers** as soon as the anchor comes back (`didStart` 3 s after the return);
- an accepted arming **guarantees nothing**;
- the controller is **never invalidated** — `poss` goes back from 0 to 1 on its own. No controller to rebuild.

**And an already open window survives its anchor disappearing** — 51 s measured, live content, no `didStop`. Navigating elsewhere while projecting does not close the window.

**Caveat to state in `isPossible`'s documentation**: the observable only tracks the anchor **while inactive**. With the window open it stays at 1 even though the anchor has gone. Any reading of `isPossible` as "the anchor is projectable" is only valid with the window closed.

**Failure mode**: when the anchor disqualifies, iOS opens nothing **and signals nothing** — no `didStart`, no `failedToStart`. `onStartFailed` does not fire on that path. `isPossible` is what carries the information.

### 3.5 `onRestoreRequested` — not what the name suggests

> **There is no "back to the app" button in the window** (ticket `12`, confirmed visually twice). **The whole window is that button**: tapping it calls the `restore` delegate and then closes the window (ticket `14`, run D).

What the documentation has to say: *the user tapped the window to come back to the app; put your UI away.* The app uses it to navigate.

**The library always answers `restored = true` to iOS** after the callback (async allowed): answering the system is never the app's job. The boolean has **no observable effect on this route** — `completionHandler(false)` and `completionHandler(true)` are 7 ms apart on the `didStop` that follows. We pass it along for form's sake.

**A correction not to lose**: ticket `12` attributed this delegate to returning to the foreground. That is false — it was the operator's gesture (the tap) that triggered it. **Foreground and PiP window are not mutually exclusive** (§4.1, guarantee 5).

### 3.6 `placeholder`

An optional prop rendered over the vacated slot while `isActive`; default = the bare hole.

**Entirely JS, no native surface added**: an outer `<View>` keeps the layout slot, the native view leaves, the placeholder is overlaid absolutely. No risk taken on the proven mechanism.

### 3.7 Off the surface, deliberately

- **No `willStart` / `willStop`** — AVKit exposes them, nothing called for them in v1.
- **No `isSuspended`** — `isPictureInPictureSuspended` has **never been observed true**: 976 samples in ticket `12`, of which 418 with the window active (locked screen, window stashed at the edge, full screen, FaceTime), plus ticket `13`'s entire campaign. The trace even stops dead, process gone, window still active, without it ever going to 1. **A state we do not know how to trigger is a contract we cannot honour.**
- **No `onSuspend` / `onResume` and no freeze field** — see §4.4.
- **No headless mode, invisible or 1×1 window** — contract exclusion.
- **No conflict rule between candidates** — a single host makes the conflict structurally impossible.
- **No "project immediately" mode** — AVKit does not allow it (§2.5).
- **No promise about the content** — touch, modals, layout.

---

## 4. Library ↔ host app contract

> **The library guarantees a mechanism, requires nothing, and promises nothing about the content.**

### 4.1 The mechanism guarantees — the contract, enumerable and proven

| | Guarantee | Evidence |
|---|---|---|
| 1 | The subtree is reparented into the window and keeps rendering there | ✅ 954 consecutive JS ticks, device (`05`) |
| 2 | Structural re-rendering of the projected subtree is legal | ✅ 11 child unmounts with no incident (`05`) |
| 3 | The view comes back to its place when PiP ends | ✅ reinserted at the original index (`05`) |
| 4 | Unmounting the host itself does not break the app | ✅ 7 unmounts with the guard → 7 survivals; 2 without → 2 crashes, **in Debug** (`12`) |
| 5 | An open window survives its anchor disappearing | ✅ 51 s, `act=1`, no `didStop` (`16`) |

**Two failure modes to state**, because they look nothing alike: **Debug crashes loudly, Release empties silently.** Guarantee 4 is not a matter of tidiness — without it, the bug is invisible in production.

### 4.2 What the library requires of the host app — nothing

Verified on the prototype's native project rather than deduced: `UIBackgroundModes` is **absent** from the `Info.plist` (the key does not exist), and the entitlements file is an empty dictionary. Ticket `05`'s arm N held 954 ticks under those conditions.

- No `Info.plist` key, no entitlement, no background mode, no audio session, no sound.
- **A config plugin ships all the same, empty of native content** — an anchor point for future needs, and the Expo module convention. It costs nothing: a native module already rules out Expo Go, so the dev client was mandatory either way.

This is the most important reversal on the map. All the planning took for granted, from ticket `02` onwards, that the library would require a declared background mode **and the justification to defend before App Review** — presented as "the only non-automatable point". **An active PiP keeps the process and the JS thread alive all on its own.**

### 4.3 Failure regimes — two families, separate in kind

**Developer errors → loud, immediate failure**, in dev as in production, with a message that names the cause *and* the fix.

- Expo Go (a native module is not allowed there)
- New Architecture disabled
- No host at the time of a `start()`
- A second host mounted
- Projected view with no superview
- Config plugin absent

A disabled New Arch does not fix itself: presenting it as ordinary unavailability would send the developer hunting for an environment bug where they forgot a line.

**Environment conditions → never an exception.** The library exposes a readable state, the app decides what to show.

- Simulator — PiP does not work there at all
- Another PiP already active on the system (one PiP for the whole OS)
- Anchor outside the viewport, of zero size, or hidden (§3.4)
- `isPictureInPicturePossible` false for any other reason

**A real condition that is not readable, to be documented as such**: the iOS "start PiP automatically" setting has **no public read** — grepped across every AVKit header in SDK 26.5, only `canStartPictureInPictureAutomaticallyFromInline` exists and it is a *write*. It shows up only as an automatic start that does not happen, indistinguishable from anything else.

`isPossible` is observable via **KVO**, therefore event-driven: the "projectable" condition is exposed as a live observable, **with no polling to pay for**.

### 4.4 Process suspension — the limit to state in prose

To be reused as is in the public documentation:

> **Process suspension.** When the device is locked, iOS suspends the app's process some ten seconds later, PiP window open or not. The window then stays on screen, **frozen on its last frame**; the content stops updating until unlock, where it resumes exactly where it stopped. Measured on iPhone 17 Pro Max / iOS 26.5.2: two episodes of 175 s and 180 s, not one tick lost on resume.
>
> No other observed condition freezes the window — not the screen off on its own, not the window stashed against the edge, not another app full screen on top. **Observed, not guaranteed**: three provocations of 3 min and 45 min unlocked, which is an absence of observation, not proof of impossibility.
>
> An app that needs to detect the condition subscribes itself to `protectedDataWillBecomeUnavailableNotification` / `protectedDataDidBecomeAvailableNotification`. **Not verified on device**, and silent on a device with no passcode.

**Vocabulary, to be held throughout the documentation** (ticket `15`):

- **"the process is suspended"** — the cause, on the system side.
- **"the window freezes"** — the effect, on the user's side.
- **Never say "suspended"** as the name of this phenomenon: `isPictureInPictureSuspended` is an AVKit term that does not mean this, and it stayed at 0 across two entire campaigns.

**Why the library exposes nothing**: the freeze only happens with the device locked, when nobody is watching, and the resume is exact. An app that wants to resynchronise a clock on wake already does it with `AppState`. The mechanism is public and fits in three lines of `addObserver` that the app writes without us. The same trade-off as refusing headless mode.

### 4.5 Hard, known limits

- **The content is never interactive** in the window (quoted from Apple, ticket `01`).
- **One PiP for the whole system.**
- **A physical device is mandatory** — `isPictureInPictureSupported()` is false on the simulator.
- **The window does not open in the foreground** (§2.5).

### 4.6 Content exclusions — indicative, not authoritative

The library does not carry the burden of proof on third-party components. Documented as indications:

- **React Native's `Modal`** presents itself outside the view tree.
- **Geometry**: the subtree is scaled to the window, not re-laid out for it (§2.3).
- **Insets** are moot once the view has left the app's UIKit tree.
- **Metal / Skia**: a developer states that `CAMetalLayer` does not render in the background, unlike `AVSampleBufferDisplayLayer`. A credible empirical observation, but **the Apple source they cite does not say that**. A hypothesis to test, not a fact.

### 4.7 `requestAnimationFrame` — the pathology to document and probably neutralise

> **`rAF` is not paced by the vsync when the app is in the background: it loops as fast as the JS thread allows — ~119,000 turns/s measured.**

That is what produced arm M60's 87.4% CPU (ticket `11`), which **is not the price of 60 fps**: the same native rendering at 60 fps with no rAF loop costs 2.5%. The difference is entirely a pathology of the JS animation loop.

**This figure must not enter the documentation as the cost of PiP.** But the library does have to warn: a JS animation driven by `rAF` inside the projected content burns battery in the background.

**Decision made (ticket `11` of the library work): the library warns, it does not neutralise.** In `__DEV__` only, and only while the window is open *and* the app is in the background, it counts `rAF` schedulings and warns once past any plausible screen rate, naming Reanimated as the way out.

The reasoning, and not just the verdict:

- **The library opens the trapdoor** — without a PiP window the JS thread would be frozen and the pathology unreachable. So it owes a signal to the developer who falls in.
- **Re-pacing was defensible**: `rAF` promises "one callback per displayed frame", and the background breaks that promise. But it would have meant patching a global belonging to the host app, for all of its code and not only for the projected content — an intervention the library does not own.
- **Accepted weakness**: the warning is read in the LogBox on return to the foreground, not at the moment the loop is burning. That is the price of not intervening.

### 4.8 Target versions

| | |
|---|---|
| **Supported floor** | **Expo SDK 57 / RN 0.86 / iOS 16.4** |
| **Proven range** | iOS 26.5.2, iPhone 17 Pro Max, **a single device** |

Two distinct floors, to be stated distinctly.

- **iOS 16.4** is imposed by Expo SDK 57, not by us: `AVPictureInPictureVideoCallViewController` is iOS 15+. **The library adds no iOS constraint of its own.**
- **The New Architecture does not appear as a prerequisite**: React Native imposes it itself (`fabric_enabled = true` hard-coded, "is not supported anymore since React Native 0.82" in `react_native_pods.rb:481`).
- **No Paper path to write.** Going down to SDK 52+ was the serious alternative — a distinctly larger audience — but `RCTViewComponentView` moved between 0.76 and 0.86 and any verification requires a physical device per combination.

### 4.9 Performance measurements — dated observations, never commitments

**Status, settled at contract `06`**: these figures enter the documentation with hardware, OS and date, and **not as a contract**. The library promises no refresh rate, no battery budget and no maximum duration — they depend above all on the user's content and their device.

iPhone 17 Pro Max / iOS 26.5.2, **Release** build, no background mode, no audio session (ticket `11`):

| arm | regime | background | CPU | ticks lost |
|---|---|---|---|---|
| reference | foreground, window closed | — | 3.9% | — |
| M1 | content at 1 Hz | 278 s | 4.1% | 0 / 280 |
| M60N | native 60 fps, JS idle | 152 s | **2.5%** | 0 / 155 |
| FT | 1 Hz + FaceTime call + heavy apps | 301 s | 2.0% | 0 / 306 |
| **hour** | 1 Hz, ordinary phone use | **3,645 s** | 1.8% | **0 / 3,398** |

- **An open window in the background costs ~2% CPU**, whatever the content's regime — **less than the same app idle in the foreground** (3.9%), the compositing going to the system compositor.
- **iOS grants the window the full 60 Hz, with no throttling**, for an arbitrary UIKit layer. Median 60.0 frames/s across several thousand samples on each arm.
- **Endurance: 1 h 00 min 45 s**, 3,398 ticks without a single skipped number, thermal state `nominal` from start to finish, **indifferent to memory pressure** (Photos, Safari, Maps in 3D and the camera all open during the run).
- **No FaceTime regression.** Incoming call while the window was running: it stays active during the ring, moves aside when the call is answered, comes back on its own when it ends. [Thread 792440](https://developer.apple.com/forums/thread/792440) does not reproduce.
- **No memory limit to announce.** The 32 MB/h measured in ticket `11` was the probe's: the control with the window closed in the foreground gives 0.92 MB/min against 0.85 with the window open (ticket `13`). **The slope is not a property of PiP.**

**The only spectacular figure is an artefact** and must not be published: see §4.7.

**Liveness guarantee, qualified**: "an active PiP keeps the process and the JS thread alive" becomes **"as long as the window is actually being rendered"**. The spec states that the content can freeze and resume, never that it is continuous (§4.4).

---

## 5. App Review

### 5.1 The risk is acceptable

**PiP is named nowhere in the App Store Review Guidelines.** There is no rule forbidding non-video PiP (ticket `04`).

The alert that threatened the destination — a third-party source listing "floating widgets, tickers, note overlays, game HUDs" among rejection reasons — **does not hold as a rule**: it is a video-call agency describing what it observes "on video apps", without citing Apple, and one of whose two guideline references ("4.0") matches no published text.

**Falsified by two apps on sale**, both updated two days apart in October 2025:

- [Pop Out Timer Stopwatch Clock](https://apps.apple.com/us/app/pop-out-timer-stopwatch-clock/id1352722326) — literally a floating widget, on sale since 2018, on subscription.
- [Picture in Picture Notes](https://apps.apple.com/us/app/picture-in-picture-notes-pip/id1618652473) — literally a "note overlay".

So two of the four categories declared rejected are on sale.

### 5.2 The one documented rejection reason does not apply to this route

The reason reproduced identically across several rejection cases is **declaring `audio` without producing sound** (guideline **2.5.4**, with **2.5.1** in the background):

> "declares support for audio in the UIBackgroundModes key […] but still did not include features that require persistent audio"

**That risk — the heaviest on the whole map — collapses entirely here**: the library declares no background mode, activates no session, does not take Now Playing, does not cut the user's music. **Nothing is declared, so there is nothing to defend** (tickets `05` and `10`).

Noted for the record: `UIPiPView`, the ecosystem's reference implementation, activates a `.playback` session without ever playing a sound — which is exactly the rejection reason. The chosen route does not need it.

### 5.3 What the library documents

An **honest risk note**, not an App Store template — there is no longer any declaration to justify under 2.5.1:

> No published rule forbids non-video PiP, and the library declares no system capability. The residual risk is **discretionary**: with no text to point to, a "4.0 Design" rejection remains at the reviewer's discretion. Two apps doing exactly this are on sale.

**What the documentation must not make easier**: PiP as a mere means of surviving in the background — the misuse targeted by 2.5.1. That is already closed off by the API (no headless mode, no invisible window) as much as by the documentation.

---

## 6. Out of scope for v1

- **Android.** Explicitly deferred, will come back as a separate piece of work.
- **iPad multi-window and visionOS.**
- **The "project immediately" / one-shot mode** — AVKit does not express it (§2.5).
- **`willStart` / `willStop`**, `onSuspend` / `onResume`, any headless mode (§3.7).
- **Video-call / WebRTC streams as a priority use case** — already covered by the WebRTC SDKs.
- **Rasterisation (route B)** — moot, UIKit views do display.
- **Any version matrix beyond SDK 57 / iOS 16.4** (§4.8).

---

## 7. Implementation notes

### 7.1 Expo integration traps, paid for on the prototype

- **`expo run:ios` does not re-run `pod install` when a local module is added.** No dependency in `package.json` moves, so autolinking never sees `modules/<name>`: the build succeeds and the app throws `Cannot find native module` at runtime. Run `pod install` by hand after `create-expo-module --local`. An expensive trap precisely because it produces **no compilation error**.
- **`AVPictureInPictureControllerContentSource` imports in Swift as `AVPictureInPictureController.ContentSource`.** The literal transposition from `PIPController.m`'s Obj-C does not compile.
- **Xcode 16 puts application code in `<app>.debug.dylib`**, not in the main executable (89 KB). Looking for a symbol with `nm` on the main binary gives a false negative.

### 7.2 Test strategy

**What is covered is the register of mechanism guarantees** (§4.1) — the library no longer answers for the content.

- **A physical device is mandatory.** PiP does not work at all on the simulator. What remains coverable in CI is to be specified.
- **The mechanism suite runs in Debug**, because **the Fabric assertion is the oracle**: in Debug a violation crashes with a message naming both views, in Release it empties silently.
- **A file trace on the device**, pulled with `devicectl copy from` — it survives losing the network and a hung app. JS and native markers in the same file, analysed offline.

### 7.3 Harness rules, paid for dearly, not to be paid for again

Four methodological rules this map established at the cost of withdrawn conclusions:

1. **An instrument must not contaminate its own measurement.** A sampler placed on the main run loop was starved by the very saturation it was meant to measure and fell silent while leaving a normal-looking trace — a perfect false negative. An HTTP beacon was wrongly suspected of the memory slope it was measuring.
2. **The operator's gesture must not be able to change the variable being measured.** The anchor lived in a `ScrollView` and reaching the buttons took it out of the viewport, that is, out of the variable: two runs measured "off screen" while believing they measured "on screen".
3. **No step-based sequence can be driven by a JS `setTimeout`** — it freezes along with the process, in exactly the case these runs instrument. Drive by taps.
4. **Bound every measurement to its channel's domain of validity.** Leaving Wi-Fi stops an HTTP trace dead and **imitates a hang perfectly** — both streams cease on the same second. A video measurement was likewise censored by the end of the media, not by a suspension.

Known debt in the prototype's harness: **it leaks ~0.9 MB/min at idle, in the foreground, window closed**, cause unidentified. No effect on the spec, but any future memory measurement requires fixing it first.

---

## 8. Provenance

Wayfinder map: [`.scratch/pip-ios/map.md`](.scratch/pip-ios/map.md). Sixteen closed tickets, four device campaigns, one throwaway prototype ([`experiments/video-pip-probe/`](experiments/video-pip-probe)).

Five conclusions were **withdrawn** along the way, and the spec carries only what survived:

| Withdrawn conclusion | By |
|---|---|
| "5 s then JS thread suspension, no escape hatch in RN" (`02`) | `05` — an active PiP keeps the process and the JS thread alive |
| "Live content requires a genuinely active audio session" (`04`) | `05` — AVKit does not appropriate the session on this route |
| "Arm A falsifies amendment `04`" (`09`) | Two device observations — AVKit had activated the session |
| "Foreground and PiP are mutually exclusive" (`12`) | `14` — it was the tap on the window |
| "32 MB/h of memory drift" (`11`) | `13` — it was the probe's slope |

Two general caveats over the whole evidence base: **a single device, a single OS**, and most campaigns in a single session. The figures are dated observations (§4.9).
