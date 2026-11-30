# BLOCKSPIRE — Ad-Free Block Puzzle Architecture & Game Design Spec

## 1. Vision & Principles
- **Name**: **BLOCKSPIRE** (Package ID: `com.blockspire.puzzle`)
- **Philosophy**: 100% ad-free, 0 trackers, 0 paywalls, 100% offline playable, Play Store ready (APK + AAB).
- **Target**: Feature parity+ with Block Blast with ultra-responsive touch drag-and-drop, juicy visual/audio/haptic feedback, an infinite **Etagen (Floors)** progression system (100 levels per floor, scaling smoothly from easy to hard forever), and 5 creative game modes.
- **Languages**: German (`de`) and English (`en`), auto-detected from locale with manual toggle in Settings.

## 2. Tech Stack
- **Frontend & Game Engine**: TypeScript + Vite + HTML5 High-DPI 2D Canvas (zero framework overhead on the 60/120fps drag & particle loop) + clean modular DOM/CSS views for navigation, Tower Map, Daily Calendar, Stats, Themes, and Settings.
- **Audio**: Pure procedural Web Audio API synthesizer (pentatonic marimba/chime pitch scaling with combos, soft tactile pop/thud, fanfare chords — zero external audio file dependencies).
- **Android Packaging**: Capacitor (`@capacitor/core`, `@capacitor/cli`, `@capacitor/android`, `@capacitor/haptics`, `@capacitor/status-bar`, `@capacitor/app`, `@capacitor/splash-screen`).
- **Testing**: Vitest (unit + simulation tests), Playwright (headless browser end-to-end gameplay & visual inspection), real Gradle APK build + Android Emulator verification.

## 3. Core Gameplay Mechanics (8x8 Grid)
### Board & Tile Model
- Grid size: `8 x 8` (`64` cells).
- Each cell is either `null` (empty) or a `BoardCell`:
  - `color`: block color index (`0..6`: Ruby, Amber, Emerald, Sapphire, Amethyst, Cyan, Coral)
  - `kind`:
    - `'normal'`: standard filled block
    - `'gem'`: block containing a collectible gem (`gemColor`: `0..3`), collected when cleared in a line
    - `'ice'`: frosted block with `hp` (`2` -> cracks to `1` on first line clear -> clears on second line clear)
    - `'crate'`: wooden crate with `hp` (`1` or `2`), takes damage when cleared directly OR when an orthogonally adjacent cell is cleared by a line clear!
    - `'bomb'`: countdown tile with `timer` (integer moves remaining); decrements by 1 on each piece placement; clearing its row/col defuses it for bonus points (`+150`); reaching `0` triggers Bomb Game Over!

### Piece Catalog (~26 Classic + Advanced Polyominoes)
Each piece has `id`, `cells: Array<[row, col]>`, `tier` (`1` easy, `2` medium, `3` hard), `weight`.
- Tier 1 (Easy): `1x1`, `1x2`, `2x1`, `1x3`, `3x1`, `2x2`, small L-3 (4 orientations)
- Tier 2 (Medium): `1x4`, `4x1`, `2x3`, `3x2`, T-4 (4 orientations), L-4 / J-4 (4 orientations), S/Z-4 (2 orientations)
- Tier 3 (Hard): `1x5`, `5x1`, `3x3`, big L-5 (4 orientations), diagonal-2 (2 orientations), diagonal-3 (2 orientations)

### Smart Solvability-Aware 3-Piece Bag Generator
- Deals 3 pieces at a time. New tray spawns once all 3 pieces are placed.
- **Solvability guarantee**: Given current board state, generate candidate trays according to active difficulty weights. Search up to `N` candidates to find a tray that has at least one valid full 3-piece placement sequence (or when board is very crowded, at least 1–2 valid placements) using a fast backtracking check on a cloned board (taking into account intermediate line clears!).
- **Fun / Flow bias**: Lightly favors hands that can complete at least one line when board fill > 45%, mimicking Block Blast's signature "clutch save" feeling without making the game trivial.
- **Deterministic PRNG**: Mulberry32 seeded PRNG so Tower levels and Daily Challenges are 100% reproducible.

### Scoring, Combos, Streaks & All-Clear
- Placement score: `cells.length * 10` (or `cells.length` base * multiplier — let's use clean Block Blast-style readable numbers: `+10` per placed block cell).
- Line clear score:
  - 1 line: `100`
  - 2 lines: `300`
  - 3 lines: `600`
  - 4 lines: `1000`
  - 5+ lines: `1000 + (lines - 4) * 500`
- **Combo Streak**:
  - Clearing >= 1 line increments `combo` (starts at 1, then 2, 3, 4...) and resets `turnsSinceClear = 0` (combo window = **3 placements**, just like Block Blast: if you place 3 pieces without clearing a line, combo resets to 0!).
  - Combo bonus multiplier: line clear points multiplied by `1 + (combo - 1) * 0.5` (rounded to nearest 10).
- **All-Clear (Board Empty after Clear)**: `+500` bonus + celebration event!
- **Bomb Defuse Bonus**: `+150` per bomb cleared.

## 4. Game Modes (5 Modes)
1. **Classic Endless (`classic`)**:
   - Empty 8x8 board, endless score chase, tier weights ramp smoothly with score (0 -> 2000 -> 6000 -> 15000+).
   - Pure, clean Block Blast experience with best score & stats.
2. **Endless Spire / Etagen (`tower`)**:
   - **Infinite Floors (`floor >= 1`)**, **100 Levels per Floor (`levelInFloor: 1..100`)**.
   - Global level index: `globalLevel = (floor - 1) * 100 + levelInFloor`.
   - **Floor Biomes** (cycle every 7 floors with Ascended roman numeral tier for Floor 8+):
     1. Sonnenhof / Sunlit Meadow
     2. Korallenriff / Coral Reef
     3. Bernsteintempel / Amber Temple
     4. Kristallgrotte / Crystal Cavern
     5. Sternwarte / Starlight Observatory
     6. Vulkanschmiede / Magma Forge
     7. Äthergipfel / Aether Peak
   - **Progression Curve**:
     - Floor 1, L1–15: Very easy onboarding (low score goals 250–650 or 4–8 gems, Tier 1+2 pieces, clean open or simple symmetric starter boards, unlimited moves).
     - Floor 1, L16–50: Score + Gem Collect + Multi-Gem objectives, neat starter patterns, gradually higher targets.
     - Floor 1, L51–99: Introduces Ice tiles (`hp: 2`), Combo objectives (e.g. reach 2x/3x combo), Milestone levels every 10th level (L10, L20, ..., L90).
     - Level 100 of every Floor: **Etagen-Boss / Floor Finale** — distinctive symmetrical pattern + multi-objective challenge; beating Level 100 unlocks Floor `F + 1`!
     - Floor 2 (L101–200): Introduces Crate tiles + occasional Move-Limit challenges (generous but strategic move budget) + higher piece tier mix.
     - Floor 3+ (L201–∞): Introduces Bomb tiles in select levels, combined Ice + Gem + Crate puzzles, tighter move budgets on precision levels, smooth logarithmic/asymptotic difficulty scaling so Floor 10 or Floor 50 remains challenging AND solvable!
   - **Objectives per Level** (1 to 3 goals depending on floor/level):
     - `score`: reach target score
     - `gems`: collect N target gems (can be 1 or 2 gem colors; board spawns initial gems and refills gems on new trays if needed so the objective is NEVER soft-locked!)
     - `ice`: shatter all N ice tiles on the board
     - `crates`: break all N crate tiles on the board
     - `lines`: clear N lines
     - `combo`: achieve a combo of at least K
   - **Critical Anti-Softlock Rule**: For `gems` objectives, if total remaining gems on the board + already collected < target, incoming tray pieces carry a gem tag on 1 of their cells so the player can always finish the level!
   - **Star Rating**: 1 star for completion; 2–3 stars based on score / remaining moves / combo efficiency.
3. **Daily Challenge (`daily`)**:
   - Seeded deterministically by local date string `YYYY-MM-DD`.
   - Special curated puzzle archetype rotating by day-of-week (e.g. Gem Hunt, Ice Breaker, Bomb Squad, Combo Master, Score Sprint, Crate Smash, Grand Mix).
   - Tracks completed dates in a calendar view and Daily Streak counter.
4. **Blast Rush (`rush`)**:
   - High-energy arcade endless mode!
   - Every 4th piece placement spawns a **Countdown Bomb** (starts at 10 moves, scales down gently to 7 moves as score grows) on one of the placed cells.
   - Defusing bombs awards `+150` bonus + fills a Fever multiplier! Surviving longer climbs your Blast Rush High Score.
5. **Zen Garden (`zen`)**:
   - Stress-free endless mode with unlimited **Undo** (history stack up to 10 moves) + **1 Rotate per Tray** button (rotates a selected tray piece 90° clockwise) + **Refresh Tray** option when stuck, allowing pure relaxation.

## 5. UX, Touch Physics & Visual Polish
- **Canvas Layout**: Responsive portrait-first layout (scales cleanly from 360x640 Android phones up to tablets & desktop viewports, keeping a crisp centered aspect ratio).
- **Touch Dragging**:
  - `pointerdown` on tray piece -> lifts piece smoothly to 1:1 board cell scale.
  - For `pointerType === 'touch'`, lift offset `-76px` (scaled with board cell size, ~1.8 * cellSize) so thumb never hides the piece; for `'mouse'`, subtle `-12px` offset.
  - **Magnetic Snap**: Checks anchor cell and surrounding 3x3 offsets within `0.65 * cellSize` Euclidean distance, picking the closest valid placement!
  - **Anticipation Preview**: When snapped to a valid placement, computes which rows and columns would clear and highlights all cells in those rows/cols with a glowing pulse!
- **Juice & Animation**:
  - Smooth spring-out return if dropped on invalid spot.
  - Place pop animation (cell scales 0.85 -> 1.06 -> 1.0).
  - Row/column clear wave: cells pop sequentially along the line with glowing particles & burst shards.
  - Floating score & callout text (`+300`, `COMBO x3!`, `AMAZING!`, `ALL CLEAR! +500`).
  - Subtle screen micro-shake on multi-line (3+) clears and all-clears.
- **6 Unlockable Visual Themes** (100% Free, earned by gameplay):
  1. `midnight` — Midnight Neon (unlocked default)
  2. `woodcraft` — Warm Woodcraft (unlock: reach 1,500 score in Classic or Level 10 in Tower)
  3. `sakura` — Sakura Pastel (unlock: reach Level 25 in Tower or 1 Daily Challenge)
  4. `arctic` — Arctic Crystal (unlock: clear 100 total lines or Level 50)
  5. `retro` — Synthwave Arcade (unlock: reach Combo x4 or Blast Rush 2,000)
  6. `accessible` — High-Contrast Accessible (unlocked default for accessibility!)
- **Colorblind Symbols Toggle**: Draws crisp geometric micro-icons (circle, triangle, diamond, square, star, cross, hex) subtly inside each block color when enabled.

## 6. Architecture Directory Structure
```
/
├── package.json
├── tsconfig.json
├── vite.config.ts
├── capacitor.config.ts
├── index.html
├── DESIGN_SPEC.md
├── PRIVACY_POLICY.md
├── PLAY_STORE_GUIDE.md
├── src/
│   ├── main.ts
│   ├── engine/
│   │   ├── types.ts
│   │   ├── prng.ts
│   │   ├── pieces.ts
│   │   ├── board.ts
│   │   ├── generator.ts
│   │   ├── tower.ts
│   │   ├── daily.ts
│   │   ├── gameSession.ts
│   │   └── __tests__/
│   │       ├── engine.test.ts
│   │       └── simulation.test.ts
│   ├── audio/
│   │   └── synth.ts
│   ├── haptics/
│   │   └── haptics.ts
│   ├── storage/
│   │   └── persistence.ts
│   ├── i18n/
│   │   └── translations.ts
│   ├── themes/
│   │   └── themes.ts
│   ├── achievements/
│   │   └── achievements.ts
│   ├── renderer/
│   │   ├── gameCanvas.ts
│   │   └── particles.ts
│   └── ui/
│       ├── app.ts
│       └── styles.css
├── tests/
│   └── e2e/ (Playwright empirical tests)
└── android/ (Capacitor Android project)
```
