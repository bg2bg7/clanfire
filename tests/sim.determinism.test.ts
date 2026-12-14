import { describe, expect, test } from "bun:test";
import { createRiverValleyMap } from "../src/data/maps/river_valley.ts";
import { World, type MatchConfig } from "../src/sim/world.ts";
import { SkirmishAI } from "../src/sim/ai.ts";
import { ReplayRecorder, runReplay } from "../src/sim/replay.ts";

describe("Deterministic Simulation & Replay", () => {
  test("two identical matches produce bit-identical state hashes and replay cleanly", () => {
    const config: MatchConfig = {
      seed: 90210,
      map: createRiverValleyMap(),
      players: [
        { id: 0, faction: "sapiens", isAI: true },
        { id: 1, faction: "neanderthal", isAI: true },
      ],
    };

    const worldA = new World(config);
    const aiA0 = new SkirmishAI(0);
    const aiA1 = new SkirmishAI(1);
    const recorder = new ReplayRecorder(config);

    const worldB = new World(config);
    const aiB0 = new SkirmishAI(0);
    const aiB1 = new SkirmishAI(1);

    for (let t = 0; t < 400; t++) {
      const cmdsA = [...aiA0.think(worldA), ...aiA1.think(worldA)];
      recorder.record(t, cmdsA);
      worldA.step(cmdsA);

      const cmdsB = [...aiB0.think(worldB), ...aiB1.think(worldB)];
      worldB.step(cmdsB);
    }

    expect(worldA.computeStateHash()).toBe(worldB.computeStateHash());

    const replay = recorder.finalize(worldA);
    const { matchesHash, world: replayed } = runReplay(replay);
    expect(matchesHash).toBe(true);
    expect(replayed.tick).toBe(400);
    expect(replayed.computeStateHash()).toBe(worldA.computeStateHash());
  });
});
