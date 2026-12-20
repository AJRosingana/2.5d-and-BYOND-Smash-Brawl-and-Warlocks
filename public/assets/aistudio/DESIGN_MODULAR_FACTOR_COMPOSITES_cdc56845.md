<!-- @version 0.4.1 -->
# Design Architecture: Modular Factor Composites & Diagonal Efficiency Swaps (`⟐↻⚡ → ∿◬▦`)

**Purpose:** Prevent ad-hoc duplication across prototypes by defining **orthogonal, hot-swappable factor composites**—so any game, simulator, or telemetry tool in `pixel-xl-suite` composes from the same 5 thin interfaces and swaps diagonally along efficiency/stochastic ceilings without rewriting core modules.

---

## 1. The 5 Orthogonal Factor Axes (No Duplicated Monoliths)

Every interactive app in the ecosystem decomposes into 5 independent factor interfaces:

| Axis | Contract Interface | Current Implementations | Diagonal Swap Trigger (Efficiency / Stochastics) |
| --- | --- | --- | --- |
| **F1. Spatial Kernel** | `canTraverse(x,y,dir,airZ)`, `onExit`, `onEnter`, `onBumped`, `onClimb`, `onLandedOn` | `DiscreteTile25D` (N/E/S/W bitmask + `zHeight`), `ChunkPlatter12x12` (Diablo II off-screen), `Grid80x24` (NetHack TTY) | Swap to `DiscreteTile25D` whenever sub-pixel collision wastes > 5% frame budget; swap to `ChunkPlatter12x12` when world exceeds single viewport. |
| **F2. Decision & Pacing** | `evaluate(state, surroundings) -> Action`, `tickCharge()` | `Autocast2to3Gambit` (retains 2 charges), `TenKeyTicTacToe` (numpad 1–9 + 4-quadrant Locus/Logos/Mood/Intention), `L4D2Director` (`BUILD_UP`/`PEAK_SWARM`/`RELAX`) | Swap to `Autocast2to3Gambit` for low-CPU NPCs; promote to `L4D2Director` only on regional chunk transitions or intensity spikes. |
| **F3. Input & Haptics** | `setBit(bit, down)`, `isDown(bit)`, `vibrate(ms)` | `ZeroGCNKROBridge` (128-bit `Uint32Array` + touch hold), `TTYRawStdin` (termios non-blocking), `EvdevJoyCon` (planned Linux raw HID) | Swap transparently between browser `ZeroGCNKROBridge`, Pixel XL Terminal `TTYRawStdin`, and raw `evdev` without touching game logic. |
| **F4. Transport & Persistence** | `emitDelta(packet)`, `onDelta(cb)`, `snapshot()` | `MachinaBinaryCRC16` (UDP / SPSC `mmap` ring), `PureCPFSKModem` (4-FSK 4800/9600 bps), `HTTP_SSE` (`:8088`/`:8765`), `BroadcastChannel` (`nexus_state_bus`) | Swap diagonally from `HTTP_SSE` → `UDP-CRC16` under high latency, or → `PureCPFSKModem` when only an audio/Ventrilo carrier is available. |
| **F5. Optical / Render Surface** | `render(snapshot, viewRot)` | `ANSITTYRenderer` (80×24 text), `Canvas2DIsoRenderer` (O(1) compass-warped shadow/tree alpha), `ThreeJSFlatPortal` (single-pass `CanvasTexture`, 1 draw call) | Auto-downgrade from `ThreeJSFlatPortal` → `Canvas2DIsoRenderer` → `ANSITTYRenderer` if frame allocation crosses the **90% Compute Governor** ceiling. |

---

## 2. Multi-Example Factor Composites Matrix

Instead of separate bespoke engines, each existing prototype is simply a **named composite tuple** `(F1, F2, F3, F4, F5)`:

| Composite Name | F1 Spatial | F2 Decision | F3 Input | F4 Transport | F5 Render |
| --- | --- | --- | --- | --- | --- |
| **Snake Pong Portal** | `Grid80x24` | `AutoAI / Manual` | `ZeroGCNKROBridge` + `TTYRawStdin` | `MachinaBinaryCRC16` + `HTTP_SSE` + `PureCPFSKModem` | `ThreeJSFlatPortal` / `ANSITTYRenderer` |
| **2.5D Discrete Tactics** | `DiscreteTile25D` (`N/E/S/W` + `jump/onClimb/onLandedOn`) | `Autocast2to3Gambit` (Surroundings Matrix) | `ZeroGCNKROBridge` (Compass-warped WASD + Space) | Local JSON (ready for `HTTP_SSE` / `BroadcastChannel`) | `Canvas2DIsoRenderer` |
| **wordWord wordSearch v2** | `ChunkPlatter12x12` (Diablo II off-screen) | `L4D2Director` + *Whose Line* Freeform Awards | Touch/Mouse Turnless Multi-Drag | `HTTP_SSE` + `POST /stroke` | DOM / Canvas Ribbon Overlay |
| **DOS Dual-Index Shuffle** | `Grid80x25` (`INDEX_A ↔ INDEX_B`) | `StochasticOracle` (Blind Entropy) | Mouse/Key Jitter | `BroadcastChannel('nexus_state_bus')` + WebAudio FSK | CP437 `ESC[H` Overwrite |
| **Forte Minimal SDK Demo** | `Grid80x24` | Direct Control | `ZeroGCNKROBridge` | `MachinaSSEClient` (optional) | `TTYCanvasPortal` (2D) |

---

## 3. Diagonal Swap Policy (Stochastic Efficiency Governor)

To avoid refactoring faults and 100% thermal/GC stalls, every composite enforces three hard invariants:

1. **90% Compute Ceiling (`effScale = lowFloor / currentAlloc`):**
   - Sustain peak responsiveness at ≤ 90% of environment max ceiling.
   - If rolling frame time exceeds budget for 3 consecutive ticks, **diagonally swap** F5 down one tier (`ThreeJS` → `Canvas2D` → `ANSI TTY`) or enable `TurboCatchupClock` (`0x` sleep / `32x` bounded catch-up ≤ 4.0 ms/frame).
2. **Zero-Scrub State Passdowns (Deterministic Snapshots):**
   - Never reconstruct game state by scraping DOM/pixels. All state lives in plain versioned JSON (`schemaVersion`) or fixed-layout binary slots (`MachinaRingBuffer`), verified via CRC-16/CCITT in flight and SHA-256 on disk.
3. **Single-Pass Event Contracts (`onExit`, `onEnter`, `onBumped`, `onClimb`, `onLandedOn`):**
   - Tile and entity interactions fire through discrete integer coordinates and directional bitmasks (`N=1, E=2, S=4, W=8`)—eliminating sub-pixel step loops and keeping persistence 100% refactor-safe.
4. **Minimalistic Diagnostics, Resource Mapping & Smart Log Stacking:**
   - **Lightweight Resource Map:** Every app maintains a flat `O(1)` resource/entity tracker (e.g., `tiles`, `units`, `trains`, `activeImpulses`, `projectiles`, `tickMs`) without heavy profiling overhead or per-frame allocations.
   - **Smart Log Stacking (Zero Spam):**
     - **Recursive / Repeated Entries:** Entries sharing `(category, signatureKey)` **increment `count` (`×N`)** and refresh `lastTs` (`[HH:MM:SS]`) in-place instead of flooding the log.
     - **Novel Entries:** Distinct `(category, signatureKey)` tuples append a new entry into a bounded ring buffer.
     - **Expanding Parameters:** When a matching entry arrives with **new or updated parameter fields** (e.g., `maxTiles`, `dmgTotal`, `chain`, `ricochet`), those parameters **dynamically merge/expand** onto the existing category entry.
5. **Universal `0.X#` Versioning, Proactive Scaffolding, Quadrant Overlays & Self-Actuating ATB (`X2++`):**
   - **Versioning Law (`version_stamp.py` + `VERSION.json`):** Primary digit stays permanently at `0`; first decimal increments on major version control milestones; second decimal increments on renditions (`0.4.1 → 0.4.2 → ... → 0.5.0`).
   - **Proactive First-Pass Scaffolding:** Every requested feature ships with presumed useful expounding points, modular hooks, and live showcase wiring on the first pass—never wait for explicit user prompting to wire obvious runtime refinements.
   - **Quadrant & Translucent Overlay Comparisons:** Provide side-by-side 4-quadrant and blended overlay views (`projects/quadrant_compare_showcase.html`) so renditions and subsystems can be compared in synchrony.
   - **Zero Forgotten Buttons (Universal ATB `2/3 → 3/3` Self-Actuation):** Every UI button, mode switch, overlay toggle, and demonstratum defaults to an armed `2/3` → `3/3` autocast timer (retaining `2/3`) so demos saved for later self-actuate completely without manual uX scrubbing.



---

## 4. Next Refactor Discipline (Before Writing New Code)

Before adding any new game or dashboard to `pixel-xl-suite`:
1. Declare its 5-factor tuple `(F1, F2, F3, F4, F5)` in `portal_registry.json`.
2. Reuse existing primitives from `protoman_sdk/portal_core.js` and `snake-pong-portal/machina_protocol.py` rather than copy-pasting loops or input handlers.
3. Keep one thin **State Schema** per composite so save/load, SSE sync, and Google Sites standalone exports all derive from the same source of truth.
