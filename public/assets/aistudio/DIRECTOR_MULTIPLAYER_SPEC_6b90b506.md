# wordWord wordSearch — Phase 2 Design Spec: Turnless Platter, Whose Line Scoring & L4D2/Diablo II Director

## 1. Current State (Live in Portal Hub)
- Served directly at `/wordsearch/index.html` inside `pixxl-portal` (`:8088`).
- Playable 8-directional word search with smart letter-overlap placement, dynamic grid sizing (10×10 to 16×16), theme presets, custom comma-separated map generator frontend, mouse/touch drag selection, hints, and victory summary.

---

## 2. Turnless Shared Platter ("Draw with Friends + Minds")
- **Zero Turns:** No turn locks or waiting queues. Every connected player shares the same live platter and can drag-highlight words or draw freeform strokes simultaneously.
- **State Sync (Low-Bandwidth Delta Bus):**
  - `GET /api/wordsearch/stream` (SSE) broadcasts lightweight stroke & word-claim deltas (`{playerId, color, cells: [[r,c],...], word?, styleAward?}`).
  - `POST /api/wordsearch/stroke` accepts live highlight drags and word claims with optimistic local rendering + stateless snap-sync (same `⟐↻⚡ → ∿◬▦` pattern as Snake Pong).
  - Overlapping highlights blend cleanly (additive translucent ribbons) so two players crossing the same letter create a visible shared-mind intersection.

---

## 3. "Whose Line Is It Anyway?" Freeform Scoring
- *"Where everything's made up and the points don't matter."*
- Instead of rigid competitive elimination, actions trigger playful, improvised awards:
  - Crossing another player's highlight: `+42 Mind-Meld Bonus`
  - Finding a diagonal backwards word: `+1,000 Gravity Defiance Points`
  - Highlighting a funny accidental non-target word: `+777 Serendipity Award`
  - Host / players can tap quick-award buttons to toss arbitrary points or badges onto any player on the platter.

---

## 4. Diablo II Off-Screen Expanding Map + Left 4 Dead 2 AI Director
- **Infinite Chunked Platter (Diablo II Style):**
  - The board is tiled in 12×12 letter chunks keyed by `(cx, cy)`.
  - As any player pans or finds words near the border of an active chunk, adjacent off-screen chunks seamlessly stitch onto the platter—allowing words to span across chunk seams!
- **L4D2-Style AI Director (Pacing State Machine):**
  - Tracks live platter **Intensity** (`words/min`, active players, overlap density, idle dwell):
    - **`BUILD_UP`**: Generates fresh frontier chunks with thematic clusters and mostly forward/vertical vectors.
    - **`PEAK_SWARM`**: Injects dense intersecting diagonal/reverse "boss words" bridging chunk borders + spawns bonus multi-word combos.
    - **`RELAX`**: Opens lower-density scenic chunks with gentle hints and playful filler patterns before ramping back up.
