<p align="center">
  <img src="assets/banner.png" alt="Alborz IPTV" width="100%" />
</p>

# Alborz IPTV 🏔️

**Alborz IPTV** is a smart entertainment player crafted for **Android TV / Google TV**, **macOS Desktop**, and **Windows Desktop**, featuring Xtream Codes API integration, Live TV, Movies, Series with full episode management, and native 10-foot D-Pad remote navigation.

---

## 💡 Background & Motivation

I built **Alborz IPTV** out of a personal need. After testing numerous IPTV players available on the Google Play Store, I found that virtually none offered a clean, ad-free, and truly remote-friendly experience—many suffered from cluttered interfaces, awkward navigation, sluggish performance, or poor series and episode tracking.

Although mobile/TV development is outside my primary tech stack, I created this project to build the player I actually wanted to use: lightweight, fast, modern, and designed with first-class D-Pad navigation for television screens and desktop.

---

## 📺 Key Features

- **Cross-Platform Support**:
  - **Android TV / Google TV**: Native Leanback TV launcher integration, D-Pad remote navigation, hardware-accelerated playback.
  - **macOS Desktop**: Native Electron desktop application packaged as Apple Silicon (`arm64`) and Intel (`x64`) DMG.
  - **Windows Desktop**: Standalone desktop application packaged as both a Setup installer (`.exe`) and portable standalone package (`.zip`).
- **Curated Free Channels & Guest Mode**:
  - Instant guest access without requiring an IPTV account or credentials.
  - Curated collection of high-definition free live streams (Persian news and entertainment featuring the authentic Iranian Lion and Sun tricolor flag, international news, sports, and documentaries).
- **Xtream Codes API & Easy Setup**:
  - Quick multi-account switcher and secure login.
  - Full native clipboard shortcuts (`Cmd+C` / `Cmd+V`), right-click context menu, and one-click paste buttons.
  - Smart URL parsing: automatically extracts server host, username, and password from full Xtream or M3U URLs.
  - Live TV streaming, Movies (VOD), and Series (TV Shows).
- **Rich Series & Episode Experience**:
  - Season tabs and individual episode selection with metadata and episode runtimes.
  - Dedicated TV D-Pad 2D grid navigation for episodes and seasons.
  - Resume watching progress tracking.
- **Streamlined Smart TV Navigation**:
  - 10-foot UI designed specifically for television screens with independent category and channel scrolling.
  - Light and Dark mode toggle.
  - Fast search across channels, movies, and series.
- **Brand & Logo**:
  - Inspired by the iconic snow-capped peak of Mount Damavand in the Alborz mountain range.

---

## 🎮 Remote Control (Android TV D-Pad)

| Remote Key | Action |
| --- | --- |
| **D-Pad Directional (↑ ↓ ← →)** | Navigate categories, content grid, seasons, and episodes |
| **D-Pad Center / OK** | Select item / Play channel / Load season or episode |
| **D-Pad UP / DOWN** *(In Player)* | Quick switch to Next / Previous Channel |
| **Back / Esc** | Exit player / Dismiss modal / Return to content grid |

---

## 📦 Releases

Pre-built binaries are available under [GitHub Releases](../../releases):
- **Android TV APK**: `iptv.apk` (Install via Downloader app or ADB)
- **Windows Setup Installer**: `Alborz-IPTV-Setup-1.1.0.exe`
- **Windows Portable**: `Alborz-IPTV-windows-x64.zip`
- **macOS Apple Silicon**: `Alborz-IPTV-macos-arm64.dmg`
- **macOS Intel**: `Alborz-IPTV-macos-x64.dmg`

---

## 🛠️ Build from Source

### Android TV
```bash
./gradlew assembleDebug
# Output at: app/build/outputs/apk/debug/app-debug.apk
```

### Desktop (macOS & Windows)
```bash
cd macos-app
npm install

# Build macOS DMG packages (arm64 & x64)
npm run pack:mac

# Build Windows x64 package
npm run pack:win
```

