import { describe, expect, test } from "bun:test";
import { World } from "../src/sim/world.ts";
import {
  EditorState,
  createBlankMap,
  createRiverValleyTemplate,
} from "../src/web/editor/editorState.ts";
import { createTemplateTrigger } from "../src/web/editor/triggerEditor.ts";

describe("Map Editor State & Brood War Trigger Engine", () => {
  test("EditorState supports terrain painting, flood fill, entities, locations, and undo/redo", () => {
    const state = new EditorState(createBlankMap("Test Arena", 32, "grass"));

    state.pushUndo();
    state.terrainBrush = "water";
    state.brushSize = 2;
    expect(state.paintTerrain(5, 5)).toBe(true);
    expect(state.getTerrain(5, 5)).toBe("water");
    expect(state.getTerrain(4, 4)).toBe("water");

    // Undo restores grass
    expect(state.undo()).toBe(true);
    expect(state.getTerrain(5, 5)).toBe("grass");
    expect(state.redo()).toBe(true);
    expect(state.getTerrain(5, 5)).toBe("water");

    // Flood fill turns water pond into shallow ford
    state.terrainBrush = "shallow";
    state.brushSize = "fill";
    expect(state.paintTerrain(5, 5)).toBe(true);
    expect(state.getTerrain(5, 5)).toBe("shallow");
    expect(state.getTerrain(4, 4)).toBe("shallow");

    // Place resource, unit, building, and location
    state.resourceType = "food";
    state.resourceAmount = 600;
    expect(state.placeResource(10, 10)).toBe(true);
    expect(state.map.resources.length).toBe(1);

    state.owner = 0;
    state.unitDefId = "sapiens_spear_runner";
    expect(state.placeUnit(12, 12)).toBe(true);
    expect(state.map.placedUnits!.length).toBe(1);

    state.buildingDefId = "sapiens_lodge";
    expect(state.placeBuilding(14, 14)).toBe(true);
    expect(state.map.placedBuildings!.length).toBe(1);

    const loc = state.addLocation(2, 2, 6, 6, "Ambush Zone");
    expect(loc.name).toBe("Ambush Zone");

    // Export / import round-trip
    const json = state.exportJson();
    const state2 = new EditorState(createBlankMap("Empty", 32, "dirt"));
    expect(state2.importJson(json)).toBe(true);
    expect(state2.map.name).toBe("Test Arena");
    expect(state2.map.placedUnits!.length).toBe(1);
    expect(state2.map.placedBuildings!.length).toBe(1);
    expect(state2.map.locations!.some((l) => l.name === "Ambush Zone")).toBe(true);
  });

  test("World spawns pre-placed units/buildings and executes Brood War triggers deterministically", () => {
    const map = createBlankMap("Trigger Test", 32, "grass");
    map.players = [
      {
        id: 0,
        faction: "sapiens",
        isAI: false,
        startingResources: { food: 250, timber: 100, flint: 50 },
        spawnDefaultBase: false,
      },
      {
        id: 1,
        faction: "neanderthal",
        isAI: false,
        startingResources: { food: 100, timber: 100, flint: 50 },
        spawnDefaultBase: false,
      },
    ];
    map.placedBuildings = [{ owner: 0, defId: "sapiens_lodge", tileX: 6, tileY: 6, complete: true }];
    map.placedUnits = [
      { owner: 0, defId: "sapiens_spear_runner", tileX: 16, tileY: 16, hp: 60 },
    ];
    map.locations = [
      { id: "loc_mid", name: "Mid", x1: 14, y1: 14, x2: 18, y2: 18 },
      { id: "loc_east", name: "East", x1: 22, y1: 16, x2: 25, y2: 19 },
    ];
    map.useCustomVictory = true;
    map.triggers = [
      {
        id: "t_bring",
        name: "Bring triggers ambush & switch",
        enabled: true,
        players: [0],
        conditions: [
          {
            kind: "bring",
            playerId: 0,
            unitDefId: "sapiens_spear_runner",
            locationId: "loc_mid",
            compare: "atLeast",
            count: 1,
          },
        ],
        actions: [
          { kind: "displayText", text: "Ambush triggered!", durationSeconds: 5 },
          {
            kind: "createUnit",
            playerId: 1,
            unitDefId: "neanderthal_club_breaker",
            count: 2,
            locationId: "loc_east",
          },
          {
            kind: "orderUnits",
            playerId: 1,
            unitDefId: "any",
            fromLocationId: "loc_east",
            toLocationId: "loc_mid",
            order: "attackMove",
          },
          { kind: "setResources", playerId: 0, resource: "food", op: "add", amount: 150 },
          { kind: "setSwitch", switchIndex: 1, op: "set" },
          { kind: "centerView", locationId: "loc_east" },
        ],
      },
      {
        id: "t_switch_victory",
        name: "Switch 1 + Elapsed 1s grants victory",
        enabled: true,
        players: [0],
        conditions: [
          { kind: "switchIs", switchIndex: 1, state: "set" },
          { kind: "elapsedTime", compare: "atLeast", seconds: 1 },
        ],
        actions: [{ kind: "victory", playerId: 0 }],
      },
    ];

    const world = new World({
      seed: 123,
      map,
      players: [
        { id: 0, faction: "sapiens", isAI: false },
        { id: 1, faction: "neanderthal", isAI: false },
      ],
    });

    // Verify custom starting resources & pre-placed entities
    expect(world.players.get(0)!.resources.food).toBe(250);
    expect(world.buildings.size).toBe(1);
    expect(world.units.size).toBe(1);
    expect(Array.from(world.units.values())[0]!.hp).toBe(60);

    // Tick 1: first trigger fires immediately (unit is in loc_mid)
    world.step();
    expect(world.triggers.getActiveMessages(world.tick).length).toBe(1);
    expect(world.triggers.getActiveMessages(world.tick)[0]!.text).toBe("Ambush triggered!");
    expect(world.players.get(0)!.resources.food).toBe(400);
    expect(world.triggers.switches[1]).toBe(true);
    expect(world.triggers.consumeCameraCenter()).not.toBeNull();

    // Two P2 club breakers were spawned and ordered to attackMove
    const p2Units = Array.from(world.units.values()).filter((u) => u.owner === 1);
    expect(p2Units.length).toBe(2);
    expect(p2Units[0]!.orders[0]?.kind).toBe("attackMove");
    expect(world.winner).toBeNull();

    // Advance to tick 20 (1 second) -> second trigger declares victory for P0
    for (let i = 0; i < 19; i++) {
      world.step();
    }
    expect(world.winner).toBe(0);
  });

  test("Trigger preset templates produce valid triggers for River Valley template", () => {
    const state = new EditorState(createRiverValleyTemplate());
    for (const tpl of ["briefing", "wave", "ambush", "hold_victory"]) {
      const t = createTemplateTrigger(tpl, state);
      expect(t).not.toBeNull();
      expect(t!.conditions.length).toBeGreaterThan(0);
      expect(t!.actions.length).toBeGreaterThan(0);
    }
  });
});
