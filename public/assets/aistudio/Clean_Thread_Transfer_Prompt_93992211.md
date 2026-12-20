# Clean Thread Transfer Prompt (Non-Boot Ecosystem Only)

> [!TIP]
> Start a **new conversation** and paste everything inside the code block below. The new agent will automatically restore the full non-boot codebase from Google Drive in one command and pick up right where we left off — with zero Hiren's PE / Ventoy / boot-sector clutter.

```markdown
We are continuing our **Battery-Waster / Spatial-Optic / STARLOCK / 2.5D-4D Tactics Chess / Kirby Android Overlay / Pixel QPR Mesh** ecosystem in a clean thread (intentionally leaving all Hiren's PE / Ventoy / laptop boot-sector work in the previous conversation).

### 1. First Action — Restore Workspace from Google Drive
Run this once to restore the full non-boot codebase (`battery-waster/`), web suite, GAS backend, imported Drive assets, real Pixel RAW astro triptychs, and design docs into `/home/antigravity/battery-waster`:
```bash
gdrive readonly download 1JqgpcU8fgGdkTnfZMegHSo68pbH-kwQa --out /tmp/battery-waster-core-nonboot-v1.4.tar.gz && \
tar -xzf /tmp/battery-waster-core-nonboot-v1.4.tar.gz -C /home/antigravity && \
ls -la /home/antigravity/battery-waster
```
Then verify the Java 17 / Gradle `:engine` build passes all 13 invariant tests:
```bash
cd /home/antigravity/battery-waster && gradle :engine:build :engine:verifyInvariants --no-daemon
```

### 2. Core Project Inventory (All Inside Restored Workspace)
- **Java 17 / Gradle 8.8 `:engine` (Zero external runtime dependencies, offline Termux / Pixel QPR Terminal ready):**
  - `compositor/HzDitherCompositor.java` — Static 4x4 Bayer (`< 60 Hz` / `<= 90 Hz`), temporal checkerboard strictly `> 90 Hz`, single static click-through swapchain plane + dirty rects.
  - `astro/AstroCaptureConfig.java` & `AstroDoubleExposureProcessor.java` — `<= 4.0 s` sub-exposure, `float32` accumulation, `4–6 px` downward dilation, bottom-up smoothed terrestrial ridge tracker + pinpoint star-centroid counter (`horizon_double_exposure.glsl`, `dither_swap_pass.glsl`).
  - `optics/OpticalStateDelta.java` & `ReciprocalFloatBridge.java` — Max `16x16` async watermark delta JSON (no raw bitmaps over TCP); `FP32 <-> FP16 <-> BF16 <-> INT8` MSE + 90%-cap offload routing.
  - `audio/AcousticLoopGuard.java` — `< 15 ms` RTT, `2–5 Hz` shift, active brickwall limiter.
  - `input/OmniInputRingBuffer.java`, `AdaptiveInputDispatcher.java`, `NfcVesselInputMapper.java` — 256-bit NKRO, 10-Key Tic-Tac-Toe, dual Joy-Con IMU/NFC (`0x057E:0x2007`), dual `[HH:MM:SS:D.5]` clock + desync monitor, O(1) `onEvents()`/`eventHandlers()`.
  - `diag/ConstackingCompendiumLog.java` — Deduplicating compendium logger (`hits`, `lastTimestamp`, `# FORMULATA`, `4–60 FPS` flux).
  - `atb/UnifiedAtbCallstack.java` & `AutoMotionStagnationBreaker.java` — `3->2` autocast retention, `CRAB_WALK`, `CHESS_FORFEIT_DANCE`, 3-loop breakout.
  - `world/RealmKesselMapEngine.java`, `director/L4D2DirectorNpcEngine.java`, `physics/WarlockKnockbackPhysics.java` — 6 non-parallel realms (`Aether/Ether/Ather/Nether/Void/Magic`), 3 roaming L4D2 directors + FFXII Gambit stack, WC3 Warlock knockback/juggle/lava ring-out.
- **Unified Web Suite (`web/`, all wired to `BroadcastChannel('nexus_state_bus')` & `flux_25d_backdrop.js`):**
  - `index.html`, `starlock_zk_duel.html` (v2 fixed P2P commit-reveal + Drag-Curve + State-of-Machine), `bifocal_rubik_refractal.html` (`:8766` WS Hub + Min-FPS flux + Compendium `.LOG` export), `omni_input_overlay.html`, `tactics_25d_4d_chess.html`, `dos_ascii_shuffle_polyglot.html`, `kirby_android_overlay.html`.
- **GAS Backend & Imported Drive Assets:**
  - `gas/Code.gs` — Living-Doc / Sheets / MCP JSON-RPC backend (ready to wire once deployed to `script.google.com`).
  - `drive_imports/agy_websocket_mesh_hub.py` (`:8766`), `py_serve_overlay.py`, `snakepong/`, `pixxl-kirby-hud/` (`KirbyNativeOverlayService.kt`).
  - `scripts/pixel_qpr_terminal_adb_sideload.sh` — Pixel 9 Pro XL Beta QPR Linux Terminal -> host Android APK sideload + `adb reverse tcp:8766`.
  - `handoff_artifacts/` — `BatteryWaster_Master_Roadmap_Handoff.md`, `Astro_Double_Exposure_Goal_Report.md`, `Weekly_Compute_Plan_And_Simulacrum_Design_Doc.md`, `kirby_beachball_pawnch.html`.

### 3. Hardware & Google Drive Anchors
- **Pixel 9 Pro XL:** Tailscale `ajrosespixel-9-pro-xl.giraffa-mirach.ts.net` (`100.88.19.13`), `:8766` WS hub.
- **Pixel 8:** Broken screen; future headless Termux + Tailscale + `:8766` WS node.
- **Google Drive Folders:**
  - `BatteryWaster_Architecture`: `1VJo3sba8D9dNtMdpoIET3iite6tYdQV4`
  - `Internal SharRD Editable 4 Agentics`: `1WogLAhQmhQT7jS7u7_2E5YRqrCH3o65T`
  - `SnakePong-Linux-Portal-Transfer`: `1jAU88Hi9p5Ef0X17maP8p1Tqpv684N-9`
  - `pixxl-kirby-hud`: `1bRd01iblJfBqnqEAGx-ZhRZ5vW3xmd6Q`

### 4. Hard Invariants & Working Rules
1. Acoustic RTT `< 15 ms` with `2–5 Hz` shift & brickwall limiter.
2. Async `<= 16x16` SSH/JSON state deltas (never raw bitmaps over TCP).
3. Static spatial 4x4 Bayer `< 60 Hz` / `<= 90 Hz`; temporal checkerboard strictly `> 90 Hz`.
4. Astro sub-exposures `<= 4.0 s` in `float32` with `4–6 px` downward dilation.
5. Single static click-through overlay plane (no native window-move thrashing).
6. Follow `local-first-triage` & `skills` skills; never run `gdrive mutate share --type anyone` or destructive Drive commands without explicit confirmation.

### 5. Immediate Non-Boot Next Milestones (Pick whichever we want to start first)
1. Wire `WarlockKnockbackPhysics` lava ring-outs & interactive D2 6-Realm overlay into `tactics_25d_4d_chess.html`.
2. Add Web NFC (`NDEFReader`) button to `omni_input_overlay.html` and link `snakepong` (`map_engine.html` / `subsumption_minion_mesh_client.html`) onto `nexus_state_bus`.
3. Port Kirby Bluep FX, attached Emoji Box, and Impermeable Beach-Ball Pawnch into `drive_imports/pixxl-kirby-hud/KirbyNativeOverlayService.kt`.
4. Wire deployed `gas/Code.gs` `/exec` URL once I deploy it on `script.google.com`.

Once you've restored and verified the workspace, give me a 5-line status check and ask which milestone to tackle first.
```
