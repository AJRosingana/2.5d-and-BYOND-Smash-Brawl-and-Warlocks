# Anti-Gravity Portal Library — AI Studio Design Handoff & Export Package

**Target Environment:** [Google AI Studio — Build Mode](https://aistudio.google.com/apps) | [Google AI Studio Portal](https://aistudio.google.com/) | [Build Mode Documentation](https://aistudio.google.com/docs/aistudio-build-mode)  
**Project Version:** `v2.1.0` (Dual-Track Sync Baseline)  
**Symbolic Thesis:** `⟐↻⚡ → ∿◬▦` *(VBlank-locked RAM delta extraction $\rightarrow$ phantom-relayed narrowband ASCII state mirroring)*

---

## 1. Design Document Overview: Philosophy & Modus Operandi

### Core Philosophy
Modern interactive web apps and remote-play stacks routinely burn megabits per second pushing raw pixels and heavyweight physics/AI runtimes. The **Anti-Gravity Portal** inverts that assumption by treating the browser, retro console memory hooks (SNES/N64 GameShark Pro), NetHack TTY grids, and legacy 56k/DSL Ventrilo telecom pipes as a **deterministic, ultra-low-overhead telemetry bus**.

1. **Library-First, Secondary Demonstrata:** Every artifact is primarily a reusable resource library (`window.AntiGravityPortal`). Visual demos and interactive games exist as a secondary UX layer that arises only in unutilized drawspace.
2. **Strict Non-Interference & User Priority:** User-drawn ink, user pointer events, and user keystrokes always hold absolute priority. Ambient demonstrata never overwrites user cells and dynamically routes, bounces, or redraws around user-created geometry.
3. **$\le 0.10\%$ Ambient Compute Budget:** Ambient background activity is strictly capped at $1.0\text{ ms}$ of execution per $1000\text{ ms}$ of wall time via rolling `performance.now()` accounting and automatic tick backoff.
4. **Zero AI / Zero LLM Runtime Invariant:** Game logic, entity intent, and scheduling run exclusively on **Algorithmic Predictive Heuristics** and low-frequency ($\approx 2\text{ Hz}$) **Deterministic Decision Card Loops**. Runtime AI/LLM allocation is hard-locked to $0\text{ Hz}$.
5. **Single-Pass Portal Projection (No *Portal 2* Double-Render Tax):** Rather than rendering a second 3D scene behind a portal camera, the entire $80 \times 24$ NetHack state renders onto a single offscreen 2D `CanvasTexture` (dirty-flagged on state deltas) and projects onto one flat Three.js `PlaneGeometry`, switching seamlessly between **Orthographic 1:1 Flat** and **Perspective 3D Orbit**.

---

### Modus Operandi (Four-Track Development Topology)
Development follows a lossless, non-destructive four-slot architecture:

| Track Slot | Artifact File | Role & Mutation Policy |
| :--- | :--- | :--- |
| **1. Initial PoC / Library Relics** | `snake_pong_threejs_portal.html`<br>`antigravity_portal_lib_demo.html` | Frozen baseline proof-of-concept and initial library resources. Preserved untouched for reference. |
| **2. Active Working Mirror A** | `antigravity_mirror_a.html` | Cyan-accented continual working copy (`track: 'MIRROR_A'`). Used for live inspection and parallel tinkering. |
| **3. Active Working Mirror B** | `antigravity_mirror_b.html` | Violet-accented continual working copy (`track: 'MIRROR_B'`). Used for active feature prototyping before syncing with Mirror A. |
| **4. Production Derived Artifact** | `antigravity_production_release.html` | Emerald-accented release relic (`track: 'PRODUCTION'`). Updated only via verified, lossless append/update merges from Mirrors A & B. |

---

## 2. Architecture Highlights & Code Excerpts

### A. Zero-GC 128-Bit NKRO Input & Haptics Bridge
Tracks simultaneous QWERTY, Tenkey (Numpad), and multi-touch inputs in $O(1)$ bitwise operations using a `Uint32Array(4)` bitmask, paired with an unbounded `Set` for arbitrary simultaneous keypress counts and a plug-in hook for external input libraries.

```javascript
const INPUT_BITS = Object.freeze({
  P1_UP: 0, P1_DOWN: 1, P2_UP: 2, P2_DOWN: 3,
  SNK_UP: 4, SNK_DOWN: 5, SNK_LEFT: 6, SNK_RIGHT: 7, JUMP: 8
});

const nkroMask = new Uint32Array(4); // 128 simultaneous O(1) channels
const activeCodeSet = new Set();     // Unbounded NKRO tracker
let externalInputLib = null;

const inputBus = {
  bits: INPUT_BITS,
  bitmask: nkroMask,
  registerInputLibrary(lib) { externalInputLib = lib; },
  setBit(bit, isDown) {
    const word = bit >>> 5;
    const mask = 1 << (bit & 31);
    if (isDown) nkroMask[word] |= mask;
    else nkroMask[word] &= ~mask;
  },
  isBitDown(bit) {
    if (externalInputLib && typeof externalInputLib.pollBit === 'function' && externalInputLib.pollBit(bit)) return true;
    return (nkroMask[bit >>> 5] & (1 << (bit & 31))) !== 0;
  },
  triggerHaptic(durationMs = 8) {
    if (externalInputLib && typeof externalInputLib.vibrate === 'function') {
      externalInputLib.vibrate(durationMs);
      return;
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try { navigator.vibrate(durationMs); } catch (_) {}
    }
  }
};
```

---

### B. BYOND 2.5D Z-Height (Macro / Major / Micro) & Dynamic Up/Down Occlusion
Emulates BYOND atom/turf elevation and FFT/Fire Emblem tactical height tiers without a heavyweight 3D physics engine:
* **Macro-Z:** Terrain elevation ($0 =$ floor, $1 =$ tactical plateau, $2 =$ overhead sky-bridge / canopy).
* **Major-Z:** Vertical jump arcs with Super Mario RPG timed-jump chaining (`x2`–`x8`) and Kirby Pinball bounce restitution off user ink.
* **Micro-Z:** Idle hover bob and `pixel_z` draw-order bias.
* **Dynamic Up/Down Occlusion:** Entities passing beneath a Macro-Z $= 2$ canopy dim into an under-pass silhouette (`under`), while entities leaping over canopies render in Pass C and cast downward shadows (`over`).

```javascript
getTurfMacroZ(col, row) {
  if (col >= 34 && col <= 45 && row >= 9 && row <= 12) return 2; // Overhead Sky-Bridge
  for (let i = 0; i < this.elements.length; i++) {
    const el = this.elements[i];
    if (el.type === 'BRIDGE' && Math.abs(el.x - col) <= 1 && el.y === row) return 2;
  }
  const leftT = col >= 16 && col <= 26 && row >= 6 && row <= 15;
  const rightT = col >= 53 && col <= 63 && row >= 6 && row <= 15;
  return (leftT || rightT) ? 1 : 0;
},

getOcclusionState(col, row, zMajor) {
  if (appState.occlusionMode === 'off') return 'clear';
  const turfZ = this.getTurfMacroZ(col, row);
  if (turfZ >= 2) return zMajor < 1.35 ? 'under' : 'over';
  return zMajor >= 1.1 ? 'over' : 'clear';
}
```

---

### C. Snake Breed Tail Density & Opacity Profiles
Each snake breed controls both visual alpha and physical ball deflection per tail segment:

```javascript
const SNAKE_BREEDS = Object.freeze([
  { id: 'dense',  label: 'Dense Opaque',  segmentSpec: () => ({ alpha: 1.0,  dense: true,  ch: '#', color: '#059669' }) },
  { id: 'phase',  label: 'Phase Ghost',   segmentSpec: () => ({ alpha: 0.34, dense: false, ch: '~', color: '#34d399' }) },
  {
    id: 'banded',
    label: 'Banded Hybrid',
    segmentSpec: (idx) => idx % 2 === 1
      ? { alpha: 1.0,  dense: true,  ch: '#', color: '#10b981' }
      : { alpha: 0.28, dense: false, ch: ':', color: '#6ee7b7' }
  }
]);
```

---

### D. Spare-Resource Persisted Elements, Sliding Scalar Delay & Low-Hz Scheduler
When rolling ambient CPU usage stays well under the $0.10\%$ ceiling, spare headroom queues real persisted gameplay elements (`JUMPPAD ^`, `BUMPER O`, `RELIC *`, `BRIDGE =`) delayed by a user-tunable sliding scalar (`0.5x`–`4.0x`). Meanwhile, the scheduler stretches its tick interval via predictive ballistic coasting and runs a separate $\approx 2\text{ Hz}$ decision card loop (`HOLD_HIGH`, `SEEK_RELIC`, `PAD_VAULT`, `EVADE_INK`).

```javascript
scheduleSpareElement(now, usedMs, budgetMsPerSec) {
  const spareRatio = Math.max(0, 1 - usedMs / Math.max(0.01, budgetMsPerSec));
  if (spareRatio > 0.45 && this.elements.length + this.elementQueue.length < this.maxPersistedElements && this.phase % 14 === 0) {
    const archetype = ELEMENT_TYPES[this.nextElementId % ELEMENT_TYPES.length];
    const delayMs = 1200 * appState.scalarDelay * (1 + (1 - spareRatio));
    this.elementQueue.push({
      id: this.nextElementId++, ...archetype, x: ex, y: ey,
      readyAtMs: now + delayMs, ttlTicks: 240
    });
  }
}
```

---

## 3. Queued Next Sprint Spec (Target: Active Mirror B / AI Studio Build)
The following features are queued to be implemented next on **Mirror B** (`antigravity_mirror_b.html`) or directly in Google AI Studio:

1. **Multi-Axis & Multi-Orientation Pong Whackers:** Upgrade paddles beyond 2-axis vertical rails to support multi-axis movement ($X/Y/Z$ planes) and arbitrary angular orientations (diagonal, horizontal, and rotational deflectors).
2. **Silent, Zero-Latency Omni-Input QWERTY + 10-Key Capture:** Harden the built-in NKRO capture layer to suppress all OS key-repeat jitter, browser default scroll/navigation traps, and system "beepy-weepy" feedback across full QWERTY + Numpad chord combinations.
3. **Chutes & Ladders — Papyrus `1011` Binary Desert / Arabian-Knights Mechanics:** Add deterministic elevation chutes (drop-Z slides) and ladders (climb-Z vaults) themed around papyrus `1011` binary desert/Arabian-Knights traversal—explicitly avoiding hex-grid or tic-tac-toe hole layouts.

---

## 4. Conversation History Reference & Session Manifest

> **Conversation Link Placeholder:** `[Paste your shared Gemini conversation URL here before sharing]`  
> *(Note: For privacy, this environment cannot programmatically read or mint your private chat URL. Click **Share** on this conversation to copy your link and paste it above.)*

### Session Artifact Manifest (Chronological)
1. **`retro_telemetry_brief.md`** — Two-page executive synopsis covering the symbolic codex (`⟐↻⚡ → ∿◬▦`), SNES/N64 GameShark Pro RAM hooks, $80 \times 24$ NetHack TTY grid, Ventrilo + VB-Audio 56k/DSL bandwidth math ($\approx 5\text{–}8\text{ kbps}$ delta alongside $16\text{ kbps}$ Speex), and the Snake Pong live demonstrata.
2. **`snake_pong_threejs_portal.html`** — Initial single-pass Three.js flat-screen portal PoC + first NKRO input bridge. *(Frozen Relic)*
3. **`antigravity_portal_lib_demo.html`** — Library-first refactor (`v2.0`) introducing the $\le 0.10\%$ ambient compute cap, user-protected drawspace, BYOND 2.5D Z-height, Mario RPG timed jump chaining, dynamic up/down Z-occlusion, persisted elements, and low-Hz decision card scheduler. *(Frozen Relic)*
4. **`antigravity_mirror_a.html`** — Active Working Mirror A (`v2.1.0-SYNC`, Cyan theme).
5. **`antigravity_mirror_b.html`** — Active Working Mirror B (`v2.1.0-SYNC`, Violet theme).
6. **`antigravity_production_release.html`** — Derived Production Artifact (`v2.1.0-PROD`, Emerald theme, append/update only).

---

## 5. Ready-to-Paste AI Studio Build Prompt
Copy and paste this prompt (along with `antigravity_mirror_b.html` and this document) into **[Google AI Studio Build Mode](https://aistudio.google.com/apps)**:

> *"Import the attached Anti-Gravity Portal Library (`v2.1.0`, Mirror B) and design handoff. Preserve all core invariants: single-pass Three.js CanvasTexture flat-screen projection, protected 80×24 user drawspace, ≤ 0.10% ambient CPU guard, BYOND 2.5D Macro/Major/Micro Z-occlusion, spare-resource persisted elements on a sliding scalar delay, and 0 Hz AI/LLM runtime. Next, implement the queued Mirror B sprint: (1) multi-axis & multi-orientation Pong whackers, (2) hardened silent zero-latency omni-input QWERTY + 10-Key NKRO capture with no OS beep/repeat, and (3) Papyrus 1011 binary desert / Arabian-Knights Chutes & Ladders Z-traversal mechanics."*