<div align="center">

<img src="frontend/src-tauri/icons/icon.png" width="128" alt="Doory Offline Logo" />

# Doory Offline

**A 100% offline, open-source, cross-platform graphic design editor for macOS, Windows, Linux, Android, and iOS.**

<a href="https://bytegif.com"><img src="https://img.shields.io/badge/More%20Projects-bytegif.com-18181b?style=flat&logo=googlechrome&logoColor=white" alt="More Projects" /></a>
<a href="https://github.com/abzgif/doory-offline/releases/latest"><img src="https://img.shields.io/github/v/release/abzgif/doory-offline?label=Latest%20Release&color=22c55e" alt="Latest Release" /></a>
<a href="LICENSE"><img src="https://img.shields.io/badge/License-AAL-3b82f6" alt="License" /></a>
<a href="https://tauri.app"><img src="https://img.shields.io/badge/Tauri-v2-24C8DB?logo=tauri&logoColor=white" alt="Tauri v2" /></a>
<a href="https://react.dev"><img src="https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black" alt="React 19" /></a>
<a href="#download"><img src="https://img.shields.io/badge/Platforms-macOS%20%7C%20Windows%20%7C%20Linux%20%7C%20Android%20%7C%20iOS-22c55e" alt="Platforms" /></a>

</div>

**Doory Offline** is a completely offline, native desktop and mobile graphic design editor forked from [Doory](https://github.com/shaongitbd/doory) and packaged with **Tauri v2**. Every design, brand kit, font, vector pack, and AI model runs locally on your device — no accounts, no Django/PostgreSQL server, no cloud lock-in, no subscriptions, and no telemetry.

Distributed exclusively on GitHub: [https://github.com/abzgif/doory-offline](https://github.com/abzgif/doory-offline)

## Screenshots

| Home Workspace | 1,615+ Canvas Presets |
| :---: | :---: |
| <img src="screenshots/doory-offline-screenshot-1.webp" alt="Home Workspace" width="100%" /> | <img src="screenshots/doory-offline-screenshot-2.webp" alt="Create Design Presets" width="100%" /> |

| Clean Offline Editor | AI Tools & Multi-Format Export |
| :---: | :---: |
| <img src="screenshots/doory-offline-screenshot-3.webp" alt="Offline Design Editor" width="100%" /> | <img src="screenshots/doory-offline-screenshot-4.webp" alt="AI Tools and Export Menu" width="100%" /> |

## Online Doory vs. Doory Offline

Doory Offline keeps the full client-side design canvas from [shaongitbd/doory](https://github.com/shaongitbd/doory), removes all server and account dependencies, and adds native desktop/mobile capabilities and local AI tools:

| Capability | Online Doory (Upstream) | Doory Offline (This Fork) |
| --- | --- | --- |
| **Deployment** | Web app requiring Django + PostgreSQL + Redis backend | Standalone native app (macOS, Windows, Linux, Android, iOS) |
| **Accounts & Cloud Sync** | Required for saved designs, brand kits, comments, and history | **100% local** in IndexedDB + `.doory` project backup & restore |
| **AI Background Removal** | Optional server or user-configured model | **Bundled offline** (`u2netp.onnx`, 4.4 MB) ready out of the box |
| **Image Upscaling** | Pure mathematical Lanczos-3 resampling | **Bundled Real-ESRGAN AI** (`realesr-general-x4v3.onnx`, 4.6 MB) |
| **Color Picker & Eyedropper** | Chromium-only `window.EyeDropper` inside Custom sub-view | **Direct `#HEX` bar + cross-platform 11×11 loupe eyedropper** on every color popover |
| **Dark & Light Theme** | Light-first web theme | **Native Dark / Light / System switcher** synced with Android system bars |
| **Updates** | Web deployment | **Built-in GitHub Releases updater** with live progress & macOS auto-installer |
| **Cloud Collaboration / Stock APIs** | Live co-editing, share links, stock photo/audio APIs | Intentionally removed to guarantee zero-network privacy |

## Extra Features Added in Doory Offline

- **Bundled Local AI Super-Resolution (`Real-ESRGAN General x4v3`)**: Runs `realesr-general-x4v3.onnx` (4.6 MB) locally via WebAssembly in overlapping `128 × 128` tiles with live per-tile progress, alpha-channel preservation, and 2× / 4× output — visibly sharpening blurry photos and removing JPEG compression artifacts offline.
- **Bundled Local AI Background Removal (`U²-Net small`)**: Ships `u2netp.onnx` (4.4 MB, Apache-2.0) pre-bundled so one-click background removal works immediately with zero downloads or API keys.
- **Direct `#HEX` Input & Cross-Platform Magnifier Eyedropper**: Every toolbar color popover (fill, text, border, background) includes an instant `#HEX` input field and a custom **11×11 zoomed pixel loupe eyedropper** that works on macOS, Windows, Linux, Android, iOS, Safari, Firefox, and Chrome.
- **Built-In GitHub Updater & Auto-Installer**: Silently checks [GitHub Releases](https://github.com/abzgif/doory-offline/releases) on launch, streams the platform-matched installer with live progress, auto-replaces and relaunches the `.app` on macOS, launches the installer on Windows/Linux, and hands the direct APK link to Android.
- **Native Dark / Light Mode**: Neutral zinc/black/white dark palette with automatic OS detection, manual toggle in the home screen and editor top bar, and live Android status/navigation bar syncing.
- **Smooth Mobile Touch & Pinch-to-Zoom**: GPU-accelerated two-finger pinch-to-zoom on canvas (`translate3d` / `scale` preview committed on release), zero 300ms tap delay, and native Android `.doory` file export/import via Storage Access Framework.
- **572 Bundled Vector Elements & 1,615+ Canvas Presets**: 12 CC0 SVG packs, 13 canvas preset categories, bundled variable fonts (`Inter`, `Plus Jakarta Sans`, `Nunito`, `Fraunces`, `Caveat`), system fonts, custom `.ttf`/`.otf`/`.woff`/`.woff2` uploads, and client-side PNG, JPG, SVG, PDF, MP4, WebM, and GIF exports.

## Download

All official builds are published exclusively on [GitHub Releases](https://github.com/abzgif/doory-offline/releases/latest):

| Platform | Package | Notes |
| --- | --- | --- |
| **macOS** (Apple Silicon & Intel) | Universal `.dmg` | Native `universal-apple-darwin` build; in-app updates auto-install |
| **Windows** (x64) | `-setup.exe` / `.msi` | Requires WebView2 (preinstalled on Windows 10/11) |
| **Linux** (x64) | `.AppImage` / `.deb` | Portable AppImage or Debian/Ubuntu package |
| **Android** (arm64) | Signed `.apk` | Persistently signed for smooth in-place updates; full `.doory` export/import |
| **iOS** (arm64) | Unsigned `.ipa` | Sideload via Xcode, AltStore, or SideStore |

## Build from Source

### Prerequisites

1. **Node.js 20+** and **npm**
2. **Rust & Cargo** ([rustup.rs](https://rustup.rs))
3. **Platform toolchains**:
   - **macOS**: Xcode Command Line Tools (`xcode-select --install`)
   - **Windows**: WebView2 + Visual Studio C++ Build Tools
   - **Linux**: `libwebkit2gtk-4.1-dev`, `libgtk-3-dev`, `libayatana-appindicator3-dev`, `librsvg2-dev`, `patchelf`
   - **Android**: Android SDK (API 36), NDK (`27.2.12479018`), `ANDROID_HOME` & `NDK_HOME`, plus `rustup target add aarch64-linux-android`
   - **iOS** (macOS only): Full Xcode, CocoaPods, `xcodegen`, plus `rustup target add aarch64-apple-ios`

### Commands

All commands run from `frontend/`:

```bash
cd frontend
npm install
```

**Desktop (macOS, Windows, Linux)**

```bash
npm run tauri:dev
npm run tauri:build
```

**Android (arm64 APK)**

```bash
npm run tauri:android:init
npm run tauri:android:build
```

**iOS (IPA — macOS with Xcode required)**

```bash
npm run tauri:ios:init
npm run tauri:ios:build
```

## Contributing

Contributions, bug reports, and platform fixes are welcome.

1. **Fork** this repository and create a feature or fix branch from `main`.
2. **Keep changes offline-first**: Avoid introducing cloud dependencies, remote trackers, or heavy runtime bloat.
3. **Verify before opening a PR**:
   ```bash
   cd frontend
   npm run typecheck
   npm run build
   ```
4. **Open a Pull Request** describing what changed, why it helps, and which platforms you tested on (macOS, Windows, Linux, Android, or iOS).
5. **Reporting bugs**: Include your OS/device, app version, and clear reproduction steps in a [GitHub Issue](https://github.com/abzgif/doory-offline/issues).

## More Projects

Maintained by [Abuzar Gifary](https://github.com/abzgif) — explore more free, privacy-first apps at [bytegif.com](https://bytegif.com).

## License & Attribution

Doory Offline is licensed under the **Attribution Assurance License (AAL)** (`LICENSE` and `NOTICE` are preserved in this repository).

Required upstream credit: **Doory** by **Siam**, creator and maintainer of Doory — [https://github.com/shaongitbd/doory](https://github.com/shaongitbd/doory).
