# wraith-cursor

> **Authorized use only.** This module is part of [Wraith](https://github.com/tilmana/wraith), an educational security research tool. Do not use against systems without explicit permission. See the [LICENSE](../../LICENSE) for details.

Mouse and click tracker module for Wraith.

## What it does

- Captures `mousemove` and `pointerdown` events from the hooked page
- Collects initial screen and viewport dimensions for heatmap calibration
- Tracks left, middle, and right clicks with rounded coordinates
- Detects drag paths via `e.buttons` bitmask on mousemove

## UI

- **Panel**: live click count and last cursor position
- **View**: interactive heatmap with zoom, auto-scale, path/drag overlays, click markers (color-coded by button), full session replay with rAF-driven playback (~60 fps), click filter toggles, and CSV/JSON export

## Capture

| Type | ID / Event | Persist | Description |
|------|------------|---------|-------------|
| init | `screen` | yes | `innerWidth`, `innerHeight`, `screen.width`, `screen.height`, `devicePixelRatio` |
| event | `mousemove` | yes | `x`, `y` (rounded), `buttons` bitmask, `t` timestamp — throttled to 50 ms |
| event | `pointerdown` | yes | `x`, `y` (rounded), `button` (0=left, 1=middle, 2=right), `t` timestamp |

## Commands

None.

## Screenshots

See [demo screenshots](https://github.com/tilmana/wraith#cursor-screenshots) in the main Wraith repo.

## Install

Clone or copy this directory into the Wraith `modules/` folder, run `pnpm install`, and restart the dev server. The framework discovers modules automatically.
