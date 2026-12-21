# OpenPlay Mobile v1.1.0 (Android & iOS)

The mobile companion to **OpenPlay Desktop**, built with **Flutter** and **`media_kit` (`libmpv`)** inside the same `sakthiispeaks/openplay` repository.

## Features
- **Full Format Parity (`libmpv`):** all **52 video formats** (`.mp4`, `.mkv`, `.avi`, `.mov`, `.webm`, `.ts`, `.vob`, `.wmv`, `.flv`, `.3gp`, `.rmvb`, `.mxf`, etc.) and **35 audio formats** (`.wav`, `.mp3`, `.flac`, `.aac`, `.m4a`, `.opus`, `.wma`, `.alac`, `.aiff`, `.ac3`, `.eac3`, `.dts`, `.truehd`, `.mka`, `.ape`, `.amr`, etc.)
- **Open Network Stream** (direct HTTP/HTTPS & `.m3u8` HLS streams)
- **Continue Watching** history with automatic resume position & search
- **Multi-File Queue** (`Previous` / `Next` buttons + auto-advance)
- **MX / YouTube-style Mobile Gestures:**
  - Double-tap left / right: seek `−10s` / `+10s`
  - Press & hold: temporary `2×` speed
  - Swipe vertically on left side: Brightness (`10%–100%`)
  - Swipe vertically on right side: Volume Boost (`0%–200%`)
- **OpenPlay Studio Tools:**
  - External subtitles (`.srt`, `.ass`, `.ssa`, `.vtt`, `.sub`, `.smi`) + 1-click OpenSubtitles search
  - Subtitle delay (`±50ms` / Reset), size slider & color picker (`White` / `Yellow` / `Cyan` / `Green`)
  - Audio delay (`±50ms` / Reset), `0%–200%` volume boost slider, playback speed (`0.5×–2.0×`)
  - **Audio EQ presets** (`Flat`, `Bass Boost`, `Vocal Clarity`, `Cinema`, `Treble Boost`, `Night Mode`)
  - **Video Controls:** Aspect Ratio (`Fit` / `Fill` / `Stretch`), Rotation (`0°–270°`), Horizontal Mirror Flip, Crop/Zoom (`100%–133%`), Brightness / Contrast / Saturation sliders
  - **A–B Scene Loop**, **Sleep Timer**, **Persistent Scene Bookmarks**, **Live Media Info HUD**, **Screen Lock**
- **Animated Audio Visualizer** bars on music/audio tracks
- **Custom Themes:** `Dark Red`, `OLED Black`, `Midnight`, `Amber`
- **Launch Update Check + "What's New" dialog** (checks GitHub `mobile-v*` releases)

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
flutter build ios --release --no-codesign
```

*(Note: Unsigned `.ipa` builds are published on GitHub Actions under `mobile-v*` tags and can be installed via AltStore / Sideloadly. App Store / TestFlight distribution requires an Apple Developer account.)*
