# Testing `expo-picture-in-picture`

What is covered is the **register of mechanism guarantees** in [`SPEC.md`](SPEC.md) §4.1.
The library does not answer for the projected content: a test that checked *how* the view is reparented
rather than *that it still renders* would have to be rewritten at the first refactor.

Three seams, from the most probative to the least.

## Seam A — the example app, on a physical device

The only seam capable of proving anything about the mechanism. The example app exercises the guarantees
**through the public API alone**, never through an internal path.

```sh
npm install
cd example
npm run ios          # expo run:ios --device
```

- **A physical device is mandatory.** `isPictureInPictureSupported()` is false on the simulator and PiP
  does not work there at all. A run launched on the simulator measures nothing.
- **Three runs cover the five guarantees**: 1 and 2, then 3 and 5, then 4. A fourth covers disarming,
  which is not a mechanism guarantee but is proven through the same channel. Their protocols are below,
  one per section.
- **The suite runs in Debug**, because **the Fabric assertion is the oracle**: it is only live there. The
  two failure modes are set side by side below, in the guarantee 4 run.
- **Measurement channel: the file trace on the device**, not the Metro logs and not a network stream.

## Seam B — `tsc --strict` on the public surface

```sh
npm run typecheck
```

Runs in CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)).

[`packages/expo-picture-in-picture/type-tests/surface.tsx`](packages/expo-picture-in-picture/type-tests/surface.tsx)
mounts the host with all of its props, reads the state and references arming and disarming. Every value
there is annotated with its expected type, so a widening of the surface breaks the build just as much as
a narrowing. That file never runs.

## Seam C — Jest, native module mocked

```sh
npm test
```

Runs in CI, along with seam B. Seam A does not run there and cannot: it requires a device.

Covers what is genuinely JS and nothing else: the derivation of `unavailabilityReason`, the store that
serves the state to the whole tree — a native publication wakes its readers, two consecutive reads return
the same object —, the name under which the native module is requested, the placeholder that overlays the
vacated slot and goes away on close, crossing the boundary — imperative arming goes down to the native
side, `aspectRatio` arrives there under the name the Swift reads —, and the fact that the config plugin
returns the host app's config unchanged.

**The developer errors JS carries are checked there on what they name** — native module not found, second
host mounted — because a message that does not give the fix is the defect itself. The refusal of a second
host is covered here and nowhere else.

> **This seam covers none of the five mechanism guarantees.** Of the unmount guard it locks down only the
> *choice* of hook — `useLayoutEffect`, with no dependencies — and not its correctness: that is an
> ordering problem against `commitMutationEffects`, with a measured margin of 5 to 7 ms, which no mock
> reproduces.
> **A green here during a red on seam A means seam A is right.**

## The device trace harness

The measurement channel for seam A. **A file written inside the app container, never a network stream**:
it survives losing the Wi-Fi and survives a hung app. JS and native markers in the same file, on the same
clock, analysed offline.

### One run

1. Launch the app on device, in **Debug**.
2. `1 · prepare the trace` — opens the file, empties it, starts the three instruments. The path is shown
   under the commands.
3. `2 · start the run`.
4. Exercise whatever the run is meant to measure — background the app, lock, come back. **The commands
   must never move the anchor**: it is placed outside any scrolling view, so that this gesture stays
   impossible.
5. `3 · end the run`.
6. Pull and analyse:

   ```sh
   tools/pull-trace.sh                 # PIP_DEVICE=<id> if several devices are connected
   node tools/analyse-trace.js traces/trace-<suffix>.log
   ```

The analysis returns a **verdict** before it returns any numbers: what was lost, what went quiet, and
which of the three instruments went quiet.

### The guarantee 1 and 2 run

The example app mounts the host with `autoEnter`, and its content **mounts and unmounts children every
second while marking itself on every render**. Guarantee 2 plays out with the window open and the app in
the background, where no tap from the operator can reach: it can therefore only be exercised by the
content itself.

Run: prepare, start, **background the app** — the window opens during the transition — let it run for
several minutes while using the phone, come back, end. What the analysis has to say:

- `projected subtree: N renders, … no render skipped` — guarantee 1. A skipped render while the three
  instruments held is a subtree that stopped rendering without the machine stopping.
- `children mounted and unmounted during the run: 0, 1, 2, 3` — guarantee 2. A single value says the
  structure did not move and that **the guarantee was not exercised**, whatever the rest says.

The oracle remains the Fabric assertion: in Debug, a false mechanism does not return an incomplete trace,
it hangs the app on the first child unmount.

### The guarantee 3 and 5 run

A single run covers both, because **projecting removes the anchor from the app's tree**: the projected
host *is* the auto-inline source view. All the time spent with the window open is therefore, as it stands,
time with no anchor.

Run: prepare, start, **background the app** — the window opens — come back into the app **through the app
switcher and not by tapping the window**, tap `4 · navigate elsewhere`, then **tap the window** to come
back, and end.

- `window held N s with no anchor …, closed on a restore request` — guarantee 5. Returning to the
  foreground and changing screen closed nothing; only the tap did. **Foreground and PiP window are not
  mutually exclusive**, and it is the gesture, not the return, that closes.
- `the view came back to its place, index N` — guarantee 3. Its negation is the prototype's failure mode:
  window closed, view left in a dead controller for **2 min 24 s**, React tree holed all that time without
  anything crying out.
- On screen, the app must be **intact** on return: the slot filled, no hole. With the window still open it
  carries the placeholder — "Playing in the floating window…" — and **it gets its content back on close,
  with nothing having moved around it**. That is where the placeholder is judged: the app is in the
  foreground while the window is too, and the two are seen together.

> **The placeholder mounts and unmounts while the projected view is absent from its parent**, and that is a
> sibling the proven mechanism did not have: until now the host was alone at its parent. Fabric mounts and
> unmounts by index, and the index it believes it holds is the React tree's, where the projected view is
> still present. **The oracle is the same as guarantee 4's**: the `RCTViewComponentView` assertion, live in
> Debug only. A run that opens and closes the window two or three times without crashing is what covers
> this case — it is covered nowhere else, and seam C sees none of it.

> **Never conclude anything about closing from `xcrun devicectl`.** Driving the foreground from the Mac
> does not reproduce the tap on the window — that path is what led to attributing the restore delegate to
> returning to the foreground, a false conclusion withdrawn since.

### The guarantee 4 run — the unmount guard

A developer unmounts their host — logout, route change, hot remount — **while the window is projected**.
The gesture is out of the operator's reach: at the moment they would have to tap, the app is in the
background. So it is armed before leaving, and the window opening triggers it.

Run: prepare, start, tap `5 · unmount the host on open`, **background the app** — the window opens, the
host unmounts three seconds later and comes back three seconds after that. Come back, leave again, as many
times as you want unmounts. End.

- `N host unmount(s) with the window open → N survival(s)` — guarantee 4. **The two numbers must be
  equal.** Zero unmounts recorded says the guarantee was not exercised, whatever the rest says: that is
  the line to read before all the others.
- `window held N s with no anchor, closed by the host unmounting` — the window closes without anyone asking
  to come back, and that is normal here. The analysis distinguishes it from a spontaneous close, just as it
  does not mistake the anchor disappearing for a move: this run makes the anchor disappear on every cycle,
  that is its whole purpose.
- On screen, the app must be **intact**: no crash, no hang, and the slot filled when the host comes back.

**The counter-test, and why it is not optional.** A green run only proves the guard if its absence is red.
Removing it is one line, in
[`PictureInPicture.tsx`](packages/expo-picture-in-picture/src/PictureInPicture.tsx):

```diff
-  useUnmountGuard();
```

Rebuild, redo the run: the app crashes on the first unmount under an open window, on the
`RCTViewComponentView.mm:184` assertion, which names both views.

```
NSInternalInconsistencyException
'Attempt to unmount a view which is mounted inside a different view.
 (parent: <RCTViewComponentView: tag = 316>, child: <ExpoPictureInPictureView: tag = 274>,
  index: 36, existing parent: 0)'
```

Prototype reference: **7 unmounts with the guard → 7 survivals; 2 without the guard → 2 crashes.**

> **The oracle for that arm is the crash, not the trace file.** The assertion precedes
> `removeFromSuperview` (`RCTViewComponentView.mm:184`, then `:202`): it takes the process **before a
> single unmount line is written**. All that is left of the counter-test is a trace cut dead, view still
> projected — which the analysis names, without claiming to tell it apart from a file pulled live with the
> window open. The crash is what settles it.

**The two failure modes, side by side**, because they look nothing alike — and that is what makes
guarantee 4 impossible to treat as a matter of tidiness:

| build | what a violation does | what is left of it in the trace |
|---|---|---|
| **Debug** | the assertion is live and crashes the app while naming both views | nothing but a trace cut dead, view still projected |
| **Release** | the assertion is compiled out of the binary, the violation goes through | the unmount gets written and carries its fault: the view was still projected |

A Release build that "passes" therefore proves nothing: that is where the window empties silently, later,
at the user's. **Without this guard, the bug is invisible in production.**

### The pinning run — disarm, then rearm imperatively

The user unpins the content, and they have to be rid of it. **Arming is a permanent subscription**: one
arming reopens the window on every backgrounding, indefinitely, and it **survives a close requested by the
user**.

Button `6` goes through `PictureInPicture.stop()` and `PictureInPicture.start()`, while the host itself is
mounted with `autoEnter`. The run therefore proves, through the same channel, that **the two surfaces
designate the same arming**: what the prop armed, the call disarms.

Run: prepare, start, **background the app** — the window opens — come back, tap `6 · unpin`, **background
the app again**, wait a few seconds, come back, tap `6 · pin`, **leave again**, come back, end.

- `N disarming(s), then M backgrounding(s) with no opening at all` — that is the verdict, and it is the
  only one.
- **`6 · pin` must open nothing on screen**, and that is the second point this run establishes: `start()`
  arms, it does not project. An imperative arming that does nothing in the foreground has succeeded — it is
  the *next* backgrounding that reopens the window, and the analysis sees it as an arming followed by a
  `didStart`, both after the bounded disarming.

> **Checking that the window closed proves nothing**, and that is the trap this run exists to avoid:
> `stopPictureInPicture()` closes the current window without disarming anything, and it comes back on the
> next backgrounding. **The measurement is the next backgrounding**, never the close. An analysis that says
> `the others measured nothing` points at exactly this run: the app did not leave the foreground after the
> disarming, and nothing was measured.

The counter-test reads in the same verdict: making `disarm` a no-op in
[`PipProjection.swift`](packages/expo-picture-in-picture/ios/PipProjection.swift) — leaving nothing but the
trace line in it — restores the behaviour from before that ticket, and the run then returns
`N opening(s) after a disarming`. **Setting the auto-inline flag back on its own is not an established
disarming**: destroying the controller is, and it alone.

Rearming (`6 · pin`) reopens the window on the next backgrounding, and that is normal: the analysis bounds
each disarming by the rearming that follows it, so as not to mistake a second cycle for an undone
disarming.

### The ratio run — the eye, not the analysis

**This run is judged on screen.** Nothing in the trace says what size iOS made the window: `pip/ratio/WxH`
only records the *requested* shape, and comparing it to the rendered window is the operator's job.

Run: launch the app, tap `7 · change the slot shape` as many times as needed to reach the shape you want —
the line under the state names it — then **background the app** and look at the window. Come back, change
shape, leave again. Four shapes to go through:

| shape | what the window must render |
|---|---|
| default slot | the shape of the slot as it is on screen |
| flat bar | **a bar**, very flat — not a rectangle pulled back towards a square |
| tall thumbnail | **a thumbnail**, taller than it is wide |
| imposed ratio | twice as wide as it is tall, **whatever the shape of the slot** |

The two extreme shapes are there to prove the **absence of a clamp**, measured to within ~0.5% on the
prototype: 5.417 requested renders 5.429, and 0.400 renders 0.399. A window that came back towards a square
on either one is the only failure this run can establish.

**The same four shapes judge the scaling**, at no extra cost: the ticker must be **whole and centred** in
every one of them, its digits legible, its dots on the same line. The failure this catches is the one the
scaling exists to prevent — the counter cut off, only its top-left corner showing at full size — and, from
the opposite mistake, a counter squashed or stretched out of shape. Bands of empty background on the sides
are expected: the window's shape is not always the slot's, and the ratio is kept rather than filled.

> **Changing the shape with the window open proves nothing**: the ratio is only re-read while the view is
> with the app — projected, `bounds` is the PiP window's and not the slot's. It is the *next* opening that
> carries the new shape.

### The two `rAF` loop runs — the only comparative measurement in the suite

**A single figure says nothing here.** What is measured is a *ratio*: the CPU of the same content, in the
same window, with and without a JS animation loop. Two runs, then, identical to within one tap.

1. **Reference** — prepare, start, **background the app**, let it run two to three minutes, come back, end.
   Probe off.
2. **Loop** — tap `8 · turn the rAF loop on`, then exactly the same run.

Pull and analyse both, and read `CPU … % mean` in each one's `regime` section. The prototype gave **87.4%
against 2.5%**; the run will say whether that ratio holds on this library, whether it is smaller, or whether
RN no longer reproduces the pathology at all.

- `raf/N` gives the loop's rate, one line per second. **That is the number that qualifies the run**:
  ~119,000 says rAF is no longer paced at all, ~60 would say it stayed paced and that the reference run has
  nothing to demonstrate.
- In **Debug**, the library warns in the LogBox on return to the foreground. That warning is ticket 11's
  decision in action, and this run is also its counter-test: with no loop, it must not appear.

> **This ratio must not come out in the public documentation as a cost of Picture in Picture.** It is the
> cost of a runaway JS loop, and publishing it as such would discredit the honest measurements in the
> documentation. An open window costs ~2% CPU, and that is the figure that is publishable.

## The measurement runs — none of them has been run on this library

**Nothing below has been measured here.** Every figure quoted in this section comes from the **prototype**
([`experiments/video-pip-probe/`](experiments/video-pip-probe)), on **iPhone 17 Pro Max / iOS 26.5.2**, and
is recorded in [`SPEC.md`](SPEC.md) §4.9. The protocols are written; the runs belong to whoever has the
device. Until they have been run, this library has **no measurement of its own** — and a figure with no
run behind it does not get published as one.

Each of these runs uses the ordinary harness: one trace, `regime` section, and the figures read there. They
prove no mechanism guarantee; they characterise a cost, and they are the ones that say whether what the
prototype observed still holds on the package.

### The cost run — CPU and frame rate

**One figure alone says nothing**, exactly as with the `rAF` loop: what is measured is the difference
between two runs, and the reference is the app **in the foreground with the window closed**.

1. **Reference** — prepare, tap `6 · unpin` (this is what keeps the window closed), start, **leave the
   phone in the foreground and do not touch it** for three minutes, end.
2. **Window open** — tap `6 · pin`, prepare, start, **background the app** — the window opens — use the
   phone normally for three minutes, come back, end.

Read in each `regime` section:

- `CPU … % mean` — the prototype gave **3.9%** for the reference against **~2%** with the window open in the
  background, whatever the content's regime, the compositing going to the system compositor. **A window
  that costs more than the reference is the result this run exists to catch**, and it would invalidate the
  claim as it is written.
- `frames median … /s, min … /s` — the prototype gave a median of **60.0/s** with no throttling for an
  arbitrary UIKit layer. A median clearly below 60 on a 60 Hz device says iOS is throttling the window, and
  the "full 60 Hz" claim goes.
- `thermal nominal` on both runs. Anything else disqualifies the comparison rather than informing it.

> **Memory is not concluded on here.** The `regime` section does give `slope … MB/min`, but reading it
> requires the empty-probe run from "Known debt" below to have been done first. The reference run above *is*
> that run, if it is left strictly untouched.

### The endurance run — one hour

What is measured is that nothing degrades over time: no tick lost, no thermal drift, indifference to memory
pressure.

Run: prepare, start, **background the app**, use the phone normally for **an hour** — including opening
heavy apps, Photos, Maps in 3D, the camera — come back, end.

- `projected subtree: N renders, … no render skipped` — this is the verdict. The prototype held **1 h 00 min
  45 s and 3,398 ticks without a single skipped number**. A skipped number is a subtree that stopped
  rendering while the machine kept going.
- `thermal nominal` from start to finish in the `regime` section. A `fair` or `serious` state named there is
  worth reporting even if the ticks held: it is what a longer run would come up against.
- `no silence: the three instruments wrote without interruption` — unless the device was locked, which is
  the next run and not this one.

### The FaceTime run — no regression

AVKit owns the FaceTime PiP too, and there is only one PiP for the whole system. What is checked is that an
incoming call does not kill the window. Requires a second device to call from.

Run: prepare, start, **background the app** — the window opens — have someone call over FaceTime, **let it
ring**, answer, talk for a few seconds, hang up, come back, end.

- **Judged on screen, mainly**: the prototype observed the window staying active during the ring, moving
  aside when the call is answered, and coming back on its own when it ends.
  [Thread 792440](https://developer.apple.com/forums/thread/792440) did not reproduce.
- `window still open at the end of the trace` or a close on a restore request — **but no `closed on its own`**.
  A spontaneous close during the call is the regression this run is looking for.
- `projected subtree … no render skipped` across the whole call: the content kept ticking behind FaceTime.

### The process suspension run — the frozen window

**Vocabulary**: the process is suspended, which is the cause; the window freezes, which is the effect. The
word "suspended" is never the name of a state of the window — `isPictureInPictureSuspended` is an AVKit term
that means something else, and it stayed at 0 across two entire campaigns.

Run: prepare, start, **background the app** — the window opens — **lock the device** and leave it locked for
three minutes, window in view, then unlock, come back, end.

- `✗ … — process suspended, or app killed — no instrument wrote anything`, and on the following line
  `at the edge: … protected data 0 …`. **That is the verdict, and the ✗ is expected here**: this is the one
  run where a silence of all three instruments is the measurement and not a defect. `protected data 0` is
  what says the device was locked, rather than relying on the operator's word for it.
- `the wall clock advanced N s more than the monotonic clock` — the same episode read on the clocks.
- `projected subtree: N renders, … no render skipped` — **the resume is exact**. The content stops being
  produced while the process is suspended, so no number is skipped; a skipped number would say the subtree
  lost ticks across the freeze. The prototype measured two episodes of 175 s and 180 s with not one tick
  lost on resume.
- On screen, the window must stay **displayed, frozen on its last frame**, and pick up where it left off on
  unlock.

> **What this run cannot establish**: that nothing else freezes the window. The prototype provoked the
> screen off on its own, the window stashed against the edge and another app full screen on top, for 3 min
> and 45 min unlocked, without ever seeing a freeze — which is an absence of observation, not proof of
> impossibility. It stays **observed, not guaranteed**.

### The observable state — no run of its own

**Every run publishes some**: the host arms, the window opens, it closes, the app disarms — each of those
transitions crosses KVO, the native event, the JS store and the hook. The analysis matches what the native
side published against what the app read:

- `state published N times and read all the way through: poss=1/act=0 → poss=1/act=1 → …` — the chain held
  all the way into the React tree. `of which M caught up by the next one` is normal: React coalesces into a
  single render two publications that fell in the same JS tick.
- `… the app never read` is the failure mode that matters. Without that comparison, **a state frozen in the
  React tree is indistinguishable from a state that did not move**: the native side would be changing on its
  own, the verdict would be green, and the developer would be reading a stale value.

**The anchor constraint is not measured again here.** Its six states were exercised on device by the
prototype and are recorded in [`SPEC.md`](SPEC.md) §3.4; the library sets exactly the same anchor — the host
*is* the auto-inline source view. The rule is **geometric, not visual**: a non-zero rectangle within its
window's bounds, and not `isHidden`.

Only one of the six states no longer takes the same path: on a **zero size**, the library does not arm at
all — [`ExpoPictureInPictureView`](packages/expo-picture-in-picture/ios/ExpoPictureInPictureView.swift) waits
for a layout pass that lays down a non-zero rectangle. The observable state says the same thing as before
(`isPossible` false), but because no controller exists, not because AVKit refused.

> **When the anchor disqualifies, iOS opens nothing and signals nothing** — no `didStart`, no
> `failedToStart`. A run that waited for a failure to open would wait forever: `isPossible` is what carries
> the information, and nothing else. The same silence applies to the iOS "start PiP automatically" setting,
> which has no public read.

And the caveat not to lose: **`isPossible` only tracks the anchor while inactive.** With the window open it
stays true even though the anchor has gone — the window survives it.

### The failure regime run — the journal, not the analysis

**What is judged here is a message**, read in the example app's journal: does it name the cause *and* the
fix? The analysis says nothing about it, and the two families are not judged in the same place — the
developer error must **reject loudly**, the environment condition must **never** throw and must be read from
the state.

Run: launch the app, tap `9 · arm with no host` — the host unmounts, `PictureInPicture.start()` goes out from
an effect once the unmount transaction has passed, and the host comes back.

- The journal carries the library's message, under the prefix Expo Modules adds to any native exception
  (`Call to function … has been rejected → Caused by:`). What is judged is what follows that prefix.
  `arming with no host: the promise held` is **the run's failure**: the library let a developer error
  through.
- The host comes back, the app stays intact, and **the mechanism lost nothing**: leaving the foreground opens
  the window as before. A refused arming throws, it does not break what surrounds it.

**The second host is judged by a counter-test, one line long** — the detection itself is covered at seam C.
Mount a second host in [`App.tsx`](example/App.tsx):

```diff
       )}
+      <PictureInPicture style={styles.slot}>
+        <View />
+      </PictureInPicture>
```

The app must throw **at mount**, with the message naming the rule and the fix; in Debug, LogBox shows it. A
second host that mounts silently is the regression this counter-test exists to catch: both hosts would arm
the same projection on two different anchors.

**The simulator is the only run that does not need a device**, and it is the easiest environment condition to
check: the app must show `supported no` and `unsupported-device`, and `6 · unpin` disables itself — the app
decides what it shows, the library imposes nothing on it. **An incapable device makes nothing throw**: not at
mount, and not on `6` re-enabled by hand. The rejection from `9` remains the missing host's, and says nothing
about the simulator.

**Another PiP already active on the system** — there is only one for the whole OS. Open a video in PiP in
another app, then do an ordinary run: the example's window does not open, `possible no`, and **no promise
rejects**. What this run cannot settle: whether AVKit signals the occupancy through `failedToStart` — hence
through `onStartFailed` — or whether it stays silent as it does for a disqualified anchor. **Not observed**,
neither here nor on the prototype.

What these runs do not cover, and why:

| regime | where it is held |
|---|---|
| Expo Go, native module not linked | seam C for the message; the condition itself is exercised nowhere |
| New Architecture disabled | **nothing for the library to detect**: RN refuses at `pod install` itself since 0.82 |
| config plugin absent | **nothing to detect**: the plugin is empty, and it is autolinking that links the module |
| projected view with no superview | seam C for the out-of-band rethrow; the native path is **exercised nowhere** — see below |
| `onStartFailed` | **never seen to fire**, on any run: nothing knows how to provoke an AVKit failure |

Its limit is above, with the anchor's: an opening iOS refuses **signals nothing**, so a run waiting for
`onStartFailed` on that path would wait forever.

**No run is written for the orphaned anchor, and that is not an oversight**: it would take the host leaving
the view tree between iOS's anchor check and `didStart`, a window of a few milliseconds no tap can reach —
and the unmount that would put it there is precisely what disqualifies the anchor, so nothing opens. Writing
a protocol nobody knows how to make fire would give a green that measures nothing. The message itself is read
in the code.

### Three independent instruments, and why

| marker | lives on | what its silence proves |
|---|---|---|
| `s/n=…` | a dedicated queue | nothing on its own — see below |
| `tick/…` | the main run loop | the main thread is blocked |
| `jstick/…` | the JS thread | the JS thread is blocked |

**An instrument does not contaminate its own measurement.** A sampler placed on the main run loop was starved
by the very saturation it was meant to measure and fell silent **while leaving a normal-looking trace** — a
perfect false negative. That is why it lives on its own queue, and why the analysis cross-checks all three:
the sampler mute while the other two hold is reported as `STARVED INSTRUMENT`, and the measurement over that
window is worthless.

### What the analysis cannot settle

**Every measurement is bounded by its channel's domain of validity.** A trace that stops with no end marker
does not distinguish a killed app from a hung app from a file pulled mid-run. The tool says so instead of
concluding. Losing the network, on the other hand, has **no effect at all** on this channel — that was the
failure mode of the prototype's HTTP beacon, which stopped dead and imitated a hang perfectly.

### Known debt — the memory slope, **not fixed**

The prototype's harness leaked **~0.9 MB/min at idle, in the foreground, window closed**, cause unidentified.
Status here:

- The prime suspect is gone by construction: the prototype opened one `URLSession.dataTask` per trace line
  (eleven thousand over an hour-long run) and this harness has **no network channel at all**.
- **Nothing has been measured.** The slope has not been taken again on this harness, on any device.

> **Any memory measurement made with this harness is null and void until the slope has been taken empty.**
> The procedure: a run exercising nothing, ten minutes in the foreground, then read `slope … MB/min` in the
> analysis's `regime` section. A non-zero slope is the probe's and has to be subtracted — or the probe fixed —
> before attributing anything to PiP.

## Integration traps, paid for on the prototype

- **Adding a local module does not re-run `pod install`.** No dependency in `package.json` moves, so
  autolinking never sees the module: **the build succeeds** and the app throws `Cannot find native module` at
  runtime. The trap is expensive precisely because it produces no compilation error. After any change to
  `expo-module.config.json`, to the podspec or to the package's file tree, re-run:

  ```sh
  cd example && ../node_modules/.bin/expo prebuild --platform ios --clean
  ```

  Then check that the module really is linked, before launching anything on device:

  ```sh
  grep ExpoPictureInPictureModule example/ios/**/ExpoModulesProvider.swift
  ```

- **Adding a Swift file to the package requires a `pod install`**, for the same reason: the podspec globs the
  sources at install time, not at compile time. This one fails loudly (`cannot find 'X' in scope`) rather
  than silently — but the error points at the calling code and not at the cause, and one searches a long time
  in the wrong place.

  ```sh
  cd example/ios && pod install
  ```

- **`AVPictureInPictureControllerContentSource` imports in Swift as
  `AVPictureInPictureController.ContentSource`.** The literal transposition from Obj-C does not compile.

- **Xcode puts application code in `<app>.debug.dylib`**, not in the main executable. Looking for a symbol
  with `nm` on the main binary gives a false negative.

- **`npx expo` fails in this workspace** (`Missing script: "expo"`): npm interprets `expo` as a workspace
  script. Call `../node_modules/.bin/expo` directly.

## What the library does not add to the host app

Verified on the generated native project, not deduced: `UIBackgroundModes` is **absent** from the
`Info.plist` and the entitlements file is an empty dictionary. The config plugin ships empty of native
content, and [a test](packages/expo-picture-in-picture/__tests__/app.plugin.test.js) fails if it starts
writing anything at all.

## Floor

Expo SDK 57 / RN 0.86 / iOS 16.4, Apple platforms only, New Architecture only — RN imposes it itself since
0.82. **No Paper path.**
