---
id: DD-11
title: "Active Prioritization Tree, Progress Bars & Refactor-Turn Ledger"
project_path: "docs/DD_11_ACTIVE_PRIORITIZATION_TREE.md"
status: LIVE
rev: "5++"
suite_version: "0.43"
supersedes: null
test_cmd: "./verify_all.sh"
---

# DD-11: Active Prioritization Tree, Progress Bars & Refactor-Turn Ledger (`docs/`)

- **When to Use:** At the start of any work session, `/goal` sprint, Drive recon/migration wave, or cross-device Pixel XL handoff to inspect completed vs. tasked vs. to-do progress bars, `# of turns` refactor telemetry, and the highest-ROI active task.
- **How to Use:** Track **only** active/queued tasks and progress telemetry here using monotonic `(X#++)` IDs. Always link to the authoritative planogram (`DD-00`–`DD-14`), and **never delete entries from other DDs** (all other DDs expand strictly upward via `(X#++)`).
- **Factor Composite (`DD-00`):** Meta-Dispatcher routing across `(F1..F5)` and `DD-00`–`DD-14`.

---

## 1. Suite Progress Bars & Quality Telemetry (`v0.43`)

| Track | Visual Progress Bar | Completion | Compile Fails | Refactor Turns (Avg) |
| :--- | :--- | :---: | :---: | :---: |
| **Core Architecture & DDs (`DD-00`–`DD-14`)** | `[████████████████████]` | `15 / 15 (100%)` | `0` | `0.3 turns` |
| **Drive Recon, Rediscovery & Copy-Only Suite (`DD-13`–`DD-14`)** | `[████████████████████]` | `7 / 7 (100%)` | `0` | `0.2 turns` |
| **Portal Hub Readiness (`portal_registry.json`)** | `[████████████████████]` | `31 / 31 (100%)` | `0` | `0.5 turns` |
| **Automated Verification Gates (`verify_all.sh`)** | `[████████████████████]` | `8 / 8 (100%)` | `0` | `0.2 turns` |
| **Cloud/Repo Sprint Queue (`T1#1`–`T1#12` + `T3#3`)** | `[████████████████████]` | `13 / 13 (100%)` | `0` | `0.2 turns` |
| **Drive Selective Scrub Waves (Wave 1 + 1b Complete; Wave 2–3 Queued)** | `[███████████░░░░░░░░░]` | `19 / 34 roots (56%)` | `0` | `0 turns (T0)` |
| **Pixel 9 Pro XL Hardware Queue (`T2#1`–`T2#4`)** | `[█████░░░░░░░░░░░░░░░]` | `1 / 4 (25%)` | `0` | `est. 1–2 turns` |

---

## 2. Active Prioritization Tree (Immediate Action Queue — `rev: 5++`)

```text
DD-11 Active Dispatch Tree (Monotonic X#++ | Suite v0.43)
├── [T1] NOW — Continuous Repo & Drive Living-Mesh Hygiene (100% Green!)
│   ├── [T1#3] Keep verify_all.sh + static zero-destructive-verb guard 100% green    -> Refs: DD-00, DD-10, DD-13, DD-14
│   └── [T1#13] Review Restructure_Plan & Rediscovery_Bundles checkboxes on Sheet   -> Refs: DD-13, DD-14
│
├── [T2] NEXT — Ready for Pixel 9 Pro XL Debian Terminal Beta (Device-Coupled)
│   ├── [T2#1] Pull pixel-xl-suite & run ./install_skills_pixel_xl.sh (/skills live) -> Refs: DD-10
│   ├── [T2#2] Launch pixxl_portal_hub.py (:8088 / ws://:8766 / POST+GET /mcp)       -> Refs: DD-06, DD-10
│   ├── [T2#3] Kirby Android uX Overlay: OPAQUE/TRANSPARENT, ON/OFF, 4x Dither/Alpha -> Refs: DD-07, DD-09
│   └── [T2#4] Test Dual Joy-Con HID / Linux evdev -> MachinaRingBuffer on Pixel XL  -> Refs: DD-02, DD-07
│
└── [T3] QUEUED — Next Wave (Append via `dd_active_tree_bump` X#++)
    ├── [T3#4] Bind Gemini Custom Connector to Tailscale Funnel `/mcp` on Pixel XL   -> Refs: DD-06, DD-10
    ├── [T3#5] Scrub Wave 2 Legal & Medical Roots (AA Mdh Lyon, Yerington, RECONHCS) -> Refs: DD-13
    ├── [T3#6] Approve & Copy-Only Execute Full Tree Rows from Restructure_Plan Tab  -> Refs: DD-14
    └── [T3#7] Build Gated `drive-retire-archive` Skill (ONLY after version sign-off) -> Refs: DD-14
```

---

## 2B. Google Drive Scrub & Copy-Migration Prioritization Tree (`342` Scouted Dirs)

```text
Google Drive Recon & Scrub Prioritization Tree (Stage 0 Scout: 342 Dirs | 1,836+ Files Deep-Scrubbed)
├── [WAVE 1 — COMPLETE] Core Evidentiary & Central Design Docs (8 Roots | 67 Dirs | 417 Files | 67 Dir Summary Docs)
│   ├── 0(0)0A - 7-Eleven & Lyon Ex Parte Duplicity Menz Rhea (Score 93 | 1E...f_ZP)
│   ├── AJR v Grayhound (Score 93 | 1m...6uXG) | Huff v. Lahontan (Score 75 | 1X...sqsS)
│   ├── 7-Eleven Settlement Rebuttals (Score 73) | LA Law Group (Score 73) | AJR DIR ADA Madrid (Score 73)
│   └── 00_Central_Design_Docs (16fI...9Lv4) | Alma Vida Advocacy (Score 72 | 1r...ERgw)
│
├── [WAVE 1B — COMPLETE] Code, Research, Study & Architecture Roots (11 Roots | 589 Dirs | 1,457 Files | 0 Errors)
│   ├── AntiGravity_Central (Score 78) | BatteryWaster_Architecture (Score 78) | A AA AJR Research (Score 65)
│   ├── 00_MindMesh_Core (Score 60) | 01_MindMesh_Core (Score 58) | 00 - constrct Bastion (Score 60)
│   ├── SnakePong-Linux-Portal-Transfer (Score 60) | AGY Shared Projects AJRose (Score 60)
│   └── X SDCard Backup (Score 60) -> 30 Curated Gems Bundled into 00_Rediscovered_Project_Bundles_Demo_2026!
│
├── [WAVE 2 — RIPE NEXT (`T3#5`, Score 64–87)] High-Signal Remaining Legal, Medical & Large Shared Code
│   ├── AA Mdh Lyon County Misconduct (Score 87 | 147 files | 1nPsRlx8QcL8bMr6EfLzGJ3oOwgGfOdlL)
│   ├── AJR @ Lyon Yerington Holy Hell (Score 73 | 113 files | 1PLh3w5FtqdXoIXXnX0yFI0hW7KJpsqCU)
│   ├── AA (Personal) Lyon Misconduct (Score 73 | 68 files | 16oroWlE_DCYwjSIYk6xMHeJWeLjbASuX)
│   ├── Legal, Eth ~ 2 (Private Folder) (Score 64 | 148 files | 1NXpd0ZHECYzqUkKsDAcCNiCWMp4M9SLv)
│   ├── AJR Medical from LYON RECONHCS (Score 64 | 86 files | 1nMsm499n1WIiRJwhYucS6n2LOTVriKNi)
│   └── AntiGravity_Shared (Score 60 | 473 files | 1dTSknu1z7Jy2bsGcAxF2ql2lZc9RxBM2)
│
└── [WAVE 3 — DEFERRED ARCHIVE / METADATA-ONLY (Score < 60)]
    └── Old Files TBS To Be Sorted / Pre-2023 Archives (102 dirs DEFER_ARCHIVE; 93 METADATA_ONLY; 36 SKIP)
```

---

## 3. Tasked & To-Do Queue Matrix (`# of turns` Refactor Estimates)

| Task ID | Action Item | State | Refactor Turns | Target Env | Authoritative DD(s) |
| :---: | :--- | :---: | :---: | :--- | :--- |
| **`T1#3`** | Enforce `./verify_all.sh` (8 Python/JS parity tests + copy-only static guard) | **ACTIVE** | `0 turns` | Cloud / Repo | [`DD-00`](DESIGN_MODULAR_FACTOR_COMPOSITES.md), [`DD-13`](DD_13_DRIVE_RECON_AND_LIVING_MANIFEST_MESH.md), [`DD-14`](DD_14_COPY_ONLY_RESTRUCTURE_AND_REDISCOVERY_BUNDLER.md) |
| **`T1#13`** | User review of `Rediscovery_Bundles` & `Restructure_Plan` checkboxes on Central Sheet | **READY** | `0 turns` | Google Sheets | [`DD-13`](DD_13_DRIVE_RECON_AND_LIVING_MANIFEST_MESH.md), [`DD-14`](DD_14_COPY_ONLY_RESTRUCTURE_AND_REDISCOVERY_BUNDLER.md) |
| **`T2#1`** | Pull `pixel-xl-suite` on Pixel XL & run `./install_skills_pixel_xl.sh` | **TASKED** | `est. 0 turns` | Pixel 9 Pro XL | [`DD-10`](DD_10_PIXEL_MESH_PORTAL_AND_INTEGRITY_SYNC.md) |
| **`T2#2`** | Start `pixxl_portal_hub.py` (`:8088`, `ws://:8766`, `POST+GET /mcp`) + Funnel | **TASKED** | `est. 1 turn` | Pixel 9 Pro XL | [`DD-06`](DD_06_EDGE_MCP_GATEWAY.md), [`DD-10`](DD_10_PIXEL_MESH_PORTAL_AND_INTEGRITY_SYNC.md) |
| **`T2#3`** | Build & sync `kirbyRepo/android/android_hud_app` Gradle + APK + Toggles | **HANDED OFF** | `est. 1–2 turns` | Pixel 9 Pro XL | [`DD-07`](DD_07_RAW_HID_AND_TRANSPARENT_OVERLAY.md), [`DD-09`](../kirby_ecosystem/docs/DD_09_KIRBY_ECOSYSTEM_PARITY_AND_RELICS.md) |
| **`T2#4`** | Native Dual Joy-Con `hidapi` + `/dev/input/event*` NKRO test on Pixel XL | **TO-DO (HW)** | `est. 1–2 turns` | Pixel 9 Pro XL | [`DD-02`](../snake-pong-portal/docs/DD_02_STATE_OF_MACHINA_TELEMETRY_AND_TRANSPORT.md), [`DD-07`](DD_07_RAW_HID_AND_TRANSPARENT_OVERLAY.md) |
| **`T3#4`** | Bind Gemini Custom Connector to live Tailscale Funnel `/mcp` endpoint | **TO-DO** | `est. 1 turn` | Pixel 9 Pro XL | [`DD-06`](DD_06_EDGE_MCP_GATEWAY.md), [`DD-10`](DD_10_PIXEL_MESH_PORTAL_AND_INTEGRITY_SYNC.md) |
| **`T3#5`** | Run Wave 2 Selective Deep Scrub across remaining 6 high-priority roots | **QUEUED** | `est. 1 turn` | Cloud / Drive | [`DD-13`](DD_13_DRIVE_RECON_AND_LIVING_MANIFEST_MESH.md) |
| **`T3#6`** | Execute approved `COPY_TREE` rows from `Restructure_Plan` Sheet tab | **GATED** | `est. 1 turn` | Cloud / Drive | [`DD-14`](DD_14_COPY_ONLY_RESTRUCTURE_AND_REDISCOVERY_BUNDLER.md) |
| **`T3#7`** | Implement gated `drive-retire-archive` skill after version-control sign-off | **GATED** | `est. 1 turn` | Cloud / Drive | [`DD-14`](DD_14_COPY_ONLY_RESTRUCTURE_AND_REDISCOVERY_BUNDLER.md) |

---

## 4. Recently Completed Ledger (Actual Refactor Turns)
| Completed ID | Deliverable | Actual Refactor Turns | Suite Ver |
| :---: | :--- | :---: | :---: |
| **`T1#1`** | Modular `wordsearch/build_wordsearch_singlefile.mjs` + `platter_renderer.mjs` (`DD-03`) | `0 turns` | `0.40` |
| **`T1#2`** | `dd_active_tree_read` MCP tool (`DD-06` + `DD-11`) | `0 turns` | `0.40` |
| **`T3#2`** | Streamable HTTP `GET /mcp` SSE notification stream (`DD-06`) | `1 turn` | `0.40` |
| **`T1#5`** | Universal `Version 0.X#` `stamp_versions.py` + `DD-12` + 4-Quadrant Showcase | `0 turns` | `0.41` |
| **`T1#4`** | Cross-app `nexus_state_bus` + `ws://:8766` integration test (`test_ws_mesh_broker.py`) | `0 turns` | `0.41` |
| **`T3#3`** | `dd_active_tree_bump` (`T2`) MCP tool for monotonic `X#++` task appends (`edge_mcp_gateway.py`) | `0 turns` | `0.42` |
| **`T1#6`** | Wave 1 + 1b Deep Scrub Sync (1,836+ files, 67 Dir Summary Docs, `Directory_Triage` back-linked, `DD-13`) | `0 turns` | `0.43` |
| **`T1#7`** | Variant 4 Deterministic Rediscovery Scout + Dedup/Version-Chain/Project Router (`Rediscovery_Bundles` tab) | `1 turn` | `0.43` |
| **`T1#8`** | Variant 3 Copy-Only Restructure Planner + `PROPOSED -> STAGED -> APPROVED` Gate (`Restructure_Plan` tab) | `0 turns` | `0.43` |
| **`T1#9`** | Live Copy-Only Current-Project Bundles Demo (30 files + 6 `README_PROVENANCE.md` verified, `0` source mutations) | `0 turns` | `0.43` |
| **`T1#10`** | `DD-14` authored, registered in `DD_INDEX.md`, and mirrored to `00_Central_Design_Docs` | `0 turns` | `0.43` |
| **`T1#11`** | Registered `drive-restructure-copy` skill & updated `drive-manifest-recon` skill | `0 turns` | `0.43` |
| **`T1#12`** | Expanded `./verify_all.sh` (8/8 JS+Python parity tests + static zero-destructive-verb guard) | `0 turns` | `0.43` |
