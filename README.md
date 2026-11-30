# Doory Offline

A 100% offline, open-source, cross-platform graphic design editor built on [Doory](https://github.com/shaongitbd/doory) and packaged as a native app for **macOS, Windows, Linux, Android, and iOS** using **Tauri v2**.

Distributed exclusively on GitHub — no accounts, no cloud lock-in, no subscriptions, and no telemetry.

## Features

- **100% Offline-First**: Every project, brand kit, version snapshot, and design note stays locally on your device in IndexedDB, with `.doory` file backup and restore.
- **Offline AI Background Removal**: Bundled `U²-Net (small)` (`u2netp.onnx`, Apache-2.0) running locally via ONNX Runtime Web — no API keys or internet required.
- **572 Bundled Vector Elements**: 12 CC0 SVG packs (shapes, lines, frames, masks, arrows, badges, bubbles, charts, dividers, doodles, lettering, patterns, promo stickers, and social/UI icons) plus 13 canvas size preset groups.
- **Typography**: Bundled variable fonts (`Inter`, `Plus Jakarta Sans`, `Nunito`, `Fraunces`, `Caveat`), local system fonts, and custom `.ttf` / `.otf` / `.woff` / `.woff2` uploads.
- **Multi-Format Client-Side Exports**: Export designs to PNG, JPG, SVG, PDF, MP4, WebM, and GIF using native system Save dialogs.
- **Dark & Light Themes**: Follows your OS theme automatically with a manual switcher in the home screen and editor top bar.
- **Built-In GitHub Updater**: Checks [GitHub Releases](https://github.com/abzgif/doory-offline/releases) on startup, downloads the matching installer with live progress, and launches the native installer directly on desktop (or opens the direct APK download on Android).

## Download

All official builds are published exclusively on [GitHub Releases](https://github.com/abzgif/doory-offline/releases/latest):

| Platform | Package | Notes |
| --- | --- | --- |
| **macOS** (Apple Silicon & Intel) | Universal `.dmg` | Native `universal-apple-darwin` build |
| **Windows** (x64) | `-setup.exe` / `.msi` | Requires WebView2 (preinstalled on Windows 10/11) |
| **Linux** (x64) | `.AppImage` / `.deb` | Portable AppImage or Debian/Ubuntu package |
| **Android** (arm64) | `.apk` | Direct APK install; supports `.doory` export/import |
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
5. **Reporting bugs**: Please include your OS/device, app version, and clear reproduction steps in a [GitHub Issue](https://github.com/abzgif/doory-offline/issues).

## More Projects

Maintained by [Abuzar Gifary](https://github.com/abzgif) — explore more projects at [bytegif.com](https://bytegif.com).

## License & Attribution

Doory Offline is licensed under the **Attribution Assurance License (AAL)** (`LICENSE` and `NOTICE` are preserved in this repository).

Required upstream credit: **Doory** by **Siam**, creator and maintainer of Doory — [https://github.com/shaongitbd/doory](https://github.com/shaongitbd/doory).
