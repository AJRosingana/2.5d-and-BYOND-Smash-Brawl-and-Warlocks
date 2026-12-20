# DD-09: Kirby Ecosystem Cross-Platform TTY/Web Parity & Relic Vulcanization (`kirby_ecosystem/` & `relics/`)

- **When to Use:** Whenever updating any of the 7 Linux ANSI TTY Kirby/Snek games, syncing Web 3D Kirby canvases with `AJRosingana/kirbyRepo`, wiring `POST /api/kirby/paint`, or vulcanizing legacy scripts/dictionaries into `relics/`.
- **How to Use:** Guard all Windows-only imports (`msvcrt`) behind `os.name == 'nt'` / `sys.platform == 'win32'`, keep POSIX `termios` non-blocking stdin as the primary path on Pixel 9 Pro XL Linux Terminal, and keep every vulcanized relic read-only + schema-validated.

---

## 1. Cross-Platform TTY Parity Rules (`kirby_ecosystem/linux/scripts/`)
- **Active Linux TTY Titles (7 `READY`):** `kirby_boss_arena.py`, `kirby_star_catcher.py`, `kirby_pet_care.py`, `kirby_chaotix_typey.py`, `kirby_magician_tac.py`, `kirby_quick_draw.py`, and `salvaged/go2/snek.py`.
- **Non-Blocking Input Contract:**
  - POSIX: `termios.tcgetattr` + `tty.setcbreak` + `select.select([sys.stdin], [], [], timeout)` with guaranteed `try / finally` terminal restoration on exit or `SIGINT`.
  - Windows fallback: `msvcrt.kbhit()` / `msvcrt.getch()` strictly behind `os.name == 'nt'`.
- **80×24 ANSI Frame Discipline:** Always redraw via `ESC[H` home cursor overwrite (no `os.system('clear')` flicker) so every TTY game can also stream cleanly into `Snake Pong` / `Forte` `TTYCanvasPortal` frames.

---

## 2. Web / Portal Compatibility & `kirbyRepo` Counterparts
- **Built-In Paint Bridge:** `pixxl_portal_hub.py` exposes `POST /api/kirby/paint` so `games_web/roaming_kirby_cohorts.html` runs standalone with zero external daemon.
- **React/TSX Counterparts (`AJRosingana/kirbyRepo`):**
  - `PortalCanvas.tsx`, `Overworld3DStage.tsx`, `PortalFrame.tsx`, `HeroArtRenderer.tsx`, `portalPresets.ts` mirror the standalone HTML5/Three.js builds in `games_web/` and `render_env/`.

---

## 3. Relic Vulcanization Standard (`relics/`)
- Legacy salvaged assets (`relics/decision_genie/genie.py`, `relics/old_backups/word_info_after.txt`, `gen_working_backup.py`, `ux_copy_5.py`) are preserved as immutable reference relics and compiled into clean runtime artifacts (e.g. `wordsearch/relic_dictionary.json`) rather than imported raw into live web apps.
- Every vulcanized JSON artifact must be deterministic, UTF-8 encoded, and hashed in `SHA256SUMS.txt`.
