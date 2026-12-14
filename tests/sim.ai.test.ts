import { describe, expect, test } from "bun:test";
import { createRiverValleyMap } from "../src/data/maps/river_valley.ts";
import { World } from "../src/sim/world.ts";
import { SkirmishAI } from "../src/sim/ai.ts";

describe("Skirmish AI End-to-End Headless Match", () => {
  test("Sapiens AI vs Neanderthal AI gathers, expands buildings, and trains military", () => {
    const world = new World({
      seed: 2026,
      map: createRiverValleyMap(),
      players: [
        { id: 0, faction: "sapiens", isAI: true },
        { id: 1, faction: "neanderthal", isAI: true },
      ],
    });
    const ai0 = new SkirmishAI(0);
    const ai1 = new SkirmishAI(1);

    for (let t = 0; t < 1200; t++) {
      const cmds = [...ai0.think(world), ...ai1.think(world)];
      world.step(cmds);
    }

    const p0Buildings = Array.from(world.buildings.values()).filter((b) => b.owner === 0);
    const p1Buildings = Array.from(world.buildings.values()).filter((b) => b.owner === 1);
    const p0Units = Array.from(world.units.values()).filter((u) => u.owner === 0);
    const p1Units = Array.from(world.units.values()).filter((u) => u.owner === 1);

    expect(p0Buildings.length).toBeGreaterThan(1);
    expect(p1Buildings.length).toBeGreaterThan(1);
    expect(p0Units.length).toBeGreaterThan(4);
    expect(p1Units.length).toBeGreaterThan(4);
  });
});
