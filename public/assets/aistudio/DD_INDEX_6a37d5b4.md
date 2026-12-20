# Centralized Design Document (DD) Repository Index

**Habit & Structure Rule:** Every project maintains its own local `docs/` folder for project-specific Design Documents, while this centralized index (`docs/DD_INDEX.md` + Google Drive folder [`00_Central_Design_Docs`](https://drive.google.com/drive/folders/16fIIO4HIxm4ls7FUGlvrp5wmwpke9Lv4)) tracks **every** active DD across the ecosystem, including **when** and **how** to consult each one before writing code.

---

## Active Design Document Catalog (`DD-00` – `DD-14`, Expand-Only `X#++`)

| ID | Design Document | Local Project Path | Status | When to Consult | How to Use |
| --- | --- | --- | --- | --- | --- |
| **DD-00** | **Modular Factor Composites & Diagonal Efficiency Swaps** | `docs/DESIGN_MODULAR_FACTOR_COMPOSITES.md` | **LIVE** | Before starting *any* new game, simulator, or major refactor. | Pick your 5-factor tuple `(F1..F5)` and verify 90% Compute Governor swap rules before writing code. |
| **DD-01** | **2.5D Discrete-Tile Tactics Engine** | `projects/docs/DD_01_DISCRETE_25D_TACTICS_ENGINE.md` | **LIVE** | Whenever adding tile maps, walls, jumping, climbing, springboards, or compass rotation. | Enforce `onExit/onEnter` bitmasks, zero sub-pixel waste, `O(1)` tree alpha, and `onClimb/onLandedOn` hooks. |
| **DD-02** | **State-of-Machina Telemetry, Binary Framing & Mesh Transport** | `snake-pong-portal/docs/DD_02_STATE_OF_MACHINA_TELEMETRY_AND_TRANSPORT.md` | **LIVE** | When wiring multiplayer, remote control, UDP/4-FSK modems, `mmap` rings, or `ws://:8766`. | Follow exact CRC-16/CCITT 9-byte framing, `MachinaRingBuffer` 64×32 B slots, and `nexus_state_bus` payloads. |
| **DD-03** | **Turnless Shared Platter & L4D2/Diablo II Chunk Director** | `wordsearch/DIRECTOR_MULTIPLAYER_SPEC.md` | **LIVE** | When expanding `wordWord` platter, infinite chunk streaming, or dictionary validation. | Use 12×12 `(cx,cy)` deterministic chunks, SSE `/stroke` sync, and `VALID_WORDS` + `relic_dictionary.json`. |
| **DD-04** | **Bifocal Optics, Zero-Copy FBO, Proxima+Relativity DoF & 90% Governor** | `render_env/docs/DD_04_BIFOCAL_OPTICS_ZERO_COPY_FBO.md` | **LIVE** | Before refactoring `render_env/` modules, WebGL shaders, FBO clones, or Google Sites embeds. | Edit `render_env/modules/*.mjs`, rebuild single-file via `build_singlefile.mjs`, and pass `test_render_env.mjs`. |
| **DD-05** | **Universal 2→3 Autocast Baseline & Zero-GC NKRO SDK** | `protoman_sdk/docs/DD_05_UNIVERSAL_2TO3_AUTOCAST_AND_NKRO_SDK.md` | **LIVE** | Before adding *any* UI button, skill, map function, or keyboard/touch input. | Put every demoable mechanic on an `AutocastDeckScheduler` (`2/3` armed → `3/3` autocast retaining 2) + `ZeroGCNKROBridge`. |
| **DD-06** | **Zero-Auth Edge MCP Gateway & Non-Boolean Identity Scoring** | `docs/DD_06_EDGE_MCP_GATEWAY.md` | **LIVE** | When exposing `pixxl-portal` or `matrixListOfLists` to Gemini Custom Connectors / Tailscale Funnel. | Implement Streamable HTTP `/mcp` with `[0.00–1.00]` passive confidence vector & T0–T3 capability gating. |
| **DD-07** | **OS-Level Raw NKRO, Dual Joy-Con HID & Z-Depth Transparent Overlay** | `docs/DD_07_RAW_HID_AND_TRANSPARENT_OVERLAY.md` | **LIVE** | When moving from browser NKRO to native Linux `evdev`/`hidapi` or Win11/Wayland/Android AGSL overlays. | Bridge raw HID into `MachinaRingBuffer` 128-bit bitmask and use click-through layer-shell/AGSL surfaces. |
| **DD-08** | **Two-Train Moving Platform & Rail-Loop State Machine** | `projects/docs/DD_08_TWO_TRAIN_PLATFORMS.md` | **LIVE** | When adding moving rail-loop platforms onto the `DD-01` 2.5D Tactics height map. | Reuse discrete `(x,y,zHeight)` + `onEnter/onExit/onLandedOn` + `ATB 2→3` timetable without sub-pixel physics. |
| **DD-09** | **Kirby Ecosystem Cross-Platform TTY/Web Parity & Relic Vulcanization** | `kirby_ecosystem/docs/DD_09_KIRBY_ECOSYSTEM_PARITY_AND_RELICS.md` | **LIVE** | When updating Linux ANSI TTY Kirby/Snek games, `kirbyRepo` web counterparts, or `relics/`. | Guard `msvcrt` behind `os.name == 'nt'`, use `ESC[H]` overwrite, and compile relics to hashed JSON. |
| **DD-10** | **Pixel 9 Pro XL Debian Terminal Mesh, Portal Hub & Integrity Sync** | `docs/DD_10_PIXEL_MESH_PORTAL_AND_INTEGRITY_SYNC.md` | **LIVE** | When modifying `pixxl_portal_hub.py`, `portal_registry.json`, or syncing to GitHub & Google Drive. | Enforce `:8088`/`:8766`/`:8765` contracts, `verify_integrity.py`, and in-place Drive handoff updates. |
| **DD-11** | **Active Prioritization Tree & Immediate-Action Dispatch (`X#++`)** | `docs/DD_11_ACTIVE_PRIORITIZATION_TREE.md` | **LIVE** | At the start of any sprint, `/goal`, or Pixel XL handoff to pick the highest-ROI active task. | Track *only* active/immediate tasks with monotonic `(X#++)` IDs and link to `DD-00`–`DD-14` without pruning older DDs. |
| **DD-12** | **Version `0.X#` Numbering, 4-Quadrant Showcase & Proactive Scaffolding** | `docs/DD_12_VERSIONING_QUADRANTS_AND_PROACTIVE_SCAFFOLDING.md` | **LIVE** | Before releasing any rendition, adding a showcase feature, or auditing refactor turns. | Stamp all files via `stamp_versions.py` (`0.X#`), wire 4-quadrant comparisons, and self-actuate via ATB `2→3`. |
| **DD-13** | **Two-Stage Google Drive Directory Recon Scout & Living Bidirectional Manifest Mesh** | `drive-manifest-indexer/docs/DD_13_DRIVE_RECON_AND_LIVING_MANIFEST_MESH.md` | **LIVE** | Before crawling Google Drive folders, running selective legal/evidentiary scrubs, or syncing Sheet <-> Summary Docs. | Run Variant 2 (`drive_directory_scout.py`) first to populate `Directory_Triage` checkboxes, then Variant 1 (`drive_manifest_indexer.py`) selectively. |
| **DD-14** | **Staged Copy-Only Drive Restructure, Provenance Ledger & Rediscovery Project Bundler** | `drive-manifest-indexer/docs/DD_14_COPY_ONLY_RESTRUCTURE_AND_REDISCOVERY_BUNDLER.md` | **LIVE** | Before reorganizing Drive folders, rescuing dormant research/code gems into Current-Project Bundles, or validating pre-archive provenance. | Run Variant 4 (`drive_rediscovery_scout.py`), plan/stage via Variant 3 (`PROPOSED -> STAGED -> APPROVED`), and copy via `mkdir`/`cp` only (`sourceMutations == 0`). |

---

## Companion Templates & Historical Audits
- **Boilerplate for New Projects:** [`docs/DD_TEMPLATE.md`](DD_TEMPLATE.md) — Copy into `<new_project>/docs/DD_XX_<NAME>.md`, fill in When/How/Invariants, and register above.
- **Render Env Multi-Version Drive Audit:** [`docs/RUBIK_DRIVE_VERSIONS_AUDIT.md`](RUBIK_DRIVE_VERSIONS_AUDIT.md) — Full 16-file lineage & recovered feature matrix for `DD-04`.

---

## Workflow Rule (Before Every Feature)
1. **Check `docs/DD_INDEX.md`** to see if a contract already exists.
2. **Update or draft the per-project DD** inside `<project>/docs/` (starting from `docs/DD_TEMPLATE.md`) *before* coding new modules.
3. **Sync** both Git (`AJRosingana/pixel-xl-suite`) and Drive (`00_Central_Design_Docs`: `16fIIO4HIxm4ls7FUGlvrp5wmwpke9Lv4`) via `pixel-xl-portal-sync`.
