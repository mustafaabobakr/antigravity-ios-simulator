<p align="center">
  <img src="assets/logo.svg" alt="iOS Simulator logo" width="88" height="88" />
</p>

<h1 align="center">iOS Simulator for Antigravity</h1>

<p align="center">
  Mirror, interact with, record, and annotate macOS iOS Simulators at up to <strong>120 FPS</strong> directly inside Antigravity's auxiliary side pane — with authentic Apple Xcode device bezels, native <code>dtuhidd</code> touch &amp; multi-touch, transparent bezeled video recording, and persistent cross-chat state.
</p>

<p align="center">
  <img alt="Platform: macOS" src="https://img.shields.io/badge/platform-macOS-000000?logo=apple&logoColor=white" />
  <img alt="Node.js 20+" src="https://img.shields.io/badge/node-20%2B-339933?logo=node.js&logoColor=white" />
  <img alt="Zero npm dependencies" src="https://img.shields.io/badge/dependencies-0-0a84ff" />
  <img alt="License: MIT" src="https://img.shields.io/badge/license-MIT-blue" />
</p>

---



https://github.com/user-attachments/assets/942fab7b-6bae-4586-9e63-c276d238f3fe





## Features

### 1. Live 120 FPS Mirroring & Authentic Apple Hardware Bezels
Streams raw simulator frames directly from CoreSimulator via Metal `IOSurface` (`sim-bridge.swift`) at up to **120 FPS ProMotion** with zero desktop screen takeover and 100% offline local operation. Official Xcode `.simdevicetype` chrome artwork and masks (`chrome-render.swift`) wrap each simulator with interactive hardware side buttons (Volume Up/Down, Action/Siri, Power/Lock, Home).

- **Native Touch & Multi-Touch (`<1ms` latency):** Uses Apple's private `dtuhidd` XPC digitizer transport on iOS 26/27+ (with automatic IndigoHID fallback on iOS 18–25). Click to tap, hold to long-press, drag to swipe, scroll wheel to scroll, and **Option + drag** for two-finger pinch/zoom.
- **Multi-Simulator Tabs:** Clean, minimal top tab bar (`Home`, open simulator tabs with close buttons, and `+` quick-picker) with shared state synced live across every Antigravity chat session.
- **Zero-Flash Opening:** The floating controls dock stays mounted in a disabled low-opacity state (`pointer-events: none`) while booting or connecting, transitioning smoothly to interactive as soon as the first frame renders.

<p align="center">
  <img src=".github/screenshots/02-live-simulator.png" alt="Live 120 FPS iPhone 17 mirroring with Apple bezel and floating pill dock" width="380" />
</p>

---

### 2. Multi-Simulator Device Manager & One-Click Service Recovery
Browse all available Xcode iOS Simulators grouped stably by **iOS Runtime** (`iOS 27.2`, `iOS 26.5`, `iOS 18.6`) — or sort by Availability, Recent, Name, or Platform.

- **Zero Layout Shift & In-Place Updates:** Cards stay pinned in place across `Booted` / `Stopping…` / `Shutdown` transitions without removing or re-adding rows; list membership only refreshes when you explicitly click **Refresh** beside **Repair Services**.
- **Non-Blocking Detached Lifecycle Jobs:** Boot or stop multiple simulators back-to-back without interrupting active streams or switching chats — background jobs continue running on the shared sidecar even if you open a new conversation.
- **Repair Services (`CoreDeviceService` Recovery):** Built-in one-click recovery restarts macOS `CoreDeviceService` and resets the `simctl` circuit breaker if Xcode simulator services freeze after sleep or updates.

<p align="center">
  <img src=".github/screenshots/01-devices-list.png" alt="iOS Simulators list grouped stably by iOS version with Repair Services, Refresh, and Sort controls" width="380" />
</p>

---

### 3. Floating Controls Dock & Hover Popovers
A sleek centered pill dock gives instant access to simulator actions without cluttering the stage:

- **Home** `|` **Annotate** · **Framed Screenshot (`Shot`)** (tightly cropped to the Apple bezel with zero outer padding, saved directly to Desktop & copied to clipboard) · **Record Video** `|` **On-Screen Keyboard Toggle** (defaults ON, with switch + troubleshooting **Repair Services** button in popover) · **Light / Dark Appearance** switcher · **Shake Gesture** (for React Native / Expo dev menus) · **Open URL / Deep Link** `|` **Lock / Wake** · **Open Native Simulator**.
- **Always-On Keyboard Passthrough:** Type directly into the active simulator when focused (`Enter`, `Backspace`, `Tab`, `Escape`, Arrow keys, and `⌘V` to paste clipboard text).

<p align="center">
  <img src=".github/screenshots/03-controls-popover.png" alt="Floating controls dock with On-Screen Keyboard toggle switch and Repair Services popover" width="380" />
</p>

---

### 4. Built-In Annotate Tool for the Agent
Capture a crisp, full-resolution screenshot into an in-pane annotation canvas to visually pinpoint UI bugs for your Antigravity agent:

- **Tools:** Hand / Move & Delete (`H`/`V`), Freehand Pen (`P`, default), Arrow (`A`), Highlight Box (`R`), Numbered Callout Pins (`N`), Text Labels (`T`), 5 high-contrast colors, Undo (`⌘Z`), and Redo (`⌘⇧Z`).
- **Move & Delete Individual Shapes:** Select any drawn shape with the Hand tool to reposition it or delete it with its corner `×` handle.
- **Zero-Clutter Sharing:** **Copy for chat (`⌘V`)** places the annotated PNG directly on your clipboard (zero disk accumulation) so you can paste it into the chat composer without sending immediately, or click **Send now** to deliver it directly to the active conversation.

<p align="center">
  <img src=".github/screenshots/04-annotate-tool.png" alt="Annotate overlay with highlight box, arrow, numbered callout pin, and Copy for chat action" width="380" />
</p>

---

### 5. Transparent 120 FPS Bezeled Video Recording & Floating Preview HUD
Record ultra-smooth simulator videos composited on the GPU (`AVAssetWriter` + VideoToolbox) with Apple's official hardware bezel tightly cropped to zero outer padding:

- **Alpha-Transparent Output by Default:** Exports **HEVC with Alpha (`.mov`)** with a transparent background (also supports studio **ProRes 4444 `.mov`** and universal **H.264 `.mp4`**).
- **Touch Attention Mode & Multi-Touch Indicators:** Records clean tap ripples, drag rings, and two-finger pinch indicators directly into the video frames (enabled by default).
- **Live Elapsed Timer & macOS-Style Floating Preview Card:** Displays a persistent recording timer above the record button and opens a floating bottom-right preview card on stop with quick actions: **Save to Desktop**, **Save to Desktop & Copy Path**, **Save to Documents**, **Copy Path for Chat**, **Open in QuickTime Player**, **Show in Finder**, and **Delete**.

<p align="center">
  <img src=".github/screenshots/05-recording-preview.png" alt="Bezeled video recording floating preview HUD with Save to Desktop, Copy Path for Chat, and Delete menu" width="380" />
</p>

---

### 6. Display & Video Recording Settings with Calibrated File-Size Estimator
Click the bottom-right Settings gear to configure streaming and recording quality in a tabbed modal (synced across all chats):

- **Display Tab:** Choose live interactive stream frame rate (`120 fps ProMotion`, `60 fps Smooth`, `30 fps Balanced`, or `15 fps Low CPU`).
- **Video Recording Tab:** Toggle Transparent Background, Apple Device Bezel, and Touch Attention & Multi-Touch Indicators; pick Resolution (`Max` 1:1 native Retina down to `720p`), Frame Rate (`120` / `60` / `30` / `24 fps`), Codec (`HEVC Alpha` / `ProRes 4444` / `H.264`), and Quality — with a live **calibrated `~MB/min` & `~MB/10s` estimator** on every choice.

<table>
  <tr>
    <td align="center">
      <img src=".github/screenshots/06-settings-display.png" alt="Settings modal Display tab with 120 FPS ProMotion selector" width="340" /><br />
      <sub><strong>Display Settings</strong> — Live ProMotion frame rate</sub>
    </td>
    <td align="center">
      <img src=".github/screenshots/07-settings-recording.png" alt="Settings modal Video Recording tab with transparent alpha, touch indicators, and calibrated file-size estimates" width="340" /><br />
      <sub><strong>Video Recording Settings</strong> — Transparent 120 FPS &amp; size estimates</sub>
    </td>
  </tr>
</table>

---

## Requirements

- **macOS** with **Xcode** (or Xcode Command Line Tools) providing `xcrun simctl` and `swiftc`
- **Node.js 20+** (zero npm dependencies)
- **Optional fallback CLI:** [AXe CLI](https://github.com/cameroncooke/axe) (`brew install cameroncooke/axe/axe`) for text typing and fallback display metrics

> **Automatic Native Compilation:** On first launch (including read-only Marketplace installs), the sidecar automatically compiles `sim-bridge.swift` and `chrome-render.swift` for your Mac's CPU architecture (`arm64` / `x86_64`) into `~/.gemini/antigravity/sidecar_data/ios-simulator/ios-simulator/bin/`, cached by source SHA-256. If `swiftc` is unavailable, it gracefully degrades to AXe + CSS bezels.

---

## Installation

### Option 1: Install from GitHub via Antigravity CLI

```bash
agy plugin install https://github.com/mustafaabobakr/antigravity-ios-simulator
```

### Option 2: Install locally (for development)

```bash
git clone https://github.com/mustafaabobakr/antigravity-ios-simulator.git
ln -s "$(pwd)/antigravity-ios-simulator" ~/.gemini/config/plugins/ios-simulator
```

Enable the **iOS Simulator** sidecar in Antigravity, then open it from the side pane or ask the agent:
> *"Open the iOS Simulator side pane"*

---

## Architecture & Resilience

```text
ios-simulator/
├── plugin.json                              # Antigravity Plugin manifest (v1 schema)
├── assets/logo.svg                          # 1:1 Apple bezel icon (Light & Dark ready)
├── skills/ios-simulator-hub/SKILL.md        # Agent skill for opening pane & reviewing annotations
└── sidecars/ios-simulator/
    ├── sidecar.json                         # Antigravity auxiliary side-pane definition
    ├── server.mjs                           # Thin HTTP server, static assets & auto-reload
    ├── lib/
    │   ├── config.mjs                       # Paths, native helper warmup & live-reload registry
    │   ├── errors.mjs                       # Typed AppError hierarchy & ErrorCollector
    │   ├── resilience.mjs                   # Result (Ok/Err), CircuitBreaker, retryAsync & withFallback
    │   ├── native-build.mjs                 # On-demand per-arch Swift compiler (read-only safe)
    │   ├── state.mjs                        # Cross-chat persistent shared state (ui-state.json)
    │   ├── simulators.mjs                   # simctl discovery, chrome cache & detached job runners
    │   ├── stream-hub.mjs                   # Native Metal/dtuhidd stream & recording hub
    │   ├── axe-session.mjs                  # Persistent `axe serve` session manager
    │   ├── utils.mjs                        # Process exec, validation, clipboard & file helpers
    │   └── routes/                          # Modular REST routes (devices, input, recording, annotations)
    ├── native/
    │   ├── sim-bridge.swift                 # Metal IOSurface 120 FPS stream, dtuhidd HID, VideoToolbox alpha recorder
    │   └── chrome-render.swift              # Official Xcode .simdevicetype bezel & mask extractor
    ├── public/                              # Zero-dependency sidecar Web UI
    └── tests/                               # Built-in `node --test` unit test suite
```

### Error Handling & Reliability
- **Typed Error Hierarchy (`lib/errors.mjs`):** Distinct `ValidationError` (400), `UnauthorizedError` (401), `NotFoundError` (404), `ConflictError` (409), `ExternalToolError` (502/504), `ServiceUnavailableError` (503), and `TimeoutError` (504) with actionable `hint` guidance surfaced in UI toasts.
- **Circuit Breaker & Retry (`lib/resilience.mjs`):** Protects `xcrun simctl` calls against wedged macOS `CoreDeviceService` daemons, retries transient XPC/timeout failures with automatic `CoreDeviceService` recovery, and degrades gracefully across native/AXe/CSS layers.
- **Persistent Cross-Chat State (`lib/state.mjs`):** Single server-owned state (`ui-state.json` + monotonic `stateVersion`) keeps open tabs, active jobs, recordings, preview cards, and settings identical across all Antigravity chats and prevents chat switching from interrupting running operations.

---

## Development & Testing

```bash
# Run unit tests
node --test sidecars/ios-simulator/tests/*.test.mjs

# Syntax-check all server and client JS files
node --check sidecars/ios-simulator/server.mjs
for f in sidecars/ios-simulator/lib/*.mjs sidecars/ios-simulator/lib/routes/*.mjs sidecars/ios-simulator/public/*.js; do
  node --check "$f"
done

# Validate Antigravity plugin manifest (requires `agy` CLI)
agy plugin validate --strict .
```

## License

[MIT](LICENSE) © 2026 Mostafa Abobakr
