import { describe, expect, test } from "bun:test";
import { createRiverValleyMap } from "../src/data/maps/river_valley.ts";
import { InputController } from "../src/input/controller.ts";
import { World } from "../src/sim/world.ts";
import { SAPIENS_TUTORIAL_STEPS, SapiensTutorial } from "../src/web/tutorial.ts";

function makeTutorialWorld(): { world: World; input: InputController; tutorial: SapiensTutorial } {
  const world = new World({
    seed: 42,
    map: createRiverValleyMap(),
    players: [
      { id: 0, faction: "sapiens", isAI: false },
      { id: 1, faction: "neanderthal", isAI: true },
    ],
  });
  const input = new InputController(0);
  const tutorial = new SapiensTutorial();
  tutorial.start();
  return { world, input, tutorial };
}

describe("Homo sapiens Interactive Tutorial", () => {
  test("progresses cleanly through all 11 steps on real simulation state", () => {
    const { world, input, tutorial } = makeTutorialWorld();
    const p0 = world.players.get(0)!;
    // Give comfortable resources for testing all build/tech steps
    p0.resources.food = 1000;
    p0.resources.timber = 1000;
    p0.resources.flint = 1000;

    expect(tutorial.active).toBe(true);
    expect(tutorial.getCurrentStep()?.id).toBe("select_forager");

    // Step 1: Select a Forager (via idle worker hotkey '.')
    input.onKeyDown("Period", { shift: false, ctrl: false, alt: false }, world, 100);
    expect(tutorial.update(world, input, 0)).toBe(true);
    expect(tutorial.getCurrentStep()?.id).toBe("gather_food");

    const workers = Array.from(world.units.values()).filter(
      (u) => u.owner === 0 && u.defId === "sapiens_forager",
    );
    const w0 = workers[0]!;
    const w1 = workers[1]!;
    const w2 = workers[2]!;

    // Step 2: Gather Food
    const foodNode = Array.from(world.resources.values()).find(
      (r) => r.resourceType === "food" && r.tx < 20,
    )!;
    world.step([
      { type: "gather", playerId: 0, unitIds: [w0.id], resourceId: foodNode.id, queue: false },
    ]);
    expect(tutorial.update(world, input, 0)).toBe(true);
    expect(tutorial.getCurrentStep()?.id).toBe("chop_timber");

    // Step 3: Chop Timber
    const forest = world.map.findNearestForest(8, 8, 15)!;
    world.step([
      { type: "gatherForest", playerId: 0, unitIds: [w1.id], tx: forest.tx, ty: forest.ty, queue: false },
    ]);
    expect(tutorial.update(world, input, 0)).toBe(true);
    expect(tutorial.getCurrentStep()?.id).toBe("mine_flint");

    // Step 4: Mine Flint
    const flintNode = Array.from(world.resources.values()).find(
      (r) => r.resourceType === "flint" && r.tx < 20,
    )!;
    world.step([
      { type: "gather", playerId: 0, unitIds: [w2.id], resourceId: flintNode.id, queue: false },
    ]);
    expect(tutorial.update(world, input, 0)).toBe(true);
    expect(tutorial.getCurrentStep()?.id).toBe("train_forager");

    // Step 5: Train a Forager at Central Hearth
    const hearth = Array.from(world.buildings.values()).find(
      (b) => b.owner === 0 && b.defId === "sapiens_hearth",
    )!;
    world.step([
      { type: "train", playerId: 0, buildingId: hearth.id, unitDefId: "sapiens_forager" },
    ]);
    expect(tutorial.update(world, input, 0)).toBe(true);
    expect(tutorial.getCurrentStep()?.id).toBe("build_tent");

    // Step 6: Build Hide Tent
    world.spawnBuilding(0, "sapiens_tent", 12, 12, true);
    expect(tutorial.update(world, input, 0)).toBe(true);
    expect(tutorial.getCurrentStep()?.id).toBe("build_lodge");

    // Step 7: Build Hunter's Lodge (complete)
    const lodge = world.spawnBuilding(0, "sapiens_lodge", 15, 11, true);
    expect(tutorial.update(world, input, 0)).toBe(true);
    expect(tutorial.getCurrentStep()?.id).toBe("train_spear_runner");

    // Step 8: Train Spear-Runner
    world.step([
      { type: "train", playerId: 0, buildingId: lodge.id, unitDefId: "sapiens_spear_runner" },
    ]);
    expect(tutorial.update(world, input, 0)).toBe(true);
    expect(tutorial.getCurrentStep()?.id).toBe("build_knapping_pit");

    // Step 9: Build Knapping Pit
    const pit = world.spawnBuilding(0, "sapiens_knapping_pit", 12, 15, true);
    expect(tutorial.update(world, input, 0)).toBe(true);
    expect(tutorial.getCurrentStep()?.id).toBe("atlatl_and_microlith");

    // Step 10: Research Microlith Points (or train Atlatl)
    world.step([
      { type: "research", playerId: 0, buildingId: pit.id, techDefId: "sapiens_microlith" },
    ]);
    expect(tutorial.update(world, input, 0)).toBe(true);
    expect(tutorial.getCurrentStep()?.id).toBe("fire_bearer_ability");

    // Step 11: Fire-Bearer casts War-Chant
    const fb = world.spawnUnit(0, "sapiens_fire_bearer", 9500, 9500);
    world.step([
      {
        type: "castAbility",
        playerId: 0,
        unitIds: [fb.id],
        abilityId: "war_chant",
        x: fb.x,
        y: fb.y,
        queue: false,
      },
    ]);
    expect(tutorial.update(world, input, 0)).toBe(true);
    expect(tutorial.completed).toBe(true);
    expect(tutorial.stepIndex).toBe(SAPIENS_TUTORIAL_STEPS.length);
  });

  test("skipStep and stop control tutorial lifecycle cleanly", () => {
    const tutorial = new SapiensTutorial();
    tutorial.start();
    expect(tutorial.getSnapshot().stepIndex).toBe(0);
    tutorial.skipStep();
    expect(tutorial.getSnapshot().stepIndex).toBe(1);
    tutorial.stop();
    expect(tutorial.getSnapshot().active).toBe(false);
    expect(tutorial.getSnapshot().currentStep).toBeNull();
  });
});
