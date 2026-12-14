# Clanfire

A classic 90s-style top-down oblique 2D Real-Time Strategy game (Warcraft II feel with modern QoL) set in hominid prehistory, built with **TypeScript + Bun** and **HTML5 Canvas 2D**, licensed under **GNU AGPLv3**.

## Features
- **Runs in Any Modern Browser**: Zero-dependency Canvas 2D world & minimap renderer paired with a responsive HTML/CSS HUD and collapsible Debug Toolbar.
- **Click-Optional, Cursor-Targeted Hotkeys**: Aim the cursor anywhere (world or minimap) and press keys to select, box-select (hold `Space`), move, attack-move, gather, set smart rally points, place buildings, and cast abilities—without ever needing to click (traditional mouse clicks and HUD buttons remain active alongside hotkeys).
- **Asymmetric Prehistoric Factions**:
  - **Homo sapiens (The Painted Clans)**: Nimble skirmishers, long-range Atlatl Throwers, Fire-Bearers with *War-Chant* and *Torch Flare*.
  - **Homo neanderthalensis (The Ridge Kin)**: High-HP melee bruisers, Thrusting-Spearmen with *Ambush Lunge*, Elder Trackers with *Snare Trap*, and *Cairn Watchtowers*.
  - **Denisovans (The Highland Crafters)**: Schema-ready stub in `src/data/factions/denisovan.ts` for Faction 3.
- **3-Resource Economy + Choppable Forests**: Gather **Food**, chop **Timber** (depleted forest tiles become passable cleared ground), and mine **Flint/Obsidian**, bounded by Hearth/Shelter supply caps.
- **Deterministic 20 Hz Simulation**: Pure integer/fixed-point simulation (`src/sim/`) with A* pathfinding, local separation steering, 3-state Fog of War, replay verification, and a fair command-issuing Skirmish AI.

## Default Cursor-Targeted Controls (`config/keybinds.json`)

| Action | Default Key | Behavior at Cursor |
| :--- | :--- | :--- |
| **Select / Box-Select** | `Space` (tap / hold) or Left-Click | Tap selects under cursor (`Shift` toggles, double-tap selects all of type). Hold + move mouse draws a live selection box; release to select. |
| **Smart Command** | `E` (or Right-Click) | Context-sensitive: Gather, chop forest, repair, attack enemy, or move to cursor. |
| **Move / Attack-Move** | `Q` / `A` | Explicit Move or Attack-Move / Focus-Fire at cursor. |
| **Patrol / Stop / Hold** | `P` / `S` / `H` | Patrol to cursor, Stop, or Hold Position. |
| **Set Rally Point** | `R` | Sets rally at cursor (on a resource or forest = new workers auto-gather). |
| **Build Mode** | `B` then `H/T/B/K/M` | Shows ghost footprint at cursor; press same key again, `Enter`, or Left-Click to place. |
| **Train / Research** | `Z, X, C, V` | Grid hotkeys for selected building subgroup (or click HUD buttons). |
| **Abilities** | `D, F` | Quick-cast at cursor (configurable `confirmClick` per slot). |
| **Queue Orders** | `Shift` + command | Appends to unit order queue. |
| **Control Groups / Subgroups** | `0–9` / `Tab` | `Ctrl+0–9` assign, `Shift+0–9` append, `Tab` cycles subgroups. |
| **Idle Worker / All Combat** | `.` / `,` | Cycles idle workers or selects all combat units. |
| **Camera Pan** | Arrow Keys / Middle-Drag / Edge-Scroll / Minimap | Pan around the 64×64 River Valley map. |

## Running Locally

### 1. Install Dependencies
```bash
bun install
```

### 2. Start the Browser Dev Server
```bash
bun run dev
# Serves at http://localhost:3000 (override with PORT=8080 bun run dev)
```

Optional URL query parameters for quick debugging:
- `?tutorial=1` — Launch directly into the 11-step *Homo sapiens* interactive tutorial
- `?faction=neanderthal` — Play as Neanderthals
- `?seed=1337` — Set deterministic RNG seed
- `?reveal=1` — Start with Fog of War revealed
- `?observer=1` — Start in AI-vs-AI observer mode

### 3. Build Static Web Bundle
```bash
bun run build
# Outputs static bundle to ./dist/
```

### 4. Tests, Typecheck & Headless Sim Runner
```bash
bun test                                # Full deterministic sim, economy, combat, AI, and hotkey tests
bun run typecheck                       # Strict TypeScript check
bun run headless -- --ticks=600         # Pure headless AI-vs-AI run
```

## Browser Debug API (`window.__clanfire`)
Open DevTools (or inspect via Antigravity's browser) to interact with the live simulation:
```js
window.__clanfire.getSnapshot()                 // Tick, resources, unit/building counts, state hash
window.__clanfire.setPaused(true)               // Pause live loop
window.__clanfire.step(20)                      // Deterministically advance 20 ticks (1s)
window.__clanfire.setSpeed(4)                   // 4x simulation speed
window.__clanfire.setRevealFog(true)            // Reveal full map
window.__clanfire.addResources(0, 500)          // +500 Food/Timber/Flint for Player 0
window.__clanfire.setObserverMode(true)         // Toggle AI-vs-AI observer mode
window.__clanfire.restart({ faction: "neanderthal", seed: 99 })
```

## License
GNU Affero General Public License v3.0 or later ([LICENSE](./LICENSE)).
