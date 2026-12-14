import type { BuildRole } from "../data/schema.ts";
import type { World } from "../sim/world.ts";
import {
  SUBTILES_PER_TILE,
  distSub,
  subToTile,
  type BuildingEntity,
  type EntityId,
  type PlayerId,
  type ResourceNode,
  type SimCommand,
  type UnitEntity,
} from "../sim/types.ts";
import { DEFAULT_KEYBINDS, type KeybindConfig } from "./keybinds.ts";
import { SelectionManager } from "./selection.ts";

export interface CursorTarget {
  /** World coordinates in sub-tiles (works for both viewport and minimap hover). */
  worldX: number;
  worldY: number;
  /** Screen coordinates in pixels (used for drag-box rendering). */
  screenX: number;
  screenY: number;
  /** True when cursor is hovering over the minimap. */
  overMinimap: boolean;
}

export interface Modifiers {
  shift: boolean;
  ctrl: boolean;
  alt: boolean;
}

export interface DragBoxState {
  active: boolean;
  startWorldX: number;
  startWorldY: number;
  endWorldX: number;
  endWorldY: number;
  startScreenX: number;
  startScreenY: number;
  endScreenX: number;
  endScreenY: number;
}

export interface BuildPlacementState {
  menuOpen: boolean;
  buildingDefId: string | null;
}

export interface AbilityConfirmState {
  abilityId: string;
  slotIndex: number;
}

export interface CameraFocusRequest {
  worldX: number;
  worldY: number;
}

/**
 * Click-optional, cursor-targeted RTS Input Controller.
 * Translates keyboard + cursor position (plus optional traditional mouse clicks)
 * into deterministic SimCommands.
 */
export class InputController {
  readonly playerId: PlayerId;
  readonly keybinds: KeybindConfig;
  readonly selection: SelectionManager;

  cursor: CursorTarget = {
    worldX: 0,
    worldY: 0,
    screenX: 0,
    screenY: 0,
    overMinimap: false,
  };

  dragBox: DragBoxState = {
    active: false,
    startWorldX: 0,
    startWorldY: 0,
    endWorldX: 0,
    endWorldY: 0,
    startScreenX: 0,
    startScreenY: 0,
    endScreenX: 0,
    endScreenY: 0,
  };

  buildPlacement: BuildPlacementState = {
    menuOpen: false,
    buildingDefId: null,
  };

  pendingAbilityConfirm: AbilityConfirmState | null = null;
  pendingCameraFocus: CameraFocusRequest | null = null;

  private boxKeyDownAtMs: number | null = null;
  private mouseLeftDown = false;
  private lastSelectTapMs = 0;
  private lastSelectDefId: string | null = null;
  private lastGroupTapMs = 0;
  private lastGroupSlot = -1;

  constructor(playerId: PlayerId, keybinds: KeybindConfig = DEFAULT_KEYBINDS) {
    this.playerId = playerId;
    this.keybinds = keybinds;
    this.selection = new SelectionManager(playerId);
  }

  updateCursor(target: CursorTarget, nowMs: number): void {
    this.cursor = target;
    if (this.dragBox.active) {
      this.dragBox.endWorldX = target.worldX;
      this.dragBox.endWorldY = target.worldY;
      this.dragBox.endScreenX = target.screenX;
      this.dragBox.endScreenY = target.screenY;
    } else if (this.boxKeyDownAtMs !== null) {
      const moved =
        Math.abs(target.screenX - this.dragBox.startScreenX) > 6 ||
        Math.abs(target.screenY - this.dragBox.startScreenY) > 6;
      if (moved || nowMs - this.boxKeyDownAtMs >= this.keybinds.selection.boxHoldThresholdMs) {
        this.dragBox.active = true;
        this.dragBox.endWorldX = target.worldX;
        this.dragBox.endWorldY = target.worldY;
        this.dragBox.endScreenX = target.screenX;
        this.dragBox.endScreenY = target.screenY;
      }
    }
  }

  onKeyDown(code: string, mods: Modifiers, world: World, nowMs: number): SimCommand[] {
    this.selection.prune(world);
    const cmds: SimCommand[] = [];

    // Cancel build mode or pending ability confirm
    if (code === this.keybinds.commands.cancel) {
      this.buildPlacement.menuOpen = false;
      this.buildPlacement.buildingDefId = null;
      this.pendingAbilityConfirm = null;
      return cmds;
    }

    // Confirm build placement via Enter
    if (code === this.keybinds.commands.confirm && this.buildPlacement.buildingDefId) {
      const cmd = this.tryPlaceBuildingAtCursor(world, mods.shift);
      if (cmd) cmds.push(cmd);
      return cmds;
    }

    // Control groups 0-9 (Digit0..Digit9)
    // Both Ctrl+0-9 and Alt+0-9 assign (Firefox-safe across Linux/Windows/macOS)
    if (code.startsWith("Digit") && code.length === 6) {
      const slot = Number(code.charAt(5));
      if (!Number.isNaN(slot)) {
        if (mods.ctrl || mods.alt) {
          this.selection.assignGroup(slot, false);
        } else if (mods.shift) {
          this.selection.assignGroup(slot, true);
        } else {
          const ids = this.selection.selectGroup(slot, world);
          if (
            ids.length > 0 &&
            this.lastGroupSlot === slot &&
            nowMs - this.lastGroupTapMs <= this.keybinds.selection.doubleTapWindowMs
          ) {
            this.requestCenterOnSelection(world);
          }
          this.lastGroupSlot = slot;
          this.lastGroupTapMs = nowMs;
        }
        return cmds;
      }
    }

    // Click-free Select / Hold-to-Box-Select (default: Space)
    if (code === this.keybinds.selection.selectOrBoxHold) {
      if (this.boxKeyDownAtMs === null) {
        this.boxKeyDownAtMs = nowMs;
        this.dragBox.startWorldX = this.cursor.worldX;
        this.dragBox.startWorldY = this.cursor.worldY;
        this.dragBox.endWorldX = this.cursor.worldX;
        this.dragBox.endWorldY = this.cursor.worldY;
        this.dragBox.startScreenX = this.cursor.screenX;
        this.dragBox.startScreenY = this.cursor.screenY;
        this.dragBox.endScreenX = this.cursor.screenX;
        this.dragBox.endScreenY = this.cursor.screenY;
      }
      return cmds;
    }

    // Subgroup cycling (Tab / Shift+Tab)
    if (code === this.keybinds.selection.cycleSubgroup) {
      this.selection.cycleSubgroup(world, mods.shift);
      return cmds;
    }

    // Idle worker / All combat
    if (code === this.keybinds.selection.idleWorker) {
      const w = this.selection.selectNextIdleWorker(world);
      if (w) this.pendingCameraFocus = { worldX: w.x, worldY: w.y };
      return cmds;
    }
    if (code === this.keybinds.selection.allCombat) {
      this.selection.selectAllCombatUnits(world);
      return cmds;
    }

    // Build menu & placement hotkeys (when workers are selected)
    const workersSelected = this.selection
      .getSelectedUnits(world)
      .some((u) => world.getUnitDef(u).isWorker);

    if (this.buildPlacement.menuOpen || this.buildPlacement.buildingDefId) {
      const role = this.matchBuildRoleKey(code);
      if (role && workersSelected) {
        const bDefId = this.findBuildingDefIdByRole(world, role);
        if (bDefId) {
          if (this.buildPlacement.buildingDefId === bDefId) {
            // Second press of same build key places at cursor without clicking!
            const cmd = this.tryPlaceBuildingAtCursor(world, mods.shift);
            if (cmd) cmds.push(cmd);
          } else {
            this.buildPlacement.buildingDefId = bDefId;
            this.buildPlacement.menuOpen = false;
          }
          return cmds;
        }
      }
    }

    if (code === this.keybinds.commands.buildMenu && workersSelected) {
      this.buildPlacement.menuOpen = !this.buildPlacement.menuOpen;
      this.buildPlacement.buildingDefId = null;
      return cmds;
    }

    // Cursor-targeted unit commands
    const unitIds = this.selection.getSelectedUnits(world).map((u) => u.id);
    const buildingIds = this.selection.getSelectedBuildings(world).map((b) => b.id);

    if (code === this.keybinds.commands.move && unitIds.length > 0) {
      cmds.push({
        type: "move",
        playerId: this.playerId,
        unitIds,
        x: this.cursor.worldX,
        y: this.cursor.worldY,
        queue: mods.shift,
      });
      return cmds;
    }

    if (code === this.keybinds.commands.attackMove && unitIds.length > 0) {
      const enemy = this.findEnemyUnderCursor(world);
      if (enemy) {
        cmds.push({
          type: "attackEntity",
          playerId: this.playerId,
          unitIds,
          targetId: enemy.id,
          queue: mods.shift,
        });
      } else {
        cmds.push({
          type: "attackMove",
          playerId: this.playerId,
          unitIds,
          x: this.cursor.worldX,
          y: this.cursor.worldY,
          queue: mods.shift,
        });
      }
      return cmds;
    }

    if (code === this.keybinds.commands.smart) {
      cmds.push(...this.issueSmartCommandAtCursor(world, mods.shift));
      return cmds;
    }

    if (code === this.keybinds.commands.patrol && unitIds.length > 0) {
      cmds.push({
        type: "patrol",
        playerId: this.playerId,
        unitIds,
        x: this.cursor.worldX,
        y: this.cursor.worldY,
        queue: mods.shift,
      });
      return cmds;
    }

    if (code === this.keybinds.commands.stop && unitIds.length > 0) {
      cmds.push({ type: "stop", playerId: this.playerId, unitIds });
      return cmds;
    }

    if (code === this.keybinds.commands.holdPosition && unitIds.length > 0) {
      cmds.push({ type: "holdPosition", playerId: this.playerId, unitIds });
      return cmds;
    }

    if (code === this.keybinds.commands.setRally && buildingIds.length > 0) {
      cmds.push(this.createSetRallyCommand(world, buildingIds));
      return cmds;
    }

    // Abilities (slot0 / slot1)
    const abSlots = [this.keybinds.abilities.slot0, this.keybinds.abilities.slot1];
    for (let i = 0; i < abSlots.length; i++) {
      const binding = abSlots[i]!;
      if (code === binding.key && unitIds.length > 0) {
        const activeDefId = this.selection.getActiveSubgroup(world);
        const casters = this.selection
          .getSelectedUnits(world)
          .filter((u) => (!activeDefId || u.defId === activeDefId));
        if (casters.length === 0) break;
        const def = world.getUnitDef(casters[0]!);
        const abId = def.abilities[i];
        if (!abId) break;
        if (binding.confirmClick) {
          this.pendingAbilityConfirm = { abilityId: abId, slotIndex: i };
        } else {
          cmds.push({
            type: "castAbility",
            playerId: this.playerId,
            unitIds: casters.map((u) => u.id),
            abilityId: abId,
            x: this.cursor.worldX,
            y: this.cursor.worldY,
            queue: mods.shift,
          });
        }
        return cmds;
      }
    }

    // Production / Research grid (Z, X, C, V) when buildings are selected
    const prodIdx = this.keybinds.productionGrid.indexOf(code);
    if (prodIdx !== -1 && buildingIds.length > 0) {
      const cmd = this.tryTriggerProductionGrid(world, prodIdx);
      if (cmd) cmds.push(cmd);
      return cmds;
    }

    return cmds;
  }

  onKeyUp(code: string, mods: Modifiers, world: World, nowMs: number): SimCommand[] {
    if (code === this.keybinds.selection.selectOrBoxHold && this.boxKeyDownAtMs !== null) {
      const wasBox = this.dragBox.active;
      this.boxKeyDownAtMs = null;
      this.dragBox.active = false;
      if (wasBox) {
        this.finalizeBoxSelect(world, mods.shift);
      } else {
        this.selectUnderCursor(world, mods.shift, nowMs);
      }
    }
    return [];
  }

  /** Traditional mouse left-down (remains supported alongside click-free hotkeys). */
  onMouseDown(button: number, mods: Modifiers, world: World, nowMs: number): SimCommand[] {
    this.selection.prune(world);
    const cmds: SimCommand[] = [];

    if (button === 1) {
      // Left click
      if (this.pendingAbilityConfirm) {
        const abId = this.pendingAbilityConfirm.abilityId;
        this.pendingAbilityConfirm = null;
        const unitIds = this.selection.getSelectedUnits(world).map((u) => u.id);
        if (unitIds.length > 0) {
          cmds.push({
            type: "castAbility",
            playerId: this.playerId,
            unitIds,
            abilityId: abId,
            x: this.cursor.worldX,
            y: this.cursor.worldY,
            queue: mods.shift,
          });
        }
        return cmds;
      }

      if (this.buildPlacement.buildingDefId) {
        const cmd = this.tryPlaceBuildingAtCursor(world, mods.shift);
        if (cmd) cmds.push(cmd);
        return cmds;
      }

      if (this.cursor.overMinimap) {
        this.pendingCameraFocus = {
          worldX: this.cursor.worldX,
          worldY: this.cursor.worldY,
        };
        return cmds;
      }

      this.mouseLeftDown = true;
      this.dragBox.active = true;
      this.dragBox.startWorldX = this.cursor.worldX;
      this.dragBox.startWorldY = this.cursor.worldY;
      this.dragBox.endWorldX = this.cursor.worldX;
      this.dragBox.endWorldY = this.cursor.worldY;
      this.dragBox.startScreenX = this.cursor.screenX;
      this.dragBox.startScreenY = this.cursor.screenY;
      this.dragBox.endScreenX = this.cursor.screenX;
      this.dragBox.endScreenY = this.cursor.screenY;
    } else if (button === 3) {
      // Right click = smart command / cancel placement
      if (this.buildPlacement.buildingDefId || this.buildPlacement.menuOpen) {
        this.buildPlacement.buildingDefId = null;
        this.buildPlacement.menuOpen = false;
        return cmds;
      }
      if (this.pendingAbilityConfirm) {
        this.pendingAbilityConfirm = null;
        return cmds;
      }
      cmds.push(...this.issueSmartCommandAtCursor(world, mods.shift));
    }

    return cmds;
  }

  onMouseUp(button: number, mods: Modifiers, world: World, nowMs: number): SimCommand[] {
    if (button === 1 && this.mouseLeftDown) {
      this.mouseLeftDown = false;
      const moved =
        Math.abs(this.dragBox.endScreenX - this.dragBox.startScreenX) > 6 ||
        Math.abs(this.dragBox.endScreenY - this.dragBox.startScreenY) > 6;
      this.dragBox.active = false;
      if (moved) {
        this.finalizeBoxSelect(world, mods.shift);
      } else {
        this.selectUnderCursor(world, mods.shift, nowMs);
      }
    }
    return [];
  }

  private selectUnderCursor(world: World, shift: boolean, nowMs: number): void {
    const entity = this.findFriendlyUnderCursor(world);
    if (!entity) {
      if (!shift) this.selection.clear();
      return;
    }

    const isDoubleTap =
      entity.kind === "unit" &&
      this.lastSelectDefId === entity.defId &&
      nowMs - this.lastSelectTapMs <= this.keybinds.selection.doubleTapWindowMs;

    this.lastSelectTapMs = nowMs;
    this.lastSelectDefId = entity.defId;

    if (isDoubleTap && entity.kind === "unit") {
      // Select all friendly units of same type within 16 tiles of cursor
      const sameType: EntityId[] = [];
      for (const u of world.units.values()) {
        if (
          u.owner === this.playerId &&
          u.defId === entity.defId &&
          distSub(u.x, u.y, this.cursor.worldX, this.cursor.worldY) <= 16 * SUBTILES_PER_TILE
        ) {
          sameType.push(u.id);
        }
      }
      this.selection.set(sameType, world);
      return;
    }

    if (shift) {
      this.selection.toggle(entity.id, world);
    } else {
      this.selection.set([entity.id], world);
    }
  }

  private finalizeBoxSelect(world: World, shift: boolean): void {
    const minX = Math.min(this.dragBox.startWorldX, this.dragBox.endWorldX);
    const maxX = Math.max(this.dragBox.startWorldX, this.dragBox.endWorldX);
    const minY = Math.min(this.dragBox.startWorldY, this.dragBox.endWorldY);
    const maxY = Math.max(this.dragBox.startWorldY, this.dragBox.endWorldY);

    const found: EntityId[] = [];
    for (const u of world.units.values()) {
      if (
        u.owner === this.playerId &&
        u.x >= minX &&
        u.x <= maxX &&
        u.y >= minY &&
        u.y <= maxY
      ) {
        found.push(u.id);
      }
    }

    if (shift) {
      const merged = new Set([...this.selection.getIds(), ...found]);
      this.selection.set(Array.from(merged), world);
    } else if (found.length > 0) {
      this.selection.set(found, world);
    }
  }

  private issueSmartCommandAtCursor(world: World, queue: boolean): SimCommand[] {
    const units = this.selection.getSelectedUnits(world);
    const buildings = this.selection.getSelectedBuildings(world);

    if (units.length === 0 && buildings.length > 0) {
      return [this.createSetRallyCommand(world, buildings.map((b) => b.id))];
    }
    if (units.length === 0) return [];

    const unitIds = units.map((u) => u.id);
    const workerIds = units.filter((u) => world.getUnitDef(u).isWorker).map((u) => u.id);

    // 1. Enemy under cursor -> attackEntity
    const enemy = this.findEnemyUnderCursor(world);
    if (enemy) {
      return [
        {
          type: "attackEntity",
          playerId: this.playerId,
          unitIds,
          targetId: enemy.id,
          queue,
        },
      ];
    }

    // 2. Workers smart actions: incomplete building (e.g. Quarry), resource node, forest/brush, or damaged building
    if (workerIds.length > 0) {
      const friendly = this.findFriendlyUnderCursor(world);
      if (friendly && friendly.kind === "building" && !friendly.complete) {
        return [
          {
            type: "repair",
            playerId: this.playerId,
            unitIds: workerIds,
            buildingId: friendly.id,
            queue,
          },
        ];
      }
      const res = this.findResourceUnderCursor(world);
      if (res) {
        return [
          {
            type: "gather",
            playerId: this.playerId,
            unitIds: workerIds,
            resourceId: res.id,
            queue,
          },
        ];
      }
      const tile = subToTile(this.cursor.worldX, this.cursor.worldY);
      if (world.map.isForest(tile.tx, tile.ty)) {
        return [
          {
            type: "gatherForest",
            playerId: this.playerId,
            unitIds: workerIds,
            tx: tile.tx,
            ty: tile.ty,
            queue,
          },
        ];
      }
      if (friendly && friendly.kind === "building" && friendly.hp < friendly.maxHp) {
        return [
          {
            type: "repair",
            playerId: this.playerId,
            unitIds: workerIds,
            buildingId: friendly.id,
            queue,
          },
        ];
      }
    }

    // 3. Default -> move to cursor
    return [
      {
        type: "move",
        playerId: this.playerId,
        unitIds,
        x: this.cursor.worldX,
        y: this.cursor.worldY,
        queue,
      },
    ];
  }

  private createSetRallyCommand(world: World, buildingIds: EntityId[]): SimCommand {
    const res = this.findResourceUnderCursor(world);
    const tile = subToTile(this.cursor.worldX, this.cursor.worldY);
    const forestTile = world.map.isForest(tile.tx, tile.ty) ? tile : null;
    return {
      type: "setRally",
      playerId: this.playerId,
      buildingIds,
      x: this.cursor.worldX,
      y: this.cursor.worldY,
      resourceId: res?.id ?? null,
      forestTile,
    };
  }

  private tryPlaceBuildingAtCursor(world: World, queue: boolean): SimCommand | null {
    const defId = this.buildPlacement.buildingDefId;
    if (!defId) return null;
    const workers = this.selection
      .getSelectedUnits(world)
      .filter((u) => world.getUnitDef(u).isWorker);
    if (workers.length === 0) return null;

    const tile = subToTile(this.cursor.worldX, this.cursor.worldY);
    const cmd: SimCommand = {
      type: "build",
      playerId: this.playerId,
      unitIds: workers.map((w) => w.id),
      buildingDefId: defId,
      tx: tile.tx,
      ty: tile.ty,
      queue,
    };
    if (!queue) {
      this.buildPlacement.buildingDefId = null;
      this.buildPlacement.menuOpen = false;
    }
    return cmd;
  }

  private tryTriggerProductionGrid(world: World, slotIdx: number): SimCommand | null {
    const activeDefId = this.selection.getActiveSubgroup(world);
    const buildings = this.selection
      .getSelectedBuildings(world)
      .filter((b) => b.complete && (!activeDefId || b.defId === activeDefId));
    if (buildings.length === 0) return null;

    // Pick building with shortest queue
    buildings.sort((a, b) => a.queue.length - b.queue.length);
    const chosen = buildings[0]!;
    const bDef = world.getBuildingDef(chosen);

    if (slotIdx < bDef.trains.length) {
      return {
        type: "train",
        playerId: this.playerId,
        buildingId: chosen.id,
        unitDefId: bDef.trains[slotIdx]!,
      };
    }
    const techIdx = slotIdx - bDef.trains.length;
    if (techIdx >= 0 && techIdx < bDef.researches.length) {
      return {
        type: "research",
        playerId: this.playerId,
        buildingId: chosen.id,
        techDefId: bDef.researches[techIdx]!,
      };
    }
    return null;
  }

  private matchBuildRoleKey(code: string): BuildRole | null {
    for (const [role, key] of Object.entries(this.keybinds.buildGrid)) {
      if (key === code) return role as BuildRole;
    }
    return null;
  }

  private findBuildingDefIdByRole(world: World, role: BuildRole): string | null {
    const faction = world.getFactionForPlayer(this.playerId);
    for (const b of Object.values(faction.buildings)) {
      if (b.role === role) return b.id;
    }
    return null;
  }

  private findFriendlyUnderCursor(world: World): UnitEntity | BuildingEntity | null {
    let bestUnit: UnitEntity | null = null;
    let bestDist = 700;
    for (const u of world.units.values()) {
      if (u.owner !== this.playerId) continue;
      const d = distSub(u.x, u.y, this.cursor.worldX, this.cursor.worldY);
      if (d <= bestDist) {
        bestDist = d;
        bestUnit = u;
      }
    }
    if (bestUnit) return bestUnit;

    const tile = subToTile(this.cursor.worldX, this.cursor.worldY);
    if (world.map.inBounds(tile.tx, tile.ty)) {
      const bid = world.map.buildingGrid[world.map.idx(tile.tx, tile.ty)]!;
      if (bid !== 0) {
        const b = world.buildings.get(bid);
        if (b && b.owner === this.playerId) return b;
      }
    }
    return null;
  }

  private findEnemyUnderCursor(world: World): UnitEntity | BuildingEntity | null {
    let bestUnit: UnitEntity | null = null;
    let bestDist = 750;
    for (const u of world.units.values()) {
      if (u.owner === this.playerId) continue;
      const t = subToTile(u.x, u.y);
      if (!world.fog.isVisible(this.playerId, t.tx, t.ty)) continue;
      const d = distSub(u.x, u.y, this.cursor.worldX, this.cursor.worldY);
      if (d <= bestDist) {
        bestDist = d;
        bestUnit = u;
      }
    }
    if (bestUnit) return bestUnit;

    const tile = subToTile(this.cursor.worldX, this.cursor.worldY);
    if (world.map.inBounds(tile.tx, tile.ty) && world.fog.isVisible(this.playerId, tile.tx, tile.ty)) {
      const bid = world.map.buildingGrid[world.map.idx(tile.tx, tile.ty)]!;
      if (bid !== 0) {
        const b = world.buildings.get(bid);
        if (b && b.owner !== this.playerId) return b;
      }
    }
    return null;
  }

  private findResourceUnderCursor(world: World): ResourceNode | null {
    const tile = subToTile(this.cursor.worldX, this.cursor.worldY);
    if (!world.map.inBounds(tile.tx, tile.ty)) return null;
    const rid = world.map.resourceGrid[world.map.idx(tile.tx, tile.ty)]!;
    if (rid !== 0) {
      return world.resources.get(rid) ?? null;
    }
    return null;
  }

  private requestCenterOnSelection(world: World): void {
    const units = this.selection.getSelectedUnits(world);
    if (units.length > 0) {
      let sx = 0;
      let sy = 0;
      for (const u of units) {
        sx += u.x;
        sy += u.y;
      }
      this.pendingCameraFocus = {
        worldX: Math.trunc(sx / units.length),
        worldY: Math.trunc(sy / units.length),
      };
      return;
    }
    const blds = this.selection.getSelectedBuildings(world);
    if (blds.length > 0) {
      const c = world.getBuildingCenterSub(blds[0]!);
      this.pendingCameraFocus = { worldX: c.x, worldY: c.y };
    }
  }
}
