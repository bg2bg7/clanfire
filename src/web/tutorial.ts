import type { InputController, Modifiers } from "../input/controller.ts";
import type { PlayerId, SimCommand } from "../sim/types.ts";
import type { World } from "../sim/world.ts";

export type TutorialMode = "sapiens" | "hotkeys";

export interface TutorialStepContext {
  /** Key actions observed while on the current step (e.g. "key:Period", "cmd:move", "queue:move"). */
  observedActions: ReadonlySet<string>;
}

export interface TutorialStep {
  id: string;
  title: string;
  objective: string;
  hint: string;
  /** Returns true when this step's condition is satisfied. */
  isComplete: (
    world: World,
    input: InputController,
    playerId: PlayerId,
    ctx: TutorialStepContext,
  ) => boolean;
}

export interface TutorialStateSnapshot {
  active: boolean;
  mode: TutorialMode;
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
    title: "3. Harvest Timber & Clear Brush",
    objective: "Send a Forager to chop a nearby Forest or Brush tile.",
    hint: "Deep Forests are permanent barriers (decaying to 25% yield); thin Brush tiles chop down into walkable flanking paths!",
    isComplete: (world, _input, playerId) =>
      hasUnitWithOrder(world, playerId, (u) => {
        if (u.defId !== "sapiens_forager") return false;
        if (u.carryingType === "timber" && u.carryingAmount > 0) return true;
        return u.orders[0]?.kind === "gatherForest";
      }),
  },
  {
    id: "mine_flint",
    title: "4. Gather Flint (Build a Flint Camp)",
    objective: "Send a Forager to mine a grey Flint outcrop (or build a Flint Camp with B → Q).",
    hint: "Raw Flint yields 25%; build a Flint Camp (B → Q) directly on the outcrop for 100% yield! Patches never disappear, flooring at 25%.",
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

export const HOTKEY_TUTORIAL_STEPS: readonly TutorialStep[] = [
  {
    id: "hk_idle_worker",
    title: "1. Idle Worker (.)",
    objective: "Press '.' (Period) to select an idle worker and center the camera.",
    hint: "Works in Firefox too—Quick Find is suppressed while playing. Press '.' repeatedly to cycle through idle workers.",
    isComplete: (world, input, _pid, ctx) =>
      ctx.observedActions.has("key:Period") && input.selection.getSelectedUnits(world).length > 0,
  },
  {
    id: "hk_smart_command",
    title: "2. Cursor Smart Command (E)",
    objective: "Aim at a resource, forest, or ground and press E (no clicking needed!).",
    hint: "E is Clanfire's click-free context command: it gathers, chops, attacks, repairs, or moves to wherever your cursor points.",
    isComplete: (_world, _input, _pid, ctx) => ctx.observedActions.has("key:KeyE"),
  },
  {
    id: "hk_space_box",
    title: "3. Click-Free Box-Select (Space)",
    objective: "Hold Space, sweep the cursor across 2+ units, and release Space.",
    hint: "Tap Space to select one unit under cursor (double-tap selects same type). Hold Space + move mouse draws a selection box without clicking.",
    isComplete: (world, input, _pid, ctx) =>
      ctx.observedActions.has("keyUp:Space") && input.selection.getSelectedUnits(world).length >= 2,
  },
  {
    id: "hk_combat_and_tab",
    title: "4. All Combat (,) & Subgroups (Tab)",
    objective: "Press ',' to select all combat units, then press Tab to cycle subgroups.",
    hint: "Notice the unit icons and health/cooldown bars in the bottom HUD! Tab switches which unit type's abilities are active.",
    isComplete: (_world, _input, _pid, ctx) =>
      ctx.observedActions.has("key:Comma") && ctx.observedActions.has("key:Tab"),
  },
  {
    id: "hk_control_groups",
    title: "5. Control Groups (Ctrl+1 / Alt+1 & 1)",
    objective: "Assign your selection to Group 1 with Ctrl+1 (or Alt+1), then recall it with 1.",
    hint: "Firefox tip: use Alt+1 (or Ctrl+1) to assign Group 1, Shift+1 to append, and 1 to select (double-tap 1 centers camera).",
    isComplete: (_world, input, _pid, ctx) =>
      input.selection.getGroupIds(1).length > 0 && ctx.observedActions.has("recallGroup:1"),
  },
  {
    id: "hk_move_and_queue",
    title: "6. Move (Q) & Queue Orders (Shift+Q / Shift+E)",
    objective: "Press Q to move, then hold Shift and press Q (or E) elsewhere to queue a second order.",
    hint: "Firefox-safe queueing: use Shift+Q or Shift+E instead of Shift+Right-Click (which Firefox reserves for its native menu).",
    isComplete: (world, _input, playerId, ctx) =>
      ctx.observedActions.has("queuedCommand") ||
      hasUnitWithOrder(world, playerId, (u) => u.orders.length >= 2),
  },
  {
    id: "hk_attack_move_patrol",
    title: "7. Attack-Move (A) & Patrol (P)",
    objective: "With combat units selected, issue Attack-Move (A) or Patrol (P) at the cursor.",
    hint: "A marches units while auto-engaging enemies along the way. P patrols back and forth between their current spot and the cursor.",
    isComplete: (_world, _input, _pid, ctx) =>
      ctx.observedActions.has("cmd:attackMove") || ctx.observedActions.has("cmd:patrol"),
  },
  {
    id: "hk_hold_and_stop",
    title: "8. Hold Position (H) & Stop (S)",
    objective: "Press H to Hold Position, then press S to Stop.",
    hint: "Hold Position (H) lets units attack enemies in range without chasing them out of formation. Stop (S) cancels all queued orders.",
    isComplete: (_world, _input, _pid, ctx) =>
      ctx.observedActions.has("cmd:holdPosition") && ctx.observedActions.has("cmd:stop"),
  },
  {
    id: "hk_abilities",
    title: "9. Quick-Cast Abilities (D & F)",
    objective: "Select your Fire-Bearer and cast War-Chant (D) or Torch Flare (F at cursor).",
    hint: "Press ',' then Tab until Fire-Bearer is the active subgroup, then press D (buffs nearby allies) or aim and press F (reveals fog).",
    isComplete: (world, _input, playerId, ctx) => {
      if (ctx.observedActions.has("cmd:castAbility")) return true;
      for (const e of world.effects.values()) {
        if (e.owner === playerId && e.kind === "torchFlare") return true;
      }
      for (const u of world.units.values()) {
        if (u.owner === playerId && u.warChantTicks > 0) return true;
      }
      return false;
    },
  },
  {
    id: "hk_build_mode",
    title: "10. Build Grid (B → H/T/B/K/M)",
    objective: "Select a Forager (.), press B → T, aim on open ground, and press T or Enter to place a Hide Tent.",
    hint: "Build hotkeys: H = Hearth, T = Tent, B = Lodge, K = Knapping Pit, M = Totem Mound. Press Esc to cancel placement.",
    isComplete: (world, _input, playerId, ctx) =>
      ctx.observedActions.has("cmd:build") || countBuildings(world, playerId, "sapiens_tent") >= 1,
  },
  {
    id: "hk_rally_and_train",
    title: "11. Smart Rally (R) & Production Grid (Z/X/C/V)",
    objective: "Select a building, press R at cursor to set a rally point, and press Z to train a unit.",
    hint: "Rallying a Hearth onto a resource or forest automatically sends newly trained Foragers to gather! Z/X/C/V map to production slots 1–4.",
    isComplete: (_world, _input, _pid, ctx) =>
      ctx.observedActions.has("cmd:setRally") && ctx.observedActions.has("cmd:train"),
  },
];

export class TutorialManager {
  active = false;
  mode: TutorialMode = "sapiens";
  completed = false;
  stepIndex = 0;
  private observedActions = new Set<string>();

  getSteps(): readonly TutorialStep[] {
    return this.mode === "hotkeys" ? HOTKEY_TUTORIAL_STEPS : SAPIENS_TUTORIAL_STEPS;
  }

  start(mode: TutorialMode = "sapiens"): void {
    this.active = true;
    this.mode = mode;
    this.completed = false;
    this.stepIndex = 0;
    this.observedActions.clear();
  }

  stop(): void {
    this.active = false;
    this.completed = false;
    this.stepIndex = 0;
    this.observedActions.clear();
  }

  skipStep(): void {
    if (!this.active || this.completed) return;
    this.stepIndex++;
    this.observedActions.clear();
    if (this.stepIndex >= this.getSteps().length) {
      this.completed = true;
    }
  }

  recordKeyEvent(code: string, mods: Modifiers, cmds: SimCommand[], phase: "down" | "up"): void {
    if (!this.active || this.completed) return;
    if (phase === "down") {
      this.observedActions.add(`key:${code}`);
      if (code.startsWith("Digit") && code.length === 6) {
        const slot = code.charAt(5);
        if (mods.ctrl || mods.alt) {
          this.observedActions.add(`assignGroup:${slot}`);
        } else if (!mods.shift) {
          this.observedActions.add(`recallGroup:${slot}`);
        }
      }
    } else {
      this.observedActions.add(`keyUp:${code}`);
    }
    for (const c of cmds) {
      this.observedActions.add(`cmd:${c.type}`);
      if ("queue" in c && c.queue) {
        this.observedActions.add("queuedCommand");
      }
    }
  }

  getCurrentStep(): TutorialStep | null {
    if (!this.active || this.completed) return null;
    return this.getSteps()[this.stepIndex] ?? null;
  }

  /** Evaluates current step completion; returns true if the step advanced. */
  update(world: World, input: InputController, playerId: PlayerId): boolean {
    if (!this.active || this.completed) return false;
    const steps = this.getSteps();
    const step = steps[this.stepIndex];
    if (!step) {
      this.completed = true;
      return false;
    }
    if (step.isComplete(world, input, playerId, { observedActions: this.observedActions })) {
      this.stepIndex++;
      this.observedActions.clear();
      if (this.stepIndex >= steps.length) {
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
      mode: this.mode,
      completed: this.completed,
      stepIndex: this.stepIndex,
      totalSteps: this.getSteps().length,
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

/** Backwards-compatible alias for the Homo sapiens tutorial manager. */
export class SapiensTutorial extends TutorialManager {}
