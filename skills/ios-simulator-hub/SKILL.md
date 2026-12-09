---
name: ios-simulator-hub
description: >-
  Open the iOS Simulator sidecar pane inside Antigravity and inspect annotated
  screenshots or recordings captured from the iOS Simulator plugin. Use when
  the user asks to open/show the iOS Simulator pane or wants the agent to
  review an annotated simulator screenshot or screen recording.
---

# iOS Simulator Hub

This plugin runs a local macOS sidecar that mirrors and controls iOS Simulators inside Antigravity's auxiliary side pane at up to **120 FPS** with authentic Apple Xcode hardware bezels, real-time `dtuhidd` / IndigoHID touch & multi-touch gestures, transparent bezeled video recording, and a built-in **Annotate** tool.

## Opening the side pane

When the user asks to open or view the iOS Simulator inside Antigravity, offer this one-click pill to toggle the pane directly:

[iOS Simulator](sidecar://ios-simulator/ios-simulator/)

## Reviewing annotated screenshots & recordings

Whenever the user annotates a simulator screen or shares a recording path:

- **Copy for chat (`⌘V`)** copies the annotated PNG straight to the macOS clipboard with zero disk accumulation so the user can paste it directly into the chat composer.
- **Send now** saves to the ephemeral temp path (`/var/folders/.../ios-sim-annotate-latest.png` or `$TMPDIR/ios-sim-annotate-latest.png`) and sends a message referencing that file.
- **Copy Path for Chat** / **Save to Desktop & Copy Path** on a screen recording copies the `.mov`/`.mp4` file path so the user can reference it in chat.

When a message references an annotated simulator screenshot or recording path, or when the user asks to review their annotation:

1. Immediately call `read_file` on the referenced PNG/video path to visually inspect every arrow, highlight box, freehand stroke, text label, and numbered callout pin.
2. Address each marked issue directly against the active codebase.
3. If the user asks to verify fixes on the simulator, open the sidecar pane or use `xcrun simctl` / AXe to validate directly on the running simulator without taking over the macOS desktop screen.
