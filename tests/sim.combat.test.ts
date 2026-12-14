import { describe, expect, test } from "bun:test";
import { createRiverValleyMap } from "../src/data/maps/river_valley.ts";
import { World } from "../src/sim/world.ts";
import { FOG_EXPLORED, FOG_UNEXPLORED, FOG_VISIBLE } from "../src/sim/fog.ts";
import { findPath } from "../src/sim/pathfinding.ts";
import { tileToSubCenter } from "../src/sim/types.ts";

function createCombatWorld() {
  return new World({
    seed: 777,
    map: createRiverValleyMap(),
    players: [
      { id: 0, faction: "sapiens", isAI: false },
      { id: 1, faction: "neanderthal", isAI: false },
    ],
  });
}

describe("Pathfinding, Combat, Fog of War & Abilities", () => {
  test("A* finds a valid path across river fords without stepping on water", () => {
    const world = createCombatWorld();
    const path = findPath(world.map, 25, 25, 40, 40, 2000);
    expect(path.length).toBeGreaterThan(5);
    for (const step of path) {
      expect(world.map.isWalkable(step.tx, step.ty)).toBe(true);
    }
  });

  test("3-state Fog of War transitions Unexplored -> Visible -> Explored", () => {
    const world = createCombatWorld();
    expect(world.fog.getState(0, 30, 30)).toBe(FOG_UNEXPLORED);

    const pos = tileToSubCenter(30, 30);
    const scout = world.spawnUnit(0, "sapiens_spear_runner", pos.x, pos.y);
    world.step();
    expect(world.fog.getState(0, 30, 30)).toBe(FOG_VISIBLE);

    world.removeUnit(scout.id);
    world.step();
    expect(world.fog.getState(0, 30, 30)).toBe(FOG_EXPLORED);
  });

  test("ranged projectiles, melee combat, and Cairn Watchtower deal damage and kill targets", () => {
    const world = createCombatWorld();
    const aPos = tileToSubCenter(25, 25);
    const bPos = tileToSubCenter(29, 25);

    const atlatl = world.spawnUnit(0, "sapiens_atlatl", aPos.x, aPos.y);
    const club = world.spawnUnit(1, "neanderthal_club_breaker", bPos.x, bPos.y);

    world.step([
      {
        type: "attackEntity",
        playerId: 0,
        unitIds: [atlatl.id],
        targetId: club.id,
        queue: false,
      },
    ]);

    for (let i = 0; i < 60; i++) world.step();
    expect(club.hp).toBeLessThan(club.maxHp);

    // Cairn Watchtower attacks nearby enemy
    const tower = world.spawnBuilding(1, "neanderthal_cairn", 30, 24, true);
    expect(tower.complete).toBe(true);
    const hpBefore = atlatl.hp;
    for (let i = 0; i < 50; i++) world.step();
    expect(atlatl.hp).toBeLessThan(hpBefore);
  });

  test("abilities (War-Chant, Torch Flare, Ambush Lunge, Snare Trap) execute correctly", () => {
    const world = createCombatWorld();
    const sPos = tileToSubCenter(20, 20);
    const shaman = world.spawnUnit(0, "sapiens_fire_bearer", sPos.x, sPos.y);
    const runner = world.spawnUnit(0, "sapiens_spear_runner", sPos.x + 1000, sPos.y);

    const flarePos = tileToSubCenter(28, 20);
    expect(world.fog.getState(0, 28, 20)).toBe(FOG_UNEXPLORED);

    world.step([
      {
        type: "castAbility",
        playerId: 0,
        unitIds: [shaman.id],
        abilityId: "war_chant",
        x: sPos.x,
        y: sPos.y,
        queue: false,
      },
      {
        type: "castAbility",
        playerId: 0,
        unitIds: [shaman.id],
        abilityId: "torch_flare",
        x: flarePos.x,
        y: flarePos.y,
        queue: false,
      },
    ]);

    expect(runner.warChantTicks).toBeGreaterThan(0);
    expect(world.fog.getState(0, 28, 20)).toBe(FOG_VISIBLE);

    // Neanderthal Ambush Lunge & Snare Trap
    const nPos = tileToSubCenter(40, 20);
    const spearman = world.spawnUnit(1, "neanderthal_spearman", nPos.x, nPos.y);
    const tracker = world.spawnUnit(1, "neanderthal_tracker", nPos.x + 1000, nPos.y);
    const trapPos = tileToSubCenter(42, 20);

    world.step([
      {
        type: "castAbility",
        playerId: 1,
        unitIds: [spearman.id],
        abilityId: "ambush_lunge",
        x: nPos.x,
        y: nPos.y,
        queue: false,
      },
      {
        type: "castAbility",
        playerId: 1,
        unitIds: [tracker.id],
        abilityId: "snare_trap",
        x: trapPos.x,
        y: trapPos.y,
        queue: false,
      },
    ]);

    expect(spearman.ambushLungeTicks).toBeGreaterThan(0);

    // Enemy steps onto snare trap -> snared!
    const victim = world.spawnUnit(0, "sapiens_spear_runner", trapPos.x, trapPos.y);
    world.step();
    expect(victim.snaredTicks).toBeGreaterThan(0);
    expect(world.getEffectiveUnitStats(victim).moveSpeedSubTiles).toBe(0);
  });
});
