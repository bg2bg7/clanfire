import { describe, expect, test } from "bun:test";
import { createRiverValleyMap } from "../src/data/maps/river_valley.ts";
import { World } from "../src/sim/world.ts";
import { tileToSubCenter } from "../src/sim/types.ts";

function createTestWorld() {
  return new World({
    seed: 123,
    map: createRiverValleyMap(),
    players: [
      { id: 0, faction: "sapiens", isAI: false },
      { id: 1, faction: "neanderthal", isAI: false },
    ],
  });
}

describe("Economy, Choppable Forests, Production & Tech", () => {
  test("workers gather food and deposit it at the Central Hearth", () => {
    const world = createTestWorld();
    const p0 = world.players.get(0)!;
    const startFood = p0.resources.food;

    const worker = Array.from(world.units.values()).find((u) => u.owner === 0)!;
    const foodNode = Array.from(world.resources.values()).find(
      (r) => r.resourceType === "food" && r.tx === 5 && r.ty === 8,
    ) ?? Array.from(world.resources.values()).find((r) => r.resourceType === "food" && r.tx < 15)!;

    world.step([
      {
        type: "gather",
        playerId: 0,
        unitIds: [worker.id],
        resourceId: foodNode.id,
        queue: false,
      },
    ]);

    for (let i = 0; i < 200; i++) world.step();
    expect(p0.resources.food).toBeGreaterThan(startFood);
  });

  test("chopping a forest tile depletes it into passable cleared ground", () => {
    const world = createTestWorld();
    // Forest tile at (3, 14) on River Valley
    const tx = 3;
    const ty = 14;
    expect(world.map.isForest(tx, ty)).toBe(true);
    expect(world.map.isWalkable(tx, ty)).toBe(false);

    // Harvest all timber from tile
    const taken = world.map.harvestForest(tx, ty, 500);
    expect(taken).toBe(120);
    expect(world.map.isForest(tx, ty)).toBe(false);
    expect(world.map.getTerrain(tx, ty)).toBe("cleared");
    expect(world.map.isWalkable(tx, ty)).toBe(true);
  });

  test("workers construct buildings, supply increases, and smart rally auto-gathers", () => {
    const world = createTestWorld();
    const p0 = world.players.get(0)!;
    const worker = Array.from(world.units.values()).find((u) => u.owner === 0)!;
    const hearth = Array.from(world.buildings.values()).find((b) => b.owner === 0)!;
    const foodNode = Array.from(world.resources.values()).find(
      (r) => r.resourceType === "food" && r.tx < 15,
    )!;

    // Build a Hide Tent (+6 supply)
    world.step([
      {
        type: "build",
        playerId: 0,
        unitIds: [worker.id],
        buildingDefId: "sapiens_tent",
        tx: 11,
        ty: 11,
        queue: false,
      },
    ]);

    for (let i = 0; i < 220; i++) world.step();
    expect(p0.supplyCap).toBe(12);

    // Set smart rally on Hearth to food node and train a Forager
    const unitsBefore = world.units.size;
    world.step([
      {
        type: "setRally",
        playerId: 0,
        buildingIds: [hearth.id],
        x: foodNode.x,
        y: foodNode.y,
        resourceId: foodNode.id,
      },
      {
        type: "train",
        playerId: 0,
        buildingId: hearth.id,
        unitDefId: "sapiens_forager",
      },
    ]);

    for (let i = 0; i < 150; i++) world.step();
    expect(world.units.size).toBe(unitsBefore + 1);
    const newest = Array.from(world.units.values()).at(-1)!;
    expect(newest.orders[0]?.kind).toBe("gather");
  });

  test("researching Microlith Points increases ranged unit damage", () => {
    const world = createTestWorld();
    const p0 = world.players.get(0)!;
    p0.resources.food = 500;
    p0.resources.timber = 500;
    p0.resources.flint = 500;

    const pit = world.spawnBuilding(0, "sapiens_knapping_pit", 12, 12, true);
    const pos = tileToSubCenter(10, 12);
    const atlatl = world.spawnUnit(0, "sapiens_atlatl", pos.x, pos.y);
    const dmgBefore = world.getEffectiveUnitStats(atlatl).damage;

    world.step([
      {
        type: "research",
        playerId: 0,
        buildingId: pit.id,
        techDefId: "sapiens_microlith",
      },
    ]);

    for (let i = 0; i < 260; i++) world.step();
    expect(p0.researchedTechs.has("sapiens_microlith")).toBe(true);
    expect(world.getEffectiveUnitStats(atlatl).damage).toBe(dmgBefore + 3);
  });
});
