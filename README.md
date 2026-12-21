# OpenPlay v1.1.0

[![Buy Me A Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-ffdd00?style=for-the-badge&logo=buy-me-a-coffee&logoColor=black)](https://buymeacoffee.com/sakthiispeaks)
[![Latest Release](https://img.shields.io/github/v/release/sakthiispeaks/openplay?style=for-the-badge&color=ff0033)](https://github.com/sakthiispeaks/openplay/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue?style=for-the-badge)](./LICENSE)

An **open-source, ad-free, offline-first media player** for **macOS, Windows, Linux, Android, and iOS**—built with Electron + FFmpeg/FFprobe on desktop and Flutter + `libmpv` on mobile. Combines VLC's universal format support, top menu bar, and library sidebar with YouTube-style gestures, real-time Ambient Mode, and Chrome-style customisation.

### Downloads (`v1.1.0`)
- **Desktop (macOS, Windows, Linux):** [OpenPlay Desktop v1.1.0](https://github.com/sakthiispeaks/openplay/releases/tag/v1.1.0)
- **Mobile (Android `.apk` & iOS `.ipa`):** [OpenPlay Mobile v1.1.0](https://github.com/sakthiispeaks/openplay/releases/tag/mobile-v1.1.0)

> **macOS note:** Since the desktop app is not Apple-notarized yet, if macOS says *"OpenPlay is damaged and can't be opened"* after installing the `.dmg`, run:
> ```bash
> xattr -cr /Applications/OpenPlay.app
> ```

> **iOS note:** The release provides an unsigned `.ipa` — install via **AltStore / Sideloadly** or sign with your Apple ID in Xcode.

---

## Screenshots

| Home & Library Sidebar | Playback & 200% Volume Boost |
| :---: | :---: |
| ![Home & Library Sidebar](./assets/screenshots/01-home-library.jpg) | ![Playback & 200% Volume Boost](./assets/screenshots/02-playback.jpg) |

| Studio Audio, Tracks & 10-Band EQ | Built-in Clip Cutter |
| :---: | :---: |
| ![Studio Audio, Tracks & 10-Band EQ](./assets/screenshots/03-studio-audio.jpg) | ![Built-in Clip Cutter](./assets/screenshots/04-clip-cutter.jpg) |

<p align="center">
  <strong>Customise OpenPlay — Themes, Accents, Wallpaper &amp; Subtitle Style</strong><br />
  <img src="./assets/screenshots/05-customise-style.jpg" alt="Customise OpenPlay" width="100%" />
</p>

---

## Highlights

- **Universal Offline Format Support (`core/formats`)**
  - **Tier 1 (Core & Modern):** `.mp4`, `.m4v`, `.mp4v`, `.mkv`, `.mk3d`, `.mov`, `.qt`, `.webm`, `.avi`, `.divx`
  - **Tier 2 (Broadcast, Disc & Camera):** `.ts`, `.mts`, `.m2ts`, `.tp`, `.tts`, `.mpg`, `.mpeg`, `.mpe`, `.mpv`, `.m1v`, `.m2v`, `.ps`, `.vob`, `.vro`, `.iso`, `.ifo`, `.mxf`, `.dv`, `.dif`
  - **Tier 3 (Legacy & Mobile):** `.wmv`, `.asf`, `.wtv`, `.dvr-ms`, `.flv`, `.f4v`, `.3gp`, `.3g2`, `.3gpp`, `.ogv`, `.ogg`, `.ogm`, `.ogx`, `.rm`, `.rmvb`, `.amv`, `.bik`, `.gxf`, `.nsv`, `.nuv`, `.rec`, `.tod`, `.yuv`
  - **Subtitles & Playlists:** `.srt`, `.ass`, `.ssa`, `.vtt`, `.sub`, `.idx`, `.smi` and `.m3u`, `.m3u8`, `.pls`, `.xspf`, `.cue`
  - **Magic-Byte Header Probing:** Detects real container formats even when extensions are mislabeled (e.g., an `.mkv` renamed to `.mp4`).
- **VLC-Style Library Sidebar & Native macOS Menu Bar**
  - Left sidebar with **Library** (`Playlist`, `Media Library`) and **My Computer** (`My Videos`, `My Music`, `Downloads`, `My Pictures` screenshots) plus live search filtering.
  - Full native macOS top menu bar (`OpenPlay`, `File`, `Edit`, `View`, `Playback`, `Audio`, `Video`, `Subtitles`, `Window`, `Help`) including **About OpenPlay**, **Check for Updates…**, and **Donate (Buy Me a Coffee)…**.
- **Smart Hardware Acceleration & HDR-to-SDR Tone Mapping**
  - Direct zero-overhead playback for native formats and smart `-c:v copy` remuxing (`-fps_mode passthrough`) for verified 8-bit `h264` in `.mp4` / `.m4v` / `.mov`.
  - Hardware-accelerated transcoding (`h264_videotoolbox` on macOS, `h264_nvenc` / `h264_qsv` / `h264_vaapi` on Windows/Linux) with automatic `libx264` fallback and runnable-binary architecture verification.
  - Automatic **HDR10 / HLG → SDR (`bt709`)** Hable tone mapping via `zscale` with safe fallback.
- **YouTube-Style Ambient Mode (`ui/ambient`)**
  - Throttled `12 FPS` `24×24` offscreen canvas sampler projecting a smooth, heavily blurred radial glow (`blur(80px)`, `400ms` transitions) around the video stage. Automatically fades in fullscreen and toggles in **Studio (`E`) → Video**.
- **Audio, Sync & Studio Tools**
  - Unified **0%–200% VLC-style Volume Boost** with Web Audio `GainNode` and anti-clipping limiter (amber above `100%`, red-orange above `150%`).
  - **10-band Audio Equalizer** with 6 presets and **Stable Volume** loudness normalization.
  - Live **Bluetooth Audio Sync Delay (`J` / `K` ±50ms)** via Web Audio `DelayNode` and live **Subtitle Delay (`G` / `H` ±50ms)**.
  - **Embedded & External Multi-Language Tracks**, cached instant WebVTT shifting across seeks, and **`.mkv` / `.mp4` Chapter Markers**.
- **Folder Auto-Queue, Clip Cutter & Power Utilities**
  - Natural-sorted sibling folder auto-queue (`Ep 2` before `Ep 10`), **Up Next in 5s** end-screen card, and **`.m3u` / `.m3u8` / `.xspf`** playlist import/export.
  - Built-in **Clip Cutter (`X`)** for lossless (`-c copy`) or frame-accurate MP4 trimming.
  - **Persistent Scene Bookmarks (`B`)** with clickable timeline dots and drawer list.
  - **Instant Full-Res Screenshots (`S` / `Shift + S`)** saved to `Pictures/OpenPlay/` with shutter flash.
  - **Open Network Stream (`Cmd/Ctrl + N`)** for direct `.mp4`, `.webm`, `.m3u8`, and HTTP(S) streams.
  - **Audio Visualizer**, **List / Grid View Toggle** in `My Videos` / `Downloads`, **Subtitle Color & Font Picker**, **Online Subtitle Search (OpenSubtitles)**, **Remembered Per-Video Settings**, and a **Built-in Cross-Platform Auto-Updater**.
  - **Picture-in-Picture / Always-on-Top (`Alt + P`)**, **Sleep Timer** with 5s fade-out, **Screen Lock**, **Live Media Info Inspector (`I`)**, **Rotation (`R`)**, **Mirror Flip**, and **Customise OpenPlay** themes/wallpapers.

---

## Keyboard & Mouse Shortcuts Reference

### Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Space` | Play / Pause |
| `Cmd/Ctrl + N` | Open Network Stream URL |
| `←` / `→` | Seek backward / forward `10s` (`Shift` for `5s`) |
| `↑` / `↓` | Volume up / down `5%` (`0%–200%`) |
| `Shift + ↑` / `↓` | Brightness up / down `5%` (`20%–150%`) |
| `M` | Mute / Unmute |
| `F` | Toggle Fullscreen |
| `Alt + P` | Picture-in-Picture / Always-on-Top |
| `N` / `P` *(or `Shift`)* | Next / Previous video in folder queue |
| `,` / `.` | Step backward / forward `1 frame` |
| `J` / `K` | Audio sync delay `−50ms` / `+50ms` |
| `G` / `H` | Subtitle delay `−50ms` / `+50ms` |
| `V` | Toggle subtitles |
| `A` | Cycle aspect ratio (`Auto` / `Fill` / `16:9` / `21:9` / `4:3` / `1:1`) |
| `C` | Cycle crop / zoom (`100%` / `115%` / `125%` / `133%`) |
| `R` | Rotate video `90°` (`0° → 90° → 180° → 270°`) |
| `[` / `]` / `\` | Set A–B Loop start / end / clear |
| `B` | Add persistent scene bookmark |
| `S` / `Shift + S` | Save full-res PNG screenshot (`Pictures/OpenPlay`) |
| `I` | Toggle Media Info / Stats for Nerds |
| `<` / `>` / `=` | Decrease / Increase / Reset playback speed (`1×`) |
| `0` – `9` | Jump to `0%` – `90%` of video |
| `X` | Toggle Clip Cutter drawer |
| `E` | Toggle Studio drawer (EQ, Video, Style, Customise) |
| `Q` | Toggle Queue & Bookmarks drawer |
| `?` | Open Shortcuts & Gestures guide |
| `Esc` | Close active overlay / exit fullscreen / return to Home |

*(System shortcuts such as `Cmd/Ctrl + Q` and `Cmd/Ctrl + W` always pass through normally.)*

### Mouse & Trackpad Gestures

| Gesture | Action |
| :--- | :--- |
| **Single-click** | Play / Pause |
| **Double-click left / right** | Seek `−10s` / `+10s` (stacks on rapid clicks) |
| **Double-click center** | Toggle Fullscreen |
| **Press & Hold anywhere (`≥ 250ms`)** | Temporary `2×` forward speed (muted automatically when holding from paused) |
| **Middle-click** | Toggle Fullscreen |
| **Right-click** | Desktop context quick menu |
| **Scroll Up / Down** | Volume `+5%` / `−5%` (`0%–200%`, anywhere on video or volume controls) |
| **Shift + Scroll Up / Down** | Brightness `+5%` / `−5%` (`20%–150%`) |
| **Scroll Left / Right** | Seek `−10s` / `+10s` (`220ms` cooldown) |

---

## Local Development

```bash
npm install
npm run typecheck
npm run build
npm start
```

For live Vite hot-reload development:
```bash
npm run dev
```

## Release Packaging

Installers are configured with `electron-builder` (bundling `ffmpeg-static` and `ffprobe-static` via `asarUnpack` and registering OS file associations):

```bash
npm run dist        # Build for current OS
npm run dist:mac    # macOS (.dmg, .zip — arm64, x64)
npm run dist:win    # Windows (.exe NSIS & portable — x64)
npm run dist:linux  # Linux (.AppImage, .deb — x64, arm64)
```

Before packaging locally on macOS, generate the `512×512` PNG icon from the included SVG:
```bash
qlmanage -t -s 512 -o assets assets/openplay-icon.svg && mv assets/openplay-icon.svg.png assets/icon.png
```

## Automated Releases (GitHub Actions)

Pushing any `v*` tag triggers [`.github/workflows/release.yml`](./.github/workflows/release.yml) to build and attach macOS, Windows, and Linux installers to a GitHub Release automatically:

```bash
git add .
git commit -m "chore: freeze OpenPlay v1.0 release"
git push origin main
git tag v1.0.0
git push origin v1.0.0
```

## OpenPlay Mobile (Android & iOS)

Located in [`mobile/`](./mobile) — built with **Flutter** and **`media_kit` (`libmpv`)** with full format parity and desktop-class controls:
- **All 52 video + 35 audio formats** (`.mp4`, `.mkv`, `.avi`, `.mov`, `.ts`, `.vob`, `.wmv`, `.flv`, `.3gp`, `.rmvb`, `.mxf`, `.wav`, `.mp3`, `.flac`, `.aac`, `.m4a`, `.opus`, `.wma`, `.alac`, `.aiff`, `.ac3`, `.eac3`, `.dts`, `.truehd`, etc.) + **Open Network Stream** (`.m3u8` / HTTP)
- **Touch Gestures:** double-tap seek (`±10s`), press-and-hold `2×` speed, swipe left for brightness, swipe right for **0%–200% volume boost**
- **Studio Tools:** external subtitles (`.srt`/`.ass`/`.vtt`/`.sub`), OpenSubtitles search, subtitle delay (`±50ms`), size & color picker, audio delay (`±50ms`), **Audio EQ presets**, playback speed (`0.5×–2.0×`)
- **Video Controls:** aspect ratio cycle, rotation (`0°–270°`), mirror flip, crop/zoom (`100%–133%`), brightness/contrast/saturation sliders, Media Info HUD
- **Queue & Extras:** multi-file Queue (`Previous`/`Next` + auto-advance), A–B Loop, Sleep Timer, persistent Scene Bookmarks, animated Audio Visualizer, custom themes, launch update check & "What's New" dialog
- See [`mobile/README.md`](./mobile/README.md) for local build instructions.

## Support

If OpenPlay saves you time or became your go-to media player, consider supporting development:

[![Buy Me A Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-ffdd00?style=for-the-badge&logo=buy-me-a-coffee&logoColor=black)](https://buymeacoffee.com/sakthiispeaks)

## License

MIT — see [LICENSE](./LICENSE).
