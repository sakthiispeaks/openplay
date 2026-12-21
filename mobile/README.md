# OpenPlay Mobile (Android & iOS)

The mobile companion to **OpenPlay Desktop**, built with **Flutter** and **`media_kit` (`libmpv`)** inside the same `sakthiispeaks/openplay` repository.

## Phase 1 Features Included
- Universal playback via `libmpv` (`.mkv`, `.mp4`, `.avi`, `.mov`, `.webm`, `.ts`, `.flv`, `.wmv`, `.mp3`, `.flac`, etc.)
- **Open Network Stream** (direct HTTP/HTTPS & `.m3u8` HLS streams)
- **Continue Watching** history with automatic resume position saving
- **MX / YouTube-style Mobile Gestures:**
  - Double-tap left / right: seek `−10s` / `+10s`
  - Press & hold: temporary `2×` speed
  - Swipe vertically on left side: Brightness (`10%–100%`)
  - Swipe vertically on right side: Volume Boost (`0%–200%`)
- **Audio & Subtitle Track Picker**, **Aspect Ratio** cycle (`Fit` / `Fill` / `Stretch`), and **Screen Lock**
- Built-in **Buy me a coffee** link

## Local Setup

```bash
cd mobile
flutter create . --org com.openplay.mobile --platforms=android,ios
flutter pub get
flutter run
```

## Build Release APK (Android)

```bash
cd mobile
flutter build apk --release
```

Output: `mobile/build/app/outputs/flutter-apk/app-release.apk`

## Build for iOS (macOS + Xcode)

```bash
cd mobile
flutter build ipa --release
```

*(Note: iOS device installs & App Store / TestFlight distribution require an Apple Developer account.)*
