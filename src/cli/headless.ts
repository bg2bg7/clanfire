import type { FactionId } from "../data/schema.ts";
import { createRiverValleyMap } from "../data/maps/river_valley.ts";
import { World } from "../sim/world.ts";
import { SkirmishAI } from "../sim/ai.ts";

let faction0: FactionId = "sapiens";
let seed = 42;
let ticks = 600;

for (const arg of Bun.argv.slice(2)) {
  if (arg.startsWith("--faction=")) {
    const f = arg.slice("--faction=".length);
    if (f === "sapiens" || f === "neanderthal" || f === "denisovan") faction0 = f;
  } else if (arg.startsWith("--seed=")) {
    const s = Number(arg.slice("--seed=".length));
    if (!Number.isNaN(s)) seed = s;
  } else if (arg.startsWith("--ticks=")) {
    const t = Number(arg.slice("--ticks=".length));
    if (!Number.isNaN(t) && t > 0) ticks = t;
  }
}

const faction1: FactionId = faction0 === "sapiens" ? "neanderthal" : "sapiens";
const world = new World({
  seed,
  map: createRiverValleyMap(),
  players: [
    { id: 0, faction: faction0, isAI: true },
    { id: 1, faction: faction1, isAI: true },
  ],
});

const ai0 = new SkirmishAI(0);
const ai1 = new SkirmishAI(1);

for (let i = 0; i < ticks; i++) {
  world.step([...ai0.think(world), ...ai1.think(world)]);
}

console.log(
  `Headless run complete: ticks=${world.tick}, units=${world.units.size}, buildings=${world.buildings.size}, winner=${world.winner ?? "none"}, hash=0x${world.computeStateHash().toString(16)}`,
);
