<p align="center">
  <img src="docs/assets/clanfire-logo.png" alt="CLANFIRE — Prehistoric Hominid RTS (100% Procedural Pixel Art)" width="708" />
</p>

# Clanfire

**[Play Live on GitHub Pages](https://bg2bg7.github.io/clanfire/)** · **[Homo sapiens Tutorial](https://bg2bg7.github.io/clanfire/?tutorial=sapiens)** · **[Hotkeys Tutorial](https://bg2bg7.github.io/clanfire/?tutorial=hotkeys)**

A classic 90s-style top-down oblique 2D Real-Time Strategy game (Warcraft II feel with modern QoL) set in hominid prehistory, built with **TypeScript + Bun** and **HTML5 Canvas 2D**, licensed under **GNU AGPLv3**.

> **100% Programmatic Pixel Art — No Diffusion Models Used:**
> Every sprite, icon, showcase graphic, and the **CLANFIRE** logo above is generated deterministically in pure TypeScript code using pixel-buffer math (`src/render/atlas.ts` and `scripts/generate-readme-assets.ts`). **No diffusion models or generative image AI tools were used** anywhere in this repository. Regenerate all README graphics anytime with `bun run assets:readme`.

## Asymmetric Prehistoric Factions

### <img src="docs/assets/icons/sapiens_hearth.png" alt="Central Hearth" width="24" height="24" align="absmiddle" /> Homo sapiens — *The Painted Clans*
Nimble skirmishers, long-range Atlatl Throwers, and Fire-Bearers with **War-Chant** and **Torch Flare** (plus a built-in 11-step interactive tutorial).

![Homo sapiens units and buildings](docs/assets/sapiens-showcase.png)

### <img src="docs/assets/icons/neanderthal_hearth.png" alt="Stone Hearth" width="24" height="24" align="absmiddle" /> Homo neanderthalensis — *The Ridge Kin*
High-HP melee bruisers, Thrusting-Spearmen with **Ambush Lunge**, Elder Trackers with **Snare Trap**, and **Cairn Watchtowers**.

![Homo neanderthalensis units and buildings](docs/assets/neanderthal-showcase.png)

### <img src="docs/assets/icons/denisovan_hearth.png" alt="Highland Hearth" width="24" height="24" align="absmiddle" /> Denisovans — *The Highland Crafters*
Elite prehistoric artisans featuring Blade-Wardens, Obsidian Slingers with **Obsidian Volley**, Bone-Mystics with **Highland Mend**, and defensive **Obsidian Spires**.

![Denisovans units and buildings](docs/assets/denisovan-showcase.png)

## 3-Resource Economy & Choppable Forests

| Icon | Resource | Role |
| :---: | :--- | :--- |
| <img src="docs/assets/icons/res_food.png" alt="Food" width="32" height="32" /> | **Food** | Trains workers, clan fighters, and funds upgrades. |
| <img src="docs/assets/icons/tile_forest.png" alt="Timber" width="32" height="32" /> | **Timber** | Chopped directly from forest tiles; depleted forests become passable, buildable cleared ground. |
| <img src="docs/assets/icons/res_flint.png" alt="Flint" width="32" height="32" /> | **Flint / Obsidian** | Fuels ranged weapons, defensive cairns, and stone-age tech upgrades. |

![Resources and terrain tiles](docs/assets/resources-showcase.png)

## Features
- **Runs in Any Modern Browser**: Zero-dependency Canvas 2D world & minimap renderer paired with a responsive HTML/CSS HUD, collapsible Debug Toolbar, and an 11-step *Homo sapiens* tutorial.
- **Click-Optional, Cursor-Targeted Hotkeys**: Aim the cursor anywhere (world or minimap) and press keys to select, box-select (hold `Space`), move, attack-move, gather, set smart rally points, place buildings, and cast abilities—without ever needing to click (traditional mouse clicks and HUD buttons remain active alongside hotkeys).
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
| **Queue Orders** | `Shift` + `Q` / `E` / `A` / `P` | Appends to unit order queue (Firefox-safe; avoids `Shift+Right-Click`). |
| **Control Groups / Subgroups** | `0–9` / `Tab` | `Ctrl+0–9` or `Alt+0–9` assign (Firefox-safe), `Shift+0–9` append, `Tab` cycles subgroups. |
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

### 3. Build Static Web Bundle & Regenerate README Assets
```bash
bun run build          # Outputs static bundle to ./dist/
bun run assets:readme  # Regenerates programmatic pixel-art PNGs in ./docs/assets/
```

### 4. Tests, Typecheck & Headless Sim Runner
```bash
bun test                                # Full deterministic sim, economy, combat, AI, hotkey, and tutorial tests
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
window.__clanfire.startTutorial()               // Start the 11-step Homo sapiens tutorial
window.__clanfire.restart({ faction: "neanderthal", seed: 99 })
```

## License
GNU Affero General Public License v3.0 or later ([LICENSE](./LICENSE)).
