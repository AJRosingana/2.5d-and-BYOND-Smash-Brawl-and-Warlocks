# DD-10: Pixel 9 Pro XL Debian Terminal Mesh, Portal Hub & Integrity Sync Pipeline

- **When to Use:** Whenever adding a new portal app to `portal_registry.json`, modifying `pixxl_portal_hub.py`, deploying to Pixel 9 Pro XL Debian Linux Terminal Beta, or running the `pixel-xl-portal-sync` release pipeline to GitHub and Google Drive.
- **How to Use:** Register every new app's 5-factor tuple `(F1..F5)` in `portal_registry.json`, run all JS/Python tests, regenerate `SHA256SUMS.txt` via `verify_integrity.py`, update the canonical Drive IDs in-place (never creating duplicate tarballs), and push to `AJRosingana/pixel-xl-suite`.

---

## 1. Port & Service Topology (Zero External Dependencies)
| Port | Service | Protocol | Role |
| :---: | :--- | :--- | :--- |
| **`:8088`** | `pixxl_portal_hub.py` | HTTP + SSE | Unified launcher serving `/render_env/`, `/games_web/`, `/projects/`, `/wordsearch/`, `/protoman_sdk/`, `/snake-pong/`, `/salvaged/`, plus `/api/*` compatibility endpoints. |
| **`:8766`** | Built-in RFC 6455 Broker | WebSocket | Live cross-device `nexus_state_bus` mesh relay (automatically started inside `pixxl_portal_hub.py`). |
| **`:8765`** | `snake-pong-portal/agy-portal` | HTTP SSE + UDP | Flat-Screen 3D Snake Pong & 80×24 ANSI TTY remote-control server. |

---

## 2. Canonical Sync & Handoff IDs (`pixel-xl-portal-sync`)
- **GitHub Primary:** `https://github.com/AJRosingana/pixel-xl-suite` (`main` branch).
- **Drive Transfer Folder (`SnakePong-Linux-Portal-Transfer`):** `1jAU88Hi9p5Ef0X17maP8p1Tqpv684N-9`
- **Drive Central Design Docs (`00_Central_Design_Docs`):** `16fIIO4HIxm4ls7FUGlvrp5wmwpke9Lv4`
- **Drive Google Sites Exports (`GoogleSites-Ready-Exports`):** `1QZ2lOMvV1o64OdE7sdG8iOOsEZ3FFaFu`
- **In-Place Tarball (`pixel-xl-suite.tar.gz`):** `1BhT9nBL7r4DBGImkFOHur69ViGjG-vc9`
- **In-Place Checksums (`SHA256SUMS.txt`):** `1F7kfNiJtD9CLk158BDTQ99pOG8902YFF`

---

## 3. Release & Verification Gate (Mandatory Before Push)
1. `node --check` on all modified `.js`/`.mjs` files and extracted `<script>` blocks of modified `.html` files.
2. `node --test render_env/test_render_env.mjs` and `PYTHONPATH=snake-pong-portal python3 -m unittest -v snake-pong-portal/test_machina.py`.
3. `python3 -m py_compile pixxl_portal_hub.py`.
4. `./verify_integrity.py --generate && ./verify_integrity.py` (`0 MISMATCH, 0 MISSING`).
5. Repack `tar -czf /tmp/pixel-xl-suite.tar.gz -C /home/antigravity/AJRosingana pixel-xl-suite` and update Drive IDs in-place via `gdrive mutate update`.
6. Update `docs/DD_INDEX.md` and sync any modified DDs into `00_Central_Design_Docs`.
