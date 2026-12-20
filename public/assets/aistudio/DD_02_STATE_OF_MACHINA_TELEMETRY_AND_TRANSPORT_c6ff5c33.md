# DD-02: State-of-Machina Telemetry, Binary Framing & Mesh Transport (`⟐↻⚡ → ∿◬▦`)

- **When to Use:** Whenever syncing state between Linux TTY, Pixel XL Chrome, Three.js portals, MindMesh dashboards, or retro emulators (BizHawk/SNES/N64).
- **How to Use:** Reuse `snake-pong-portal/machina_protocol.py` and `ws_mesh_broker.py` directly—never invent ad-hoc JSON polling loops when CRC-16 frames, SSE, RFC 6455 WebSockets, or `BroadcastChannel` already fit.

---

## 1. Wire Protocol (`machina_protocol.py`)
- **9-Byte Framing + CRC-16/CCITT (poly `0x1021`, init `0xFFFF`):**
  `[0x55 0x55 Preamble][0xAA 0x55 Sync][msg_type:u8][seq:u8][len:u8][payload...][crc16:u16 BE]`
- **Typed Message IDs:**
  - `0x01 MSG_SNAKE_DELTA` (6 B: `head_x, head_y, len, food_x, food_y, flags`)
  - `0x02 MSG_PONG_STATE` (13 B: `ball_x,y:i16`, `vx,vy:i16`, `p1,p2:u16`, `scores:u8` — 21 B framed, fits 56k/DSL alongside 16 kbps Speex voice!)
  - `0x03 MSG_KIRBY_DANCE` (5 B: `anim_id, beat_phase:u16, bpm, flags`)
  - `0x04 MSG_CLI_DIFF` (`4*N` B dirty 80×24 TTY cell deltas)

## 2. Transport Layers (Hot-Swappable)
| Layer | Implementation | Port / Path | Use Case |
| --- | --- | --- | --- |
| **Shared Memory** | `MachinaRingBuffer` (64×32 B SPSC `mmap`) | `/dev/shm/machina_state_bus_v1.mmf` | Zero-disk-I/O local IPC & BizHawk Lua compatibility |
| **Approach 1 (Audio)** | `PureCPFSKModem` (48 kHz 4-FSK, 4800/9600 bps) | Software loopback / VB-Cable | Narrowband Ventrilo/VoIP acoustic carrier |
| **Approach 2 (UDP)** | Stateless UDP (`--udp-peer host:port`) | Configurable | Sub-10 ms LAN/Tailnet delta sync |
| **Web Remote Control** | HTTP SSE (`/api/stream`) + `POST /api/control` | `:8088` / `:8765` | Pixel XL Chrome + `agy-portal --attach` |
| **MindMesh Broker** | `WebSocketMeshBroker` (stdlib RFC 6455) | `ws://:8766` | Live 3D Holodeck & multi-device dashboards |
| **Cross-Tab Orchestra** | `BroadcastChannel('nexus_state_bus')` | Browser-local | Zero-server tab-to-tab entropy & event sync |

## 3. Resilience & Verification Invariants
- **Bitflip Rejection:** Any frame failing CRC-16/CCITT is discarded silently; next keyframe snaps state cleanly without freezing audio or UI.
- **Integrity Gate:** Run `test_machina.py` (6 tests) + `verify_integrity.py` (SHA-256) before every Drive/GitHub sync.

---

## Incremental Expansion Log (`X#++` Append-Only)
- **`X2++` (`T1#4` Graduated):** Added automated pure-stdlib RFC 6455 cross-app WebSocket integration test (`test_ws_mesh_broker.py`) verifying 3-portal fanout (`TACTICS_25D` ↔ `WORDSEARCH` ↔ `RENDER_ENV`) and Ping/Pong frames inside `verify_all.sh`.
