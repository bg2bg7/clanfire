import { describe, expect, test } from "bun:test";
import { createRiverValleyMap } from "../src/data/maps/river_valley.ts";
import { InputController, type Modifiers } from "../src/input/controller.ts";
import { World } from "../src/sim/world.ts";
import { HOTKEY_TUTORIAL_STEPS, TutorialManager } from "../src/web/tutorial.ts";

const NO_MODS: Modifiers = { shift: false, ctrl: false, alt: false };

function pressKey(
  input: InputController,
  tutorial: TutorialManager,
  world: World,
  code: string,
  mods: Modifiers = NO_MODS,
  nowMs = 100,
) {
  const cmds = input.onKeyDown(code, mods, world, nowMs);
  tutorial.recordKeyEvent(code, mods, cmds, "down");
  if (cmds.length > 0) world.step(cmds);
  return cmds;
}

describe("Firefox-Safe Hotkeys Tutorial", () => {
  test("walks through all 11 hotkey steps including Alt+1 control groups and Shift+Q queueing", () => {
    const world = new World({
      seed: 42,
      map: createRiverValleyMap(),
      players: [
        { id: 0, faction: "sapiens", isAI: false },
        { id: 1, faction: "neanderthal", isAI: true },
      ],
    });
    const p0 = world.players.get(0)!;
    p0.resources.food = 500;
    p0.resources.timber = 500;
    p0.resources.flint = 500;

    // Sandbox setup
    world.spawnBuilding(0, "sapiens_lodge", 12, 11, true);
    world.spawnBuilding(0, "sapiens_tent", 6, 12, true);
    world.spawnUnit(0, "sapiens_spear_runner", 11500, 10500);
    world.spawnUnit(0, "sapiens_atlatl", 11900, 9800);
    const fb = world.spawnUnit(0, "sapiens_fire_bearer", 12700, 9800);

    const input = new InputController(0);
    const tutorial = new TutorialManager();
    tutorial.start("hotkeys");

    expect(tutorial.getCurrentStep()?.id).toBe("hk_idle_worker");

    // 1. Idle Worker (.)
    pressKey(input, tutorial, world, "Period");
    expect(tutorial.update(world, input, 0)).toBe(true);
    expect(tutorial.getCurrentStep()?.id).toBe("hk_smart_command");

    // 2. Smart Command (E)
    input.updateCursor({ worldX: 15000, worldY: 15000, screenX: 200, screenY: 200, overMinimap: false }, 200);
    pressKey(input, tutorial, world, "KeyE", NO_MODS, 200);
    expect(tutorial.update(world, input, 0)).toBe(true);
    expect(tutorial.getCurrentStep()?.id).toBe("hk_space_box");

    // 3. Space hold + sweep box-select
    input.updateCursor({ worldX: 10000, worldY: 9000, screenX: 100, screenY: 100, overMinimap: false }, 300);
    pressKey(input, tutorial, world, "Space", NO_MODS, 300);
    input.updateCursor({ worldX: 14000, worldY: 12000, screenX: 300, screenY: 300, overMinimap: false }, 500);
    const upCmds = input.onKeyUp("Space", NO_MODS, world, 520);
    tutorial.recordKeyEvent("Space", NO_MODS, upCmds, "up");
    expect(tutorial.update(world, input, 0)).toBe(true);
    expect(tutorial.getCurrentStep()?.id).toBe("hk_combat_and_tab");

    // 4. All Combat (,) & Subgroup Cycling (Tab)
    pressKey(input, tutorial, world, "Comma", NO_MODS, 600);
    pressKey(input, tutorial, world, "Tab", NO_MODS, 650);
    expect(tutorial.update(world, input, 0)).toBe(true);
    expect(tutorial.getCurrentStep()?.id).toBe("hk_control_groups");

    // 5. Control Groups using Firefox-safe Alt+1 & 1
    pressKey(input, tutorial, world, "Digit1", { shift: false, ctrl: false, alt: true }, 700);
    expect(input.selection.getGroupIds(1).length).toBeGreaterThan(0);
    input.selection.clear();
    pressKey(input, tutorial, world, "Digit1", NO_MODS, 750);
    expect(tutorial.update(world, input, 0)).toBe(true);
    expect(tutorial.getCurrentStep()?.id).toBe("hk_move_and_queue");

    // 6. Move (Q) & Queue Orders (Shift+Q — no Shift+Right-Click needed!)
    input.updateCursor({ worldX: 16000, worldY: 12000, screenX: 400, screenY: 250, overMinimap: false }, 800);
    pressKey(input, tutorial, world, "KeyQ", NO_MODS, 800);
    input.updateCursor({ worldX: 18000, worldY: 14000, screenX: 450, screenY: 300, overMinimap: false }, 850);
    pressKey(input, tutorial, world, "KeyQ", { shift: true, ctrl: false, alt: false }, 850);
    expect(tutorial.update(world, input, 0)).toBe(true);
    expect(tutorial.getCurrentStep()?.id).toBe("hk_attack_move_patrol");

    // 7. Attack-Move (A)
    pressKey(input, tutorial, world, "KeyA", NO_MODS, 900);
    expect(tutorial.update(world, input, 0)).toBe(true);
    expect(tutorial.getCurrentStep()?.id).toBe("hk_hold_and_stop");

    // 8. Hold Position (H) & Stop (S)
    pressKey(input, tutorial, world, "KeyH", NO_MODS, 950);
    pressKey(input, tutorial, world, "KeyS", NO_MODS, 1000);
    expect(tutorial.update(world, input, 0)).toBe(true);
    expect(tutorial.getCurrentStep()?.id).toBe("hk_abilities");

    // 9. Quick-Cast Ability (D on Fire-Bearer)
    input.selection.set([fb.id], world);
    pressKey(input, tutorial, world, "KeyD", NO_MODS, 1050);
    expect(tutorial.update(world, input, 0)).toBe(true);
    expect(tutorial.getCurrentStep()?.id).toBe("hk_build_mode");

    // 10. Build Mode (B -> T -> T)
    pressKey(input, tutorial, world, "Period", NO_MODS, 1100);
    input.updateCursor({ worldX: 16500, worldY: 9500, screenX: 320, screenY: 200, overMinimap: false }, 1150);
    pressKey(input, tutorial, world, "KeyB", NO_MODS, 1150);
    pressKey(input, tutorial, world, "KeyT", NO_MODS, 1200);
    pressKey(input, tutorial, world, "KeyT", NO_MODS, 1250);
    expect(tutorial.update(world, input, 0)).toBe(true);
    expect(tutorial.getCurrentStep()?.id).toBe("hk_rally_and_train");

    // 11. Smart Rally (R) & Production Grid (Z)
    const hearth = Array.from(world.buildings.values()).find(
      (b) => b.owner === 0 && b.defId === "sapiens_hearth",
    )!;
    input.selection.set([hearth.id], world);
    pressKey(input, tutorial, world, "KeyR", NO_MODS, 1300);
    pressKey(input, tutorial, world, "KeyZ", NO_MODS, 1350);
    expect(tutorial.update(world, input, 0)).toBe(true);
    expect(tutorial.completed).toBe(true);
    expect(tutorial.stepIndex).toBe(HOTKEY_TUTORIAL_STEPS.length);
  });
});
