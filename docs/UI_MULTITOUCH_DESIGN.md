# UI Alignment & Multitouch Input Design

## Overview
This document defines the adaptive DOM/CSS layout and unified multitouch input model for **Warlock Platform Arena** (`2.5d-and-BYOND-Smash-Brawl-and-Warlocks`), designed to stay responsive inside narrow AI Studio split-preview panes, desktop browsers, and touch devices.

## 1. Viewport & Scroll Isolation Contract
To prevent inner drags or tab scrolling from accidentally pulling the outer AI Studio host page:

- **Root Shell (`src/App.tsx`)**: Uses `h-dvh flex flex-col overflow-hidden` so the 57px header remains pinned while the workspace owns its own scroll area.
- **Top Navigation (`<nav>`)**: Uses `flex-1 min-w-0 overflow-x-auto touch-pan-x overscroll-x-contain no-scrollbar` so all 5 workspace tabs slide horizontally on narrow viewports without clipping or wrapping.
- **Main Content (`<main>`)**: Uses `flex-1 min-h-0 overflow-auto overscroll-contain touch-pan-y` to contain vertical scroll momentum inside the active view.

## 2. Per-`div` `touch-action` Rules
| Surface | CSS `touch-action` | Purpose |
| --- | --- | --- |
| Arena `<canvas>` | `touch-none` (`none`) | JS owns all single- and multi-finger gestures. |
| Header `<nav>` strip | `touch-pan-x` | Smooth horizontal tab sliding on mobile/split panes. |
| Range sliders (`.instrument-slider`) | `pan-x` + `min-height: 28px` | Horizontal scrubbing without accidental vertical page scroll. |
| Scrollable panels (`<main>`) | `touch-pan-y` + `overscroll-contain` | Vertical scrolling contained inside the panel. |

## 3. Unified Pointer Events → Zero-GC NKRO Bridge
`src/components/WarlockArenaView.tsx` tracks active pointers via a `Map<number, { startX, startY, curX, curY }>` using `setPointerCapture` / `releasePointerCapture`:

- **1 active pointer (during `PLAYING`)**: Virtual directional pad driving `NKRO_BITS.P1_UP`, `P1_DOWN`, `P1_LEFT`, `P1_RIGHT` through `nkroRef.current.setBit(...)` with a `16px` deadzone.
- **2+ active pointers**: Clears movement bits and smoothly orbits the isometric camera:
  - Horizontal centroid delta → `cameraAngleDeg` (`+0.45 deg/px`, wrapped `0–360°`).
  - Vertical centroid delta → `cameraPitchDeg` (`-0.35 deg/px`, clamped `15°–75°`).
- **Pointer release / cancel**: Releases capture, clears the pointer from the map, and resets movement bits when zero pointers remain.

## 4. Future Enhancements (Next Milestones)
- Optional pinch-distance delta to control camera zoom / FOV.
- On-screen translucent virtual joystick anchor rendered at `startX, startY` while a single touch is active.
- Dedicated tap zones or floating action buttons for Jump and the 4 Warlock spells on touch-only viewports.
- Pull in any historical design notes from Google Drive once the `gdrive` plugin is connected.
