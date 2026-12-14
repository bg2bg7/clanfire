import type { BuildRole } from "../data/schema.ts";

export interface AbilityBinding {
  key: string;
  confirmClick: boolean;
}

export interface KeybindConfig {
  selection: {
    selectOrBoxHold: string;
    cycleSubgroup: string;
    idleWorker: string;
    allCombat: string;
    boxHoldThresholdMs: number;
    doubleTapWindowMs: number;
  };
  commands: {
    smart: string;
    move: string;
    attackMove: string;
    patrol: string;
    stop: string;
    holdPosition: string;
    setRally: string;
    buildMenu: string;
    cancel: string;
    confirm: string;
  };
  productionGrid: string[];
  abilities: {
    slot0: AbilityBinding;
    slot1: AbilityBinding;
  };
  buildGrid: Record<BuildRole, string>;
  camera: {
    panUp: string;
    panDown: string;
    panLeft: string;
    panRight: string;
    centerSelection: string;
  };
}

export const DEFAULT_KEYBINDS: KeybindConfig = {
  selection: {
    selectOrBoxHold: "Space",
    cycleSubgroup: "Tab",
    idleWorker: "Period",
    allCombat: "Comma",
    boxHoldThresholdMs: 160,
    doubleTapWindowMs: 320,
  },
  commands: {
    smart: "KeyE",
    move: "KeyQ",
    attackMove: "KeyA",
    patrol: "KeyP",
    stop: "KeyS",
    holdPosition: "KeyH",
    setRally: "KeyR",
    buildMenu: "KeyB",
    cancel: "Escape",
    confirm: "Enter",
  },
  productionGrid: ["KeyZ", "KeyX", "KeyC", "KeyV"],
  abilities: {
    slot0: { key: "KeyD", confirmClick: false },
    slot1: { key: "KeyF", confirmClick: false },
  },
  buildGrid: {
    townHall: "KeyH",
    housing: "KeyT",
    barracks: "KeyB",
    forge: "KeyK",
    special: "KeyM",
  },
  camera: {
    panUp: "ArrowUp",
    panDown: "ArrowDown",
    panLeft: "ArrowLeft",
    panRight: "ArrowRight",
    centerSelection: "KeyC",
  },
};

import { dirname, join } from "node:path";

export async function loadKeybinds(path = "config/keybinds.json"): Promise<KeybindConfig> {
  try {
    let file = Bun.file(path);
    if (!(await file.exists())) {
      const execPath = join(dirname(process.execPath), path);
      file = Bun.file(execPath);
      if (!(await file.exists())) return structuredClone(DEFAULT_KEYBINDS);
    }
    const parsed = (await file.json()) as Partial<KeybindConfig>;
    return {
      selection: { ...DEFAULT_KEYBINDS.selection, ...parsed.selection },
      commands: { ...DEFAULT_KEYBINDS.commands, ...parsed.commands },
      productionGrid: parsed.productionGrid ?? DEFAULT_KEYBINDS.productionGrid.slice(),
      abilities: {
        slot0: { ...DEFAULT_KEYBINDS.abilities.slot0, ...parsed.abilities?.slot0 },
        slot1: { ...DEFAULT_KEYBINDS.abilities.slot1, ...parsed.abilities?.slot1 },
      },
      buildGrid: { ...DEFAULT_KEYBINDS.buildGrid, ...parsed.buildGrid },
      camera: { ...DEFAULT_KEYBINDS.camera, ...parsed.camera },
    };
  } catch {
    return structuredClone(DEFAULT_KEYBINDS);
  }
}
