<p align="center">
  <img src="assets/banner.png" alt="Alborz IPTV" width="100%" />
</p>

# Alborz IPTV 🏔️

**Alborz IPTV** is a smart entertainment player crafted for **Android TV / Google TV**, **macOS Desktop**, and **Windows Desktop**, featuring Xtream Codes API integration, Live TV, Movies, Series with full episode management, a free **Party Mode** music & ambient-photo experience, and native 10-foot D-Pad remote navigation.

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
- **"What's the Vibe?" Startup Screen**:
  - A clean mode picker right after splash — pick your IPTV account, jump into free channels, or start a party.
  - Saved accounts appear as profile cards alongside **Free Channels** and **Party Mode** — no login required to enjoy either.
- **🎵 Party Mode (Free Music & Ambient Art)**:
  - Free live radio across 6 genres: Iranian Pop, Euro Dance, Classical, House & EDM, Chill & Lo-Fi, and 80s Pop Hits — 33 stations, no account needed.
  - Crossfading Google TV backdrop photography with a live clock, EQ visualizer, and a pure **Screensaver View** for ambient TV.
  - Self-healing photo engine: every backdrop is health-checked (with pre-validation, timeouts, and a persistent dead-list) so the slideshow never stalls on broken images.
- **Curated Free Channels & Guest Mode**:
  - Instant guest access without requiring an IPTV account or credentials.
  - Curated collection of high-definition free live streams (Persian news and entertainment, international news, sports, and documentaries).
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
- **Wireless Web Remote & Keyboard Passthrough**:
  - Control your TV directly from your laptop or phone on local Wi-Fi — see [🔌 Wireless Remote](#-wireless-remote) below for launch instructions.
  - **Laptop Keyboard Control**: Use your laptop's physical keyboard (`↑`, `↓`, `←`, `→`, `Enter`, `Esc`, `Space`, `H`, `M`) to control TV navigation and playback.
  - **One-Click Credentials Sender**: Paste Xtream server URL, username, and password from your laptop directly into the TV app.
- **Brand & Logo**:
  - Inspired by the iconic snow-capped peak of Mount Damavand in the Alborz mountain range, restored with the authentic historical Iranian Lion and Sun (شیر و خورشید) emblem.

---

## 📸 Screenshots

### 🎬 "What's the Vibe?" Startup Mode Picker
<p align="center">
  <img src="assets/screenshots/vibe-picker.png" alt="What's the Vibe startup mode picker with Free Channels, Party Mode and Add account cards" width="100%" />
</p>

### 📺 10-Foot Television & Desktop Interface
<p align="center">
  <img src="assets/screenshots/live-tv-channels.png" alt="Live TV Channels & Category Navigation" width="100%" />
</p>

<p align="center">
  <img src="assets/screenshots/movies-catalog.png" alt="Movies VOD Catalog & Poster Grid" width="100%" />
</p>

### 📱 Wireless Remote Controller & Credentials Setup
<p align="center">
  <img src="assets/screenshots/wireless-remote.png" alt="Wireless Web Remote & Laptop Keyboard Passthrough" width="46%" />
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="assets/screenshots/wireless-remote-creds.png" alt="Remote Credentials Sender" width="46%" />
</p>

### 🔑 Xtream Codes Account Setup
<p align="center">
  <img src="assets/screenshots/add-account-screen.png" alt="Add IPTV Account Modal with Paste Helpers" width="100%" />
</p>

---

## 🎮 Remote Control (Android TV D-Pad)

| Remote Key | Action |
| --- | --- |
| **D-Pad Directional (↑ ↓ ← →)** | Navigate the vibe picker, Party Mode (genres / stations / controls), categories, content grid, seasons, and episodes |
| **D-Pad Center / OK** | Select item / Play channel or station / Load season or episode |
| **D-Pad UP / DOWN** *(In Player)* | Quick switch to Next / Previous Channel |
| **Back / Esc** | Exit player → dismiss modal → leave Party Mode → back to vibe picker → **fully exit app** (fresh start next launch) |

---

## 🔌 Wireless Remote

The app runs a tiny web server on your TV that serves a keyboard/remote page — control the TV from any laptop or phone on the same Wi-Fi network:

1. **Launch Alborz IPTV on your Android TV.** The app's in-screen banner shows the current remote URL (device IP + port), e.g. `http://192.168.1.42:9876/remote`.
2. **Open that URL in a browser on your laptop or phone** (same Wi-Fi). If the banner is gone, find your TV's IP in *Settings → Network* and try ports shown on the banner.
3. Use your keyboard (`↑ ↓ ← →`, `Enter`, `Esc`, `Space`, `H`, `M`) or the on-screen buttons to drive the TV — navigation, playback, volume, and the **Credentials Sender** to paste Xtream login details directly into the TV app.

> The remote page is served by the app's built-in local proxy server — no extra app or pairing needed.

---

## 📦 Releases

Pre-built binaries are available under [GitHub Releases](../../releases):
- **Android TV APK**: `Alborz-IPTV-v2.0.0-android-tv.apk` (Install via Downloader app or ADB)
- **macOS Apple Silicon**: `Alborz-IPTV-macos-arm64-v2.0.0.dmg`
- **Windows Portable (x64)**: `Alborz-IPTV-v2.0.0-win32-x64.zip` (unsigned — right-click → Open on first launch)

> Tip: to sideload the APK straight onto your TV, run `node tv-install/server.js` from the repo root and open `http://<your-mac-ip>:8000` in the TV's browser.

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

# Build + package the macOS arm64 DMG
npm run dmg:mac

# Or just package (unpacked .app bundles, arm64 & x64)
npm run pack:mac

# Build Windows x64 package
npm run pack:win
```

