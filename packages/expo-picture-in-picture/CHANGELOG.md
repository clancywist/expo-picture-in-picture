# Changelog

## 0.1.1 - 2026-12-24

Documentation only. The code is the same as in 0.1.0.

- The README shows four live examples and more ideas of what to build.

## 0.1.0 - 2026-12-24

First release.

- `<PictureInPicture>` shows a live React Native view in the iOS Picture in Picture window.
- `PictureInPicture.start()` and `PictureInPicture.stop()` arm and disarm it from code.
- `usePictureInPicture()` returns `isSupported`, `isPossible`, `isActive` and `unavailabilityReason`.
- Experimental: `reviveBackgroundRenderers` keeps VLC 3 drawing while the app is in the background.
- On Android and web, the view renders in place and `isSupported` is `false`.

Requires Expo SDK 57 or later.
