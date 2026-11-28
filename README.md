# Doory Offline — Cross-Platform Build Guide

Doory Offline ([github.com/abzgif/doory-offline](https://github.com/abzgif/doory-offline)) packages [Doory](https://github.com/shaongitbd/doory) as a 100% local, zero-server desktop and mobile application using **Tauri v2** (macOS, Windows, Linux, Android, and iOS).

## What’s Bundled Offline

- **12 Vector Element Packs (572 SVGs)** (shapes, lines, frames, masks, arrows, badges, bubbles, charts, dividers, doodles, lettering, patterns, promo stickers, social/UI icons) in `frontend/public/media/elements/`
- **112 CC0 Audio Tracks** (24 music loops + 88 sound effects) in `frontend/public/media/audio/`
- **13 Size Preset Groups** in `frontend/public/offline-data/size-presets.json`
- **Bundled Variable Fonts + System Fonts + Custom Font Uploads** (`Inter`, `Plus Jakarta Sans`, `Nunito`, `Fraunces`, `Caveat`, system fonts, plus local `.ttf`/`.otf`/`.woff`/`.woff2` uploads)
- **Full Local Features**: Brand kits, version history, design notes/comments, local video clips, IndexedDB persistence, `.doory` project backup/restore, client-side exports (PNG, JPG, SVG, PDF, MP4, WebM, GIF) with native Save dialogs, and a GitHub Releases update checker on desktop.

Cloud-only features (accounts, sign-in, cloud sync, real-time co-editing, share links, stock photo/audio APIs, MCP) are cleanly disabled.

## Prerequisites

1. **Node.js** (20+) and **npm**
2. **Rust & Cargo** (`https://rustup.rs`)
3. **Platform toolchains**:
   - **macOS**: Xcode Command Line Tools (`xcode-select --install`)
   - **Windows**: WebView2 + Visual Studio C++ Build Tools
   - **Linux**: `libwebkit2gtk-4.1-dev`, `libgtk-3-dev`, `libayatana-appindicator3-dev`, `librsvg2-dev`
   - **Android**: Android Studio + SDK + NDK (`ANDROID_HOME` and `NDK_HOME` set) + Rust Android targets (`rustup target add aarch64-linux-android armv7-linux-androideabi i686-linux-android x86_64-linux-android`)
   - **iOS** (macOS only): Full Xcode + CocoaPods + Rust iOS targets (`rustup target add aarch64-apple-ios x86_64-apple-ios aarch64-apple-ios-sim`)

## Build Commands

All commands run from `frontend/`:

```bash
cd frontend
```

### Regenerate offline assets (if needed)
```bash
npm run offline:assets
```

### Desktop (macOS, Windows, Linux)
```bash
# Run in development mode
npm run tauri:dev

# Build native release installer (.dmg / .app on macOS, .msi / .exe on Windows, .AppImage / .deb on Linux)
npm run tauri:build
```

### Android (APK / AAB)
```bash
# Initialize the Android project once
npm run tauri:android:init

# Build release APK / AAB
npm run tauri:android:build
```

### iOS (IPA — macOS with Xcode required)
```bash
# Initialize the iOS project once
npm run tauri:ios:init

# Build release IPA
npm run tauri:ios:build
```

## License & Attribution

Doory is licensed under the **Attribution Assurance License** (`LICENSE` and `NOTICE` are preserved in this repository). The required credit — *Doory by Siam, creator and maintainer of Doory, https://github.com/shaongitbd/doory* — remains displayed in the running application.
