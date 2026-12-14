import type { InputController } from "../input/controller.ts";
import type { PlayerId } from "../sim/types.ts";
import type { World } from "../sim/world.ts";

export interface TutorialStep {
  id: string;
  title: string;
  objective: string;
  hint: string;
  /** Returns true when this step's condition is satisfied. */
  isComplete: (world: World, input: InputController, playerId: PlayerId) => boolean;
}

export interface TutorialStateSnapshot {
  active: boolean;
  completed: boolean;
  stepIndex: number;
  totalSteps: number;
  currentStep: {
    id: string;
    title: string;
    objective: string;
    hint: string;
  } | null;
}

function countBuildings(
  world: World,
  playerId: PlayerId,
  defId: string,
  requireComplete = false,
): number {
  let count = 0;
  for (const b of world.buildings.values()) {
    if (b.owner === playerId && b.defId === defId && (!requireComplete || b.complete)) {
      count++;
    }
  }
  return count;
}

function countUnits(world: World, playerId: PlayerId, defId: string): number {
  let count = 0;
  for (const u of world.units.values()) {
    if (u.owner === playerId && u.defId === defId) count++;
  }
  return count;
}

function hasUnitWithOrder(
  world: World,
  playerId: PlayerId,
  predicate: (u: import("../sim/types.ts").UnitEntity) => boolean,
): boolean {
  for (const u of world.units.values()) {
    if (u.owner === playerId && predicate(u)) return true;
  }
  return false;
}

export const SAPIENS_TUTORIAL_STEPS: readonly TutorialStep[] = [
  {
    id: "select_forager",
    title: "1. Command Your Foragers",
    objective: "Select a Homo sapiens Forager.",
    hint: "Press '.' (Idle Worker), or aim at a Forager and press Space / Left-Click.",
    isComplete: (world, input) => {
      const units = input.selection.getSelectedUnits(world);
      return units.some((u) => u.defId === "sapiens_forager");
    },
  },
  {
    id: "gather_food",
    title: "2. Forage for Food",
    objective: "Send a Forager to gather from a Food berry bush.",
    hint: "With a Forager selected, aim at a red berry bush and press E (or Right-Click).",
    isComplete: (world, _input, playerId) =>
      hasUnitWithOrder(world, playerId, (u) => {
        if (u.defId !== "sapiens_forager") return false;
        if (u.carryingType === "food" && u.carryingAmount > 0) return true;
        const o = u.orders[0];
        if (o?.kind === "gather") {
          const node = world.resources.get(o.resourceId);
          return node?.resourceType === "food";
        }
        return false;
      }),
  },
  {
    id: "chop_timber",
    title: "3. Clear Timber",
    objective: "Send a Forager to chop a nearby Forest tile.",
    hint: "Select an idle Forager ('.'), aim at green trees, and press E or Right-Click. Depleted forests turn into buildable ground!",
    isComplete: (world, _input, playerId) =>
      hasUnitWithOrder(world, playerId, (u) => {
        if (u.defId !== "sapiens_forager") return false;
        if (u.carryingType === "timber" && u.carryingAmount > 0) return true;
        return u.orders[0]?.kind === "gatherForest";
      }),
  },
  {
    id: "mine_flint",
    title: "4. Gather Flint",
    objective: "Send a Forager to mine a grey Flint outcrop.",
    hint: "Flint fuels ranged Atlatl weapons, Totem Mounds, and upgrades. Aim at a Flint deposit and press E or Right-Click.",
    isComplete: (world, _input, playerId) =>
      hasUnitWithOrder(world, playerId, (u) => {
        if (u.defId !== "sapiens_forager") return false;
        if (u.carryingType === "flint" && u.carryingAmount > 0) return true;
        const o = u.orders[0];
        if (o?.kind === "gather") {
          const node = world.resources.get(o.resourceId);
          return node?.resourceType === "flint";
        }
        return false;
      }),
  },
  {
    id: "train_forager",
    title: "5. Grow Your Clan",
    objective: "Train a new Forager at your Central Hearth.",
    hint: "Select your Central Hearth, then press Z (or click 'Forager' in the bottom-right command grid).",
    isComplete: (world, _input, playerId) => {
      if (countUnits(world, playerId, "sapiens_forager") >= 5) return true;
      for (const b of world.buildings.values()) {
        if (
          b.owner === playerId &&
          b.defId === "sapiens_hearth" &&
          b.queue.some((q) => q.kind === "unit" && q.defId === "sapiens_forager")
        ) {
          return true;
        }
      }
      return false;
    },
  },
  {
    id: "build_tent",
    title: "6. Raise Supply with a Hide Tent",
    objective: "Start building a Hide Tent (+6 Supply).",
    hint: "Select a Forager, press B for Build Menu, press T for Hide Tent, then aim on open ground and press T, Enter, or Left-Click.",
    isComplete: (world, _input, playerId) => countBuildings(world, playerId, "sapiens_tent") >= 1,
  },
  {
    id: "build_lodge",
    title: "7. Build a Hunter's Lodge",
    objective: "Construct a Hunter's Lodge to train clan warriors.",
    hint: "Select a Forager and press B → B (Hunter's Lodge), then place it on grass or dirt (140 Timber, 25 Flint).",
    isComplete: (world, _input, playerId) =>
      countBuildings(world, playerId, "sapiens_lodge", true) >= 1,
  },
  {
    id: "train_spear_runner",
    title: "8. Train a Spear-Runner",
    objective: "Train a nimble Spear-Runner at your Hunter's Lodge.",
    hint: "Select your Hunter's Lodge and press Z (or click Spear-Runner). Sapiens fighters excel at speed and skirmishing.",
    isComplete: (world, _input, playerId) => {
      if (countUnits(world, playerId, "sapiens_spear_runner") >= 1) return true;
      for (const b of world.buildings.values()) {
        if (
          b.owner === playerId &&
          b.defId === "sapiens_lodge" &&
          b.queue.some((q) => q.kind === "unit" && q.defId === "sapiens_spear_runner")
        ) {
          return true;
        }
      }
      return false;
    },
  },
  {
    id: "build_knapping_pit",
    title: "9. Unlock Ranged Tech",
    objective: "Build a Knapping Pit (100 Timber, 50 Flint).",
    hint: "Select a Forager and press B → K to place a Knapping Pit. It unlocks Atlatl Throwers and ranged upgrades.",
    isComplete: (world, _input, playerId) =>
      countBuildings(world, playerId, "sapiens_knapping_pit", true) >= 1,
  },
  {
    id: "atlatl_and_microlith",
    title: "10. Atlatl Throwers & Microliths",
    objective: "Train an Atlatl Thrower or research Microlith Points.",
    hint: "At Hunter's Lodge press X for an Atlatl Thrower, or at Knapping Pit press Z to research Microlith Points (+3 ranged damage).",
    isComplete: (world, _input, playerId) => {
      const p = world.players.get(playerId);
      if (p?.researchedTechs.has("sapiens_microlith")) return true;
      if (countUnits(world, playerId, "sapiens_atlatl") >= 1) return true;
      for (const b of world.buildings.values()) {
        if (b.owner !== playerId) continue;
        if (
          b.queue.some(
            (q) =>
              (q.kind === "unit" && q.defId === "sapiens_atlatl") ||
              (q.kind === "tech" && q.defId === "sapiens_microlith"),
          )
        ) {
          return true;
        }
      }
      return false;
    },
  },
  {
    id: "fire_bearer_ability",
    title: "11. Fire-Bearer & Clan Abilities",
    objective: "Build a Totem Mound, train a Fire-Bearer, and cast War-Chant (D) or Torch Flare (F).",
    hint: "Build Totem Mound (B → M), train Fire-Bearer (C at Lodge), select them, and press D (War-Chant) or F at cursor (Torch Flare).",
    isComplete: (world, _input, playerId) => {
      for (const e of world.effects.values()) {
        if (e.owner === playerId && e.kind === "torchFlare") return true;
      }
      for (const u of world.units.values()) {
        if (u.owner === playerId && u.warChantTicks > 0) return true;
      }
      return false;
    },
  },
];

export class SapiensTutorial {
  active = false;
  completed = false;
  stepIndex = 0;

  start(): void {
    this.active = true;
    this.completed = false;
    this.stepIndex = 0;
  }

  stop(): void {
    this.active = false;
    this.completed = false;
    this.stepIndex = 0;
  }

  skipStep(): void {
    if (!this.active || this.completed) return;
    this.stepIndex++;
    if (this.stepIndex >= SAPIENS_TUTORIAL_STEPS.length) {
      this.completed = true;
    }
  }

  getCurrentStep(): TutorialStep | null {
    if (!this.active || this.completed) return null;
    return SAPIENS_TUTORIAL_STEPS[this.stepIndex] ?? null;
  }

  /** Evaluates current step completion; returns true if the step advanced. */
  update(world: World, input: InputController, playerId: PlayerId): boolean {
    if (!this.active || this.completed) return false;
    const step = SAPIENS_TUTORIAL_STEPS[this.stepIndex];
    if (!step) {
      this.completed = true;
      return false;
    }
    if (step.isComplete(world, input, playerId)) {
      this.stepIndex++;
      if (this.stepIndex >= SAPIENS_TUTORIAL_STEPS.length) {
        this.completed = true;
      }
      return true;
    }
    return false;
  }

  getSnapshot(): TutorialStateSnapshot {
    const step = this.getCurrentStep();
    return {
      active: this.active,
      completed: this.completed,
      stepIndex: this.stepIndex,
      totalSteps: SAPIENS_TUTORIAL_STEPS.length,
      currentStep: step
        ? {
            id: step.id,
            title: step.title,
            objective: step.objective,
            hint: step.hint,
          }
        : null,
    };
  }
}
