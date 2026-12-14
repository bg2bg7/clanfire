import { describe, expect, test } from "bun:test";
import { createRiverValleyMap } from "../src/data/maps/river_valley.ts";
import { getEffectiveNodeYieldPermille } from "../src/sim/economy.ts";
import { SEASON_DURATION_TICKS, getSeasonAtTick } from "../src/sim/seasons.ts";
import { World } from "../src/sim/world.ts";
import {
  MIN_EFFICIENCY_PERMILLE,
  RAW_FLINT_EFFICIENCY_PERMILLE,
  tileToSubCenter,
} from "../src/sim/types.ts";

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

describe("Permanent Efficiency Economy, Hybrid Forests, Quarries & Seasons", () => {
  test("workers gather food and patches decay to a permanent 25% floor without disappearing", () => {
    const world = createTestWorld();
    const p0 = world.players.get(0)!;
    const startFood = p0.resources.food;

    const worker = Array.from(world.units.values()).find((u) => u.owner === 0)!;
    const foodNode = Array.from(world.resources.values()).find(
      (r) => r.resourceType === "food" && r.tx < 15,
    )!;
    // Set small remaining richness pool so we hit the 25% floor during this test
    foodNode.amount = 15;

    world.step([
      {
        type: "gather",
        playerId: 0,
        unitIds: [worker.id],
        resourceId: foodNode.id,
        queue: false,
      },
    ]);

    for (let i = 0; i < 240; i++) world.step();
    expect(p0.resources.food).toBeGreaterThan(startFood);
    // Node must still exist permanently at the 25% floor
    expect(world.resources.has(foodNode.id)).toBe(true);
    expect(foodNode.amount).toBe(0);
    expect(foodNode.efficiencyPermille).toBe(MIN_EFFICIENCY_PERMILLE);
  });

  test("deep forest is permanent (decays to 25% floor), while thin brush clears into passable ground", () => {
    const world = createTestWorld();

    // Permanent deep forest at (3, 17)
    expect(world.map.isDeepForest(3, 17)).toBe(true);
    expect(world.map.isWalkable(3, 17)).toBe(false);
    expect(world.map.getForestEfficiencyPermille(3, 17)).toBe(1000);

    world.map.harvestForest(3, 17, 500);
    expect(world.map.isDeepForest(3, 17)).toBe(true);
    expect(world.map.isWalkable(3, 17)).toBe(false);
    expect(world.map.getForestEfficiencyPermille(3, 17)).toBe(MIN_EFFICIENCY_PERMILLE);

    // Clearable thin brush at (10, 17)
    expect(world.map.isBrush(10, 17)).toBe(true);
    expect(world.map.isForest(10, 17)).toBe(true);
    expect(world.map.isWalkable(10, 17)).toBe(false);

    const taken = world.map.harvestForest(10, 17, 500);
    expect(taken).toBe(80);
    expect(world.map.isForest(10, 17)).toBe(false);
    expect(world.map.getTerrain(10, 17)).toBe("cleared");
    expect(world.map.isWalkable(10, 17)).toBe(true);
  });

  test("Flint outcrops yield 25% raw and 100% once a Flint Camp/Quarry is completed on top", () => {
    const world = createTestWorld();
    const flint = Array.from(world.resources.values()).find(
      (r) => r.resourceType === "flint" && r.tx < 18,
    )!;
    const faction = world.getFactionForPlayer(0);
    const quarryDef = faction.buildings["sapiens_quarry"]!;

    // Raw un-quarried flint yields 25% (Spring flint multiplier is 100%)
    expect(getEffectiveNodeYieldPermille(world, flint, 0)).toBe(RAW_FLINT_EFFICIENCY_PERMILLE);
    expect(world.canPlaceBuildingDef(quarryDef, flint.tx, flint.ty)).toBe(true);

    // Build and complete Flint Camp directly on the outcrop
    const worker = Array.from(world.units.values()).find((u) => u.owner === 0)!;
    world.step([
      {
        type: "build",
        playerId: 0,
        unitIds: [worker.id],
        buildingDefId: "sapiens_quarry",
        tx: flint.tx,
        ty: flint.ty,
        queue: false,
      },
    ]);
    for (let i = 0; i < 220; i++) world.step();

    expect(flint.quarryBuildingId).not.toBeNull();
    const quarry = world.buildings.get(flint.quarryBuildingId!)!;
    expect(quarry.complete).toBe(true);
    // Completed quarry unlocks full 100% extraction (minus any slight decay from immediate mining)
    expect(getEffectiveNodeYieldPermille(world, flint, 0)).toBeGreaterThanOrEqual(950);
  });

  test("predictable 4-season cycle shifts global resource multipliers every 60 seconds", () => {
    expect(getSeasonAtTick(0).season.id).toBe("spring");
    expect(getSeasonAtTick(0).season.multipliers.food).toBe(1200);
    expect(getSeasonAtTick(SEASON_DURATION_TICKS).season.id).toBe("summer");
    expect(getSeasonAtTick(SEASON_DURATION_TICKS).season.multipliers.timber).toBe(1150);
    expect(getSeasonAtTick(SEASON_DURATION_TICKS * 2).season.id).toBe("autumn");
    expect(getSeasonAtTick(SEASON_DURATION_TICKS * 3).season.id).toBe("winter");
    expect(getSeasonAtTick(SEASON_DURATION_TICKS * 3).season.multipliers.food).toBe(750);
    expect(getSeasonAtTick(SEASON_DURATION_TICKS * 3).season.multipliers.flint).toBe(1150);
    expect(getSeasonAtTick(SEASON_DURATION_TICKS * 4).season.id).toBe("spring");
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

  test("workers auto-queue back to their previous gather task or location after finishing a Build command", () => {
    const world = createTestWorld();
    const workers = Array.from(world.units.values()).filter((u) => u.owner === 0);
    const gatherWorker = workers[0]!;
    const idleWorker = workers[1]!;
    idleWorker.x = 6500;
    idleWorker.y = 8500;
    const idleOriginX = idleWorker.x;
    const idleOriginY = idleWorker.y;

    const foodNode = Array.from(world.resources.values()).find(
      (r) => r.resourceType === "food" && r.tx < 15,
    )!;

    // Put worker 0 on Food gathering
    world.step([
      {
        type: "gather",
        playerId: 0,
        unitIds: [gatherWorker.id],
        resourceId: foodNode.id,
        queue: false,
      },
    ]);
    expect(gatherWorker.orders[0]?.kind).toBe("gather");

    // Send both workers (gathering worker + idle worker) to build a Hide Tent
    world.step([
      {
        type: "build",
        playerId: 0,
        unitIds: [gatherWorker.id, idleWorker.id],
        buildingDefId: "sapiens_tent",
        tx: 11,
        ty: 11,
        queue: false,
      },
    ]);

    // Step until Hide Tent completes
    let tentComplete = false;
    for (let i = 0; i < 200; i++) {
      world.step();
      const tent = Array.from(world.buildings.values()).find((b) => b.defId === "sapiens_tent");
      if (tent?.complete) {
        tentComplete = true;
        break;
      }
    }
    expect(tentComplete).toBe(true);

    // One more tick so both builders process completion & enqueue resumeOrder
    world.step();
    expect(
      gatherWorker.orders[0]?.kind === "gather" || gatherWorker.orders[0]?.kind === "returnResource",
    ).toBe(true);
    expect(idleWorker.orders[0]?.kind).toBe("move");
    if (idleWorker.orders[0]?.kind === "move") {
      expect(idleWorker.orders[0].x).toBe(idleOriginX);
      expect(idleWorker.orders[0].y).toBe(idleOriginY);
    }
  });

  test("multiple workers accelerate construction and pay extra resource cost", () => {
    // Compare 1 worker vs 3 workers building an identical Hide Tent (65 Timber, 140 buildTicks)
    const w1 = createTestWorld();
    const w3 = createTestWorld();

    const p1 = w1.players.get(0)!;
    const p3 = w3.players.get(0)!;
    p1.resources.timber = 300;
    p3.resources.timber = 300;

    const u1 = Array.from(w1.units.values()).filter((u) => u.owner === 0)[0]!;
    const u3 = Array.from(w3.units.values()).filter((u) => u.owner === 0).slice(0, 3);

    // Position workers right next to the build site so travel time is identical
    u1.x = 10500;
    u1.y = 11500;
    for (const u of u3) {
      u.x = 10500;
      u.y = 11500;
    }

    w1.step([
      { type: "build", playerId: 0, unitIds: [u1.id], buildingDefId: "sapiens_tent", tx: 11, ty: 11, queue: false },
    ]);
    w3.step([
      {
        type: "build",
        playerId: 0,
        unitIds: u3.map((u) => u.id),
        buildingDefId: "sapiens_tent",
        tx: 11,
        ty: 11,
        queue: false,
      },
    ]);

    let ticks1 = 0;
    let ticks3 = 0;
    for (let i = 1; i <= 200; i++) {
      w1.step();
      w3.step();
      if (ticks1 === 0 && Array.from(w1.buildings.values()).find((b) => b.defId === "sapiens_tent")?.complete) {
        ticks1 = i;
      }
      if (ticks3 === 0 && Array.from(w3.buildings.values()).find((b) => b.defId === "sapiens_tent")?.complete) {
        ticks3 = i;
      }
    }

    expect(ticks1).toBeGreaterThan(0);
    expect(ticks3).toBeGreaterThan(0);
    // 3 workers should finish more than 2x faster than 1 worker
    expect(ticks3 * 2).toBeLessThan(ticks1);

    // 1 worker pays exactly base cost (65 Timber); 3 workers pay extra power-build cost
    const spent1 = 300 - p1.resources.timber;
    const spent3 = 300 - p3.resources.timber;
    expect(spent1).toBe(65);
    expect(spent3).toBeGreaterThan(spent1);
  });
});
