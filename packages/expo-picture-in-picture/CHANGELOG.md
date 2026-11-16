# Changelog

## 0.1.0 — unreleased

### Fixed — the projected view no longer overrides its own frame in the window

While projected, `ExpoPictureInPictureView.layoutSubviews` assigned `frame = projectionHost.bounds` on a
view that `PipProjectionHost` scales with a transform. A frame set under a non-identity transform
resizes the bounds, so the subtree drifted off-centre in the window (uneven bands). The view now asks
the window-side host to lay out again, and only that host sets its geometry.

### Added — `reviveBackgroundRenderers`, opt-in

Brings back, behind an explicit prop that defaults to `false`, the renderer revival parked on
`vlc-revival`: while the window is open, the projected subtree alone receives `willEnterForeground`
then `didBecomeActive` every 0.5 s, which re-arms renderers that stop drawing in the background (VLC's
`VLCOpenGLES2VideoView`). Still **not run on a device against this package**; the first consumer is
an IPTV app projecting a VLC player.

First version. It projects a live React Native subtree into the iOS Picture in Picture window, and its
contract is the five mechanism guarantees listed in the README.

**What the evidence covers, and what it does not.** The five guarantees were proven on device on the
throwaway prototype this library was written from — iPhone 17 Pro Max, iOS 26.5.2, a single device, a
single OS — and every figure quoted in the README comes from that prototype. **No device run has been
made on this package.** Seams B and C (`tsc --strict` on the public surface, Jest with the native module
mocked) run in CI; seam A, the mechanism guarantees, requires a physical device and cannot run there.
The protocols for the runs that remain are written in `TESTING.md`.

### Public surface

- `<PictureInPicture>` — the projection host. One per app, mounted above the navigation. Props:
  `autoEnter`, `placeholder`, `aspectRatio`, `reviveBackgroundRenderers`, `style`, `onStart`, `onStop`,
  `onStartFailed`, `onRestoreRequested`.
- `PictureInPicture.start()` / `PictureInPicture.stop()` — the same arming as `autoEnter`, imperatively.
- `usePictureInPicture()` — `isSupported`, `isPossible`, `isActive`, `unavailabilityReason`, updated by
  KVO with no polling.
- Types: `PictureInPictureProps`, `PipState`, `PipUnavailabilityReason`.
- `unstable_trace` — maintainer surface, outside the public contract and outside semantic versioning.

### Requires nothing of the host app

No `Info.plist` key, no entitlement, no background mode, no audio session, no sound. The config plugin
ships empty of native content and a test fails if it starts writing anything.

### Known limits

Content is never interactive in the window; one PiP for the whole system; a physical device is
mandatory; the window never opens in the foreground; the process is suspended when the device is locked
and the window then freezes on its last frame. The subtree is scaled to the window rather than re-laid
out for it — a fixed-size host is the only shape tested. Details and their provenance in the README, per-symbol limits
in the TSDoc.
