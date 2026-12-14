# Clanfire

A classic 90s-style top-down oblique 2D Real-Time Strategy game (Warcraft II feel with modern QoL) set in hominid prehistory, built with **TypeScript + Bun** and **SDL3 via `bun:ffi`**, licensed under **GNU AGPLv3**.

## Features (Vertical Slice)
- **Click-Optional, Cursor-Targeted Hotkeys**: Aim the cursor anywhere (world or minimap) and press keys to select, box-select (hold `Space`), move, attack-move, gather, set smart rally points, place buildings, and cast abilities—without ever needing to click (traditional mouse clicks remain active alongside hotkeys).
- **Asymmetric Prehistoric Factions**:
  - **Homo sapiens (The Painted Clans)**: Nimble skirmishers, long-range Atlatl Throwers, Fire-Bearers with *War-Chant* and *Torch Flare*.
  - **Homo neanderthalensis (The Ridge Kin)**: High-HP melee bruisers, Thrusting-Spearmen with *Ambush Lunge*, Elder Trackers with *Snare Trap*, and *Cairn Watchtowers*.
  - **Denisovans (The Highland Crafters)**: Schema-ready stub in `src/data/factions/denisovan.ts` for Faction 3.
- **3-Resource Economy + Choppable Forests**: Gather **Food**, chop **Timber** (depleted forest tiles become passable cleared ground), and mine **Flint/Obsidian**, bounded by Hearth/Shelter supply caps.
- **Deterministic 20 Hz Headless Simulation**: Pure integer/fixed-point simulation (`src/sim/`) decoupled from SDL3, with A* pathfinding, local separation steering, 3-state Fog of War, replay verification, and a fair command-issuing Skirmish AI.

## Default Cursor-Targeted Controls (`config/keybinds.json`)

| Action | Default Key | Behavior at Cursor |
| :--- | :--- | :--- |
| **Select / Box-Select** | `Space` (tap / hold) | Tap selects under cursor (`Shift` toggles, double-tap selects all of type). Hold + move mouse draws a live selection box; release to select. |
| **Smart Command** | `E` (or Right-Click) | Context-sensitive: Gather, chop forest, repair, attack enemy, or move to cursor. |
| **Move / Attack-Move** | `Q` / `A` | Explicit Move or Attack-Move / Focus-Fire at cursor. |
| **Patrol / Stop / Hold** | `P` / `S` / `H` | Patrol to cursor, Stop, or Hold Position. |
| **Set Rally Point** | `R` | Sets rally at cursor (on a resource or forest = new workers auto-gather). |
| **Build Mode** | `B` then `H/T/B/K/M` | Shows ghost footprint at cursor; press same key again (or `Enter`) to place. |
| **Train / Research** | `Z, X, C, V` | Grid hotkeys for selected building subgroup. |
| **Abilities** | `D, F` | Quick-cast at cursor (configurable `confirmClick` per slot). |
| **Queue Orders** | `Shift` + command | Appends to unit order queue. |
| **Control Groups / Subgroups** | `0–9` / `Tab` | `Ctrl+0–9` assign, `Shift+0–9` append, `Tab` cycles subgroups. |
| **Idle Worker / All Combat** | `.` / `,` | Cycles idle workers or selects all combat units. |

## Running Locally (Linux & Windows)

### 1. Install Dependencies
```bash
bun install
```

### 2. Ensure SDL3 Shared Library is Available
- **Linux (Arch / Fedora / Debian sid)**: Install `sdl3` / `SDL3` via your package manager.
- **Linux (Ubuntu 24.04 or distros without an SDL3 package)**:
  ```bash
  ./scripts/build-sdl3.sh
  ```
- **Windows (x64)**: Download `SDL3-3.4.22-win32-x64.zip` from [libsdl-org/SDL releases](https://github.com/libsdl-org/SDL/releases) and extract `SDL3.dll` into `./vendor/sdl3/SDL3.dll` (or place it on `PATH` / set `SDL3_LIB_PATH`).

### 3. Launch the Game
```bash
# Default (Homo sapiens vs AI Neanderthals)
bun run start

# Play as Neanderthals against AI Sapiens
bun run start -- --faction=neanderthal --seed=1337
```

### 4. Headless Tests & SDL3 Smoke Test
```bash
bun test                                  # Full deterministic sim, economy, combat, AI, and hotkey test suite
bun run typecheck                         # Strict TypeScript check
bun run src/main.ts --headless-ticks=600  # Pure headless AI-vs-AI run (no SDL3 needed)
bun run smoke:sdl3                        # Headless SDL3 FFI window/renderer/atlas smoke test
```

## License
GNU Affero General Public License v3.0 or later ([LICENSE](./LICENSE)).
