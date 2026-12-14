import { describe, expect, test } from "bun:test";
import { createRiverValleyMap } from "../src/data/maps/river_valley.ts";
import { generateAtlasPixels } from "../src/render/atlas.ts";
import { SkirmishAI } from "../src/sim/ai.ts";
import { tileToSubCenter } from "../src/sim/types.ts";
import { World } from "../src/sim/world.ts";
import {
  EditorState,
  createBlankMap,
  getAllBuildingDefs,
  getAllUnitDefs,
} from "../src/web/editor/editorState.ts";

describe("Denisovans (The Highland Crafters)", () => {
  test("all Denisovan units and buildings have valid sprites in SpriteAtlas", () => {
    const atlas = generateAtlasPixels();
    const denUnits = getAllUnitDefs().filter((u) => u.faction === "denisovan");
    const denBuildings = getAllBuildingDefs().filter((b) => b.faction === "denisovan");
    expect(denUnits.length).toBe(4);
    expect(denBuildings.length).toBe(6);

    for (const u of denUnits) {
      expect(atlas.regions.has(u.spriteKey)).toBe(true);
    }
    for (const b of denBuildings) {
      expect(atlas.regions.has(b.spriteKey)).toBe(true);
    }
  });

  test("Highland Mend heals nearby friendly units and Obsidian Volley deals AoE damage", () => {
    const map = createBlankMap("Denisovan Arena", 32, "grass");
    const world = new World({
      seed: 7,
      map,
      players: [
        { id: 0, faction: "denisovan", isAI: false },
        { id: 1, faction: "sapiens", isAI: false },
      ],
    });

    const p0Pos = tileToSubCenter(14, 14);
    const mystic = world.spawnUnit(0, "denisovan_bone_mystic", p0Pos.x, p0Pos.y);
    const warden = world.spawnUnit(0, "denisovan_blade_warden", p0Pos.x + 800, p0Pos.y);
    warden.hp = 40;

    // Cast Highland Mend -> heals warden by +28 HP (40 -> 68)
    world.step([
      {
        type: "castAbility",
        playerId: 0,
        unitIds: [mystic.id],
        abilityId: "highland_mend",
        x: mystic.x,
        y: mystic.y,
        queue: false,
      },
    ]);
    expect(warden.hp).toBe(68);
    expect(Array.from(world.effects.values()).some((e) => e.kind === "highlandMend")).toBe(true);

    // Spawn two enemy Sapiens units clustered at (17, 14) and cast Obsidian Volley
    const targetPos = tileToSubCenter(17, 14);
    const enemy1 = world.spawnUnit(1, "sapiens_spear_runner", targetPos.x, targetPos.y);
    const enemy2 = world.spawnUnit(1, "sapiens_atlatl", targetPos.x + 500, targetPos.y);
    const e1HpBefore = enemy1.hp;
    const e2HpBefore = enemy2.hp;

    const slinger = world.spawnUnit(0, "denisovan_sling_caster", p0Pos.x, p0Pos.y + 500);
    world.step([
      {
        type: "castAbility",
        playerId: 0,
        unitIds: [slinger.id],
        abilityId: "obsidian_volley",
        x: targetPos.x,
        y: targetPos.y,
        queue: false,
      },
    ]);

    expect(enemy1.hp).toBeLessThan(e1HpBefore);
    expect(enemy2.hp).toBeLessThan(e2HpBefore);
    expect(Array.from(world.effects.values()).some((e) => e.kind === "obsidianVolley")).toBe(true);
  });

  test("Obsidian Spire defends against enemies and researches Highland Stride", () => {
    const map = createBlankMap("Spire Test", 32, "grass");
    const world = new World({
      seed: 19,
      map,
      players: [
        { id: 0, faction: "denisovan", isAI: false },
        { id: 1, faction: "neanderthal", isAI: false },
      ],
    });
    const p0 = world.players.get(0)!;
    p0.resources = { food: 400, timber: 400, flint: 400 };

    world.spawnBuilding(0, "denisovan_workshop", 10, 10, true);
    const spire = world.spawnBuilding(0, "denisovan_spire", 14, 14, true);

    const baseSpeed = world.getEffectiveUnitStats(
      Array.from(world.units.values()).find((u) => u.owner === 0)!,
    ).moveSpeedSubTiles;

    // Enqueue Highland Stride research at the Obsidian Spire
    world.step([
      {
        type: "research",
        playerId: 0,
        buildingId: spire.id,
        techDefId: "denisovan_highland_stride",
      },
    ]);

    // Place an enemy in range of the Obsidian Spire
    const enemyPos = tileToSubCenter(18, 15);
    const enemy = world.spawnUnit(1, "neanderthal_club_breaker", enemyPos.x, enemyPos.y);
    const enemyStartHp = enemy.hp;

    for (let i = 0; i < 230; i++) {
      world.step();
    }

    // Spire fired at enemy AND completed Highland Stride research
    expect(enemy.hp < enemyStartHp || !world.units.has(enemy.id)).toBe(true);
    expect(p0.researchedTechs.has("denisovan_highland_stride")).toBe(true);

    const boostedSpeed = world.getEffectiveUnitStats(
      Array.from(world.units.values()).find((u) => u.owner === 0)!,
    ).moveSpeedSubTiles;
    expect(boostedSpeed).toBe(baseSpeed + 18);
  });

  test("Skirmish AI plays Denisovans end-to-end and Map Editor places Denisovan entities", () => {
    // 1. Headless AI match: Denisovans vs Sapiens
    const world = new World({
      seed: 42,
      map: createRiverValleyMap(),
      players: [
        { id: 0, faction: "denisovan", isAI: true },
        { id: 1, faction: "sapiens", isAI: true },
      ],
    });
    const ai0 = new SkirmishAI(0);
    const ai1 = new SkirmishAI(1);
    for (let i = 0; i < 400; i++) {
      world.step([...ai0.think(world), ...ai1.think(world)]);
    }
    const denBuildings = Array.from(world.buildings.values()).filter((b) => b.owner === 0);
    expect(denBuildings.length).toBeGreaterThanOrEqual(2);

    // 2. Map Editor places Denisovan unit & building cleanly
    const state = new EditorState(createBlankMap("Highland Map", 32, "grass"));
    state.owner = 0;
    state.unitDefId = "denisovan_bone_mystic";
    expect(state.placeUnit(10, 10)).toBe(true);
    state.buildingDefId = "denisovan_spire";
    expect(state.placeBuilding(12, 12)).toBe(true);
    expect(state.map.placedUnits!.length).toBe(1);
    expect(state.map.placedBuildings!.length).toBe(1);
  });
});
