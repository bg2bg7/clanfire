import { describe, expect, test } from "bun:test";
import { createRiverValleyMap } from "../src/data/maps/river_valley.ts";
import { World } from "../src/sim/world.ts";
import { InputController } from "../src/input/controller.ts";
import { DEFAULT_KEYBINDS } from "../src/input/keybinds.ts";
import { tileToSubCenter } from "../src/sim/types.ts";

const NO_MODS = { shift: false, ctrl: false, alt: false };
const SHIFT = { shift: true, ctrl: false, alt: false };
const CTRL = { shift: false, ctrl: true, alt: false };

function setup() {
  const world = new World({
    seed: 1,
    map: createRiverValleyMap(),
    players: [
      { id: 0, faction: "sapiens", isAI: false },
      { id: 1, faction: "neanderthal", isAI: false },
    ],
  });
  const input = new InputController(0, structuredClone(DEFAULT_KEYBINDS));
  return { world, input };
}

describe("Click-Optional Cursor-Targeted Hotkey Engine", () => {
  test("Space tap selects unit under cursor without clicking, and Q/Shift+Q queues moves", () => {
    const { world, input } = setup();
    const worker = Array.from(world.units.values()).find((u) => u.owner === 0)!;

    // Aim cursor at worker and tap Space
    input.updateCursor(
      { worldX: worker.x, worldY: worker.y, screenX: 100, screenY: 100, overMinimap: false },
      100,
    );
    input.onKeyDown("Space", NO_MODS, world, 100);
    input.onKeyUp("Space", NO_MODS, world, 150);
    expect(input.selection.getIds()).toEqual([worker.id]);

    // Aim at waypoint 1, press Q (Move)
    const wp1 = tileToSubCenter(14, 14);
    input.updateCursor(
      { worldX: wp1.x, worldY: wp1.y, screenX: 220, screenY: 220, overMinimap: false },
      200,
    );
    const cmds1 = input.onKeyDown("KeyQ", NO_MODS, world, 200);
    expect(cmds1).toHaveLength(1);
    expect(cmds1[0]?.type).toBe("move");
    world.step(cmds1);

    // Aim at waypoint 2, press Shift+Q (Queued Move)
    const wp2 = tileToSubCenter(18, 14);
    input.updateCursor(
      { worldX: wp2.x, worldY: wp2.y, screenX: 300, screenY: 220, overMinimap: false },
      250,
    );
    const cmds2 = input.onKeyDown("KeyQ", SHIFT, world, 250);
    world.step(cmds2);

    expect(worker.orders).toHaveLength(2);
    expect(worker.orders[0]?.kind).toBe("move");
    expect(worker.orders[1]?.kind).toBe("move");
  });

  test("Space hold + cursor sweep performs click-free drag-box selection", () => {
    const { world, input } = setup();
    const p0Units = Array.from(world.units.values()).filter((u) => u.owner === 0);
    const minX = Math.min(...p0Units.map((u) => u.x)) - 500;
    const minY = Math.min(...p0Units.map((u) => u.y)) - 500;
    const maxX = Math.max(...p0Units.map((u) => u.x)) + 500;
    const maxY = Math.max(...p0Units.map((u) => u.y)) + 500;

    input.updateCursor(
      { worldX: minX, worldY: minY, screenX: 50, screenY: 50, overMinimap: false },
      100,
    );
    input.onKeyDown("Space", NO_MODS, world, 100);
    // Sweep mouse while holding Space
    input.updateCursor(
      { worldX: maxX, worldY: maxY, screenX: 350, screenY: 350, overMinimap: false },
      300,
    );
    expect(input.dragBox.active).toBe(true);

    input.onKeyUp("Space", NO_MODS, world, 320);
    expect(input.dragBox.active).toBe(false);
    expect(input.selection.getIds().length).toBe(p0Units.length);
  });

  test("click-free build placement: B -> T -> T places Hide Tent at cursor", () => {
    const { world, input } = setup();
    const worker = Array.from(world.units.values()).find((u) => u.owner === 0)!;
    input.selection.set([worker.id], world);

    // Open build menu (B), select Housing (T)
    input.onKeyDown("KeyB", NO_MODS, world, 100);
    expect(input.buildPlacement.menuOpen).toBe(true);

    input.onKeyDown("KeyT", NO_MODS, world, 140);
    expect(input.buildPlacement.buildingDefId).toBe("sapiens_tent");

    // Aim cursor at valid build tile (11, 11) and press T again to place without clicking
    const spot = tileToSubCenter(11, 11);
    input.updateCursor(
      { worldX: spot.x, worldY: spot.y, screenX: 250, screenY: 250, overMinimap: false },
      200,
    );
    const cmds = input.onKeyDown("KeyT", NO_MODS, world, 200);
    expect(cmds).toHaveLength(1);
    expect(cmds[0]?.type).toBe("build");
    if (cmds[0]?.type === "build") {
      expect(cmds[0].buildingDefId).toBe("sapiens_tent");
      expect(cmds[0].tx).toBe(11);
      expect(cmds[0].ty).toBe(11);
    }
  });

  test("control groups 0-9, Tab subgroup cycling, and minimap cursor attack-move", () => {
    const { world, input } = setup();
    const p1 = tileToSubCenter(12, 12);
    const runner = world.spawnUnit(0, "sapiens_spear_runner", p1.x, p1.y);
    const atlatl = world.spawnUnit(0, "sapiens_atlatl", p1.x + 1000, p1.y);

    input.selection.set([runner.id, atlatl.id], world);
    expect(input.selection.getActiveSubgroup(world)).toBe("sapiens_spear_runner");

    // Tab cycles subgroup to Atlatl Thrower
    input.onKeyDown("Tab", NO_MODS, world, 100);
    expect(input.selection.getActiveSubgroup(world)).toBe("sapiens_atlatl");

    // Ctrl+1 assigns group 1, clear, then 1 restores it
    input.onKeyDown("Digit1", CTRL, world, 150);
    input.selection.clear();
    expect(input.selection.getIds()).toHaveLength(0);
    input.onKeyDown("Digit1", NO_MODS, world, 200);
    expect(input.selection.getIds()).toHaveLength(2);

    // Hover over minimap and press A -> Attack-Move to minimap world coordinates
    const mmTarget = tileToSubCenter(50, 50);
    input.updateCursor(
      { worldX: mmTarget.x, worldY: mmTarget.y, screenX: 120, screenY: 700, overMinimap: true },
      250,
    );
    const cmds = input.onKeyDown("KeyA", NO_MODS, world, 250);
    expect(cmds).toHaveLength(1);
    expect(cmds[0]?.type).toBe("attackMove");
    if (cmds[0]?.type === "attackMove") {
      expect(cmds[0].x).toBe(mmTarget.x);
      expect(cmds[0].y).toBe(mmTarget.y);
    }
  });

  test("abilities support quick-cast at cursor and optional confirmClick mode", () => {
    const { world, input } = setup();
    const pos = tileToSubCenter(20, 20);
    const shaman = world.spawnUnit(0, "sapiens_fire_bearer", pos.x, pos.y);
    input.selection.set([shaman.id], world);

    // Slot 1 (KeyF = torch_flare) is quick-cast by default
    const target = tileToSubCenter(25, 20);
    input.updateCursor(
      { worldX: target.x, worldY: target.y, screenX: 300, screenY: 300, overMinimap: false },
      100,
    );
    const quickCmds = input.onKeyDown("KeyF", NO_MODS, world, 100);
    expect(quickCmds).toHaveLength(1);
    expect(quickCmds[0]?.type).toBe("castAbility");

    // Enable confirmClick on slot 1 -> KeyF primes, Left-Click fires
    input.keybinds.abilities.slot1.confirmClick = true;
    const primedCmds = input.onKeyDown("KeyF", NO_MODS, world, 200);
    expect(primedCmds).toHaveLength(0);
    expect(input.pendingAbilityConfirm?.abilityId).toBe("torch_flare");

    const confirmedCmds = input.onMouseDown(1, NO_MODS, world, 240);
    expect(confirmedCmds).toHaveLength(1);
    expect(confirmedCmds[0]?.type).toBe("castAbility");
    expect(input.pendingAbilityConfirm).toBeNull();
  });
});
