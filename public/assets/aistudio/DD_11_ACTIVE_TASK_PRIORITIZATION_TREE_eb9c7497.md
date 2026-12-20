---
id: DD-11
title: "Active Prioritization Tree & Immediate-Action Dispatch"
project_path: "docs/DD_11_ACTIVE_PRIORITIZATION_TREE.md"
status: LIVE
rev: "3++"
supersedes: null
test_cmd: "./verify_all.sh"
---

# DD-11: Active Prioritization Tree & Immediate-Action Dispatch (`docs/`)

- **When to Use:** At the start of any work session, `/goal` sprint, or cross-device Pixel XL handoff to pick the highest-ROI **active** task immediately without re-reading every architectural DD.
- **How to Use:** Track **only** tasks currently being tasked or queued for immediate execution here, using monotonic `(X#++)` task IDs. Never duplicate architecture specs inside `DD-11`—always link to the authoritative planogram (`DD-00`–`DD-10`), and **never delete entries from other DDs** (all other DDs expand strictly upward via `(X#++)`).
- **Factor Composite (`DD-00`):** Meta-Dispatcher routing across `(F1..F5)` and `DD-00`–`DD-10`.

---

## 1. Active Prioritization Tree (Immediate Action Queue — `rev: 3++`)

```text
DD-11 Active Dispatch Tree (Monotonic X#++ | Graduated: T1#1->DD-03, T1#2->DD-06, T1#4->DD-02, T3#2->DD-06)
├── [T1] NOW — Immediate Cloud / Repo Actions (Zero Hardware Blockers)
│   ├── [T1#3] Keep verify_all.sh + verify_dds.py + SHA256SUMS 100% green per push   -> Refs: DD-00, DD-10
│   └── [T1#5] Add optional DD-11 task-status bump tool (`dd_active_tree_bump`, T2)  -> Refs: DD-06, DD-11
│
├── [T2] NEXT — Ready for Pixel 9 Pro XL Debian Terminal Beta (Device-Coupled)
│   ├── [T2#1] Pull pixel-xl-suite & run ./install_skills_pixel_xl.sh (/skills live) -> Refs: DD-10
│   ├── [T2#2] Launch pixxl_portal_hub.py (:8088 / ws://:8766 / POST+GET /mcp)       -> Refs: DD-06, DD-10
│   ├── [T2#3] Kirby Android uX Overlay: OPAQUE/TRANSPARENT, ON/OFF, 4x Dither/Alpha -> Refs: DD-07, DD-09
│   └── [T2#4] Test Dual Joy-Con HID / Linux evdev -> MachinaRingBuffer on Pixel XL  -> Refs: DD-02, DD-07
│
└── [T3] QUEUED — High-Leverage Modular Follow-Ups (Increment Only via X#++)
    └── [T3#4] Warlock Lava shrinking-ring round timer + rail-switch pressure plates -> Refs: DD-01, DD-08, DD-05
```

---

## 2. Active Task → Authoritative DD Planogram Matrix

| Task ID | Current Action Item | State | Target Environment | Authoritative DD Reference(s) |
| :---: | :--- | :---: | :--- | :--- |
| **`T1#3`** | Enforce `./verify_all.sh` (`verify_dds.py` + `verify_integrity.py`) on every commit & Drive sync | **ACTIVE** | Cloud / Repo | [`DD-00`](DESIGN_MODULAR_FACTOR_COMPOSITES.md), [`DD-10`](DD_10_PIXEL_MESH_PORTAL_AND_INTEGRITY_SYNC.md) |
| **`T1#5`** | Add optional `dd_active_tree_bump` (`T2` write) tool inside `edge_mcp_gateway.py` | **QUEUED** | Cloud / Repo | [`DD-06`](DD_06_EDGE_MCP_GATEWAY.md), `DD-11` |
| **`T2#1`** | Pull `AJRosingana/pixel-xl-suite` on Pixel XL & run `./install_skills_pixel_xl.sh` | **READY** | Pixel 9 Pro XL | [`DD-10`](DD_10_PIXEL_MESH_PORTAL_AND_INTEGRITY_SYNC.md) |
| **`T2#2`** | Start `pixxl_portal_hub.py` (`:8088`, `ws://:8766`, `POST+GET /mcp`) & bind Tailscale Funnel | **READY** | Pixel 9 Pro XL | [`DD-06`](DD_06_EDGE_MCP_GATEWAY.md), [`DD-10`](DD_10_PIXEL_MESH_PORTAL_AND_INTEGRITY_SYNC.md) |
| **`T2#3`** | Build & sync `kirbyRepo/android/android_hud_app` Gradle + APK + Input/Transparency toggles to Drive `pixxl-kirby-hud` | **HANDED OFF** | Pixel 9 Pro XL | [`DD-07`](DD_07_RAW_HID_AND_TRANSPARENT_OVERLAY.md), [`DD-09`](../kirby_ecosystem/docs/DD_09_KIRBY_ECOSYSTEM_PARITY_AND_RELICS.md) |
| **`T2#4`** | Native Dual Joy-Con `hidapi` + `/dev/input/event*` NKRO test (blocked on WinPE; run on Pixel XL) | **WAITING-HW** | Pixel 9 Pro XL | [`DD-02`](../snake-pong-portal/docs/DD_02_STATE_OF_MACHINA_TELEMETRY_AND_TRANSPORT.md), [`DD-07`](DD_07_RAW_HID_AND_TRANSPARENT_OVERLAY.md) |
| **`T3#3`** | Add `dd_active_tree_bump` (`T2` authenticated) MCP tool for agents to append `X#++` tasks cleanly | **QUEUED** | Cloud / Repo | [`DD-06`](DD_06_EDGE_MCP_GATEWAY.md), `DD-11` |

*(Completed in `rev: 2++` and rolled off the active queue: `T1#1` modular `wordsearch/build_wordsearch_singlefile.mjs`, `T1#2` `dd_active_tree_read` MCP tool, `T3#2` `GET /mcp` SSE notification stream.)*

---

## 3. Non-Destructive `(X#++)` Expansion Guardrails (`ALWAYS / ASK FIRST / NEVER`)
- **ALWAYS:**
  - Keep `DD-11` scoped strictly to **active / immediate-action tasks**; roll completed tasks off the active table only while incrementing monotonic IDs (`T1#4++`, `T3#3++`, `rev: 2++`).
  - Increment task & DD IDs monotonically (`DD-11 -> DD-12...`)—never reuse a retired ID.
- **ASK FIRST:** Changing Tier ordering when hardware blockers shift (e.g., WinPE → full Linux/Windows workstation or Pixel XL ADB online).
- **NEVER:** Delete or prune historical entries from `DD-00`–`DD-10` or `docs/DD_INDEX.md`; other DDs only **expand or increment upward (`X#++`)**.

---

## 4. Verification & Sync Checklist
- [ ] `./verify_all.sh` passes (`verify_dds.py` confirms `DD-11` registered in `docs/DD_INDEX.md` with `0 orphans, 0 missing`)
- [ ] Mirrored to Google Drive `00_Central_Design_Docs` (`16fIIO4HIxm4ls7FUGlvrp5wmwpke9Lv4`)
- [ ] `SHA256SUMS.txt` regenerated and synced in-place via `pixel-xl-portal-sync`
