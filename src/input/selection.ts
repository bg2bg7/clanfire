import type { World } from "../sim/world.ts";
import type { BuildingEntity, EntityId, PlayerId, UnitEntity } from "../sim/types.ts";

/**
 * Manages unlimited unit/building selection, control groups (0-9),
 * and Tab/Shift+Tab subgroup cycling.
 */
export class SelectionManager {
  readonly playerId: PlayerId;
  private selected: Set<EntityId> = new Set();
  private groups: Map<number, EntityId[]> = new Map();
  private activeSubgroupDefId: string | null = null;
  private idleWorkerCursor = 0;

  constructor(playerId: PlayerId) {
    this.playerId = playerId;
  }

  prune(world: World): void {
    for (const id of Array.from(this.selected)) {
      if (!world.units.has(id) && !world.buildings.has(id)) {
        this.selected.delete(id);
      }
    }
    this.syncActiveSubgroup(world);
  }

  getIds(): EntityId[] {
    return Array.from(this.selected);
  }

  has(id: EntityId): boolean {
    return this.selected.has(id);
  }

  clear(): void {
    this.selected.clear();
    this.activeSubgroupDefId = null;
  }

  set(ids: EntityId[], world: World): void {
    this.selected = new Set(ids);
    this.activeSubgroupDefId = null;
    this.syncActiveSubgroup(world);
  }

  toggle(id: EntityId, world: World): void {
    if (this.selected.has(id)) {
      this.selected.delete(id);
    } else {
      this.selected.add(id);
    }
    this.syncActiveSubgroup(world);
  }

  getSelectedUnits(world: World): UnitEntity[] {
    const out: UnitEntity[] = [];
    for (const id of this.selected) {
      const u = world.units.get(id);
      if (u && u.owner === this.playerId) out.push(u);
    }
    return out;
  }

  getSelectedBuildings(world: World): BuildingEntity[] {
    const out: BuildingEntity[] = [];
    for (const id of this.selected) {
      const b = world.buildings.get(id);
      if (b && b.owner === this.playerId) out.push(b);
    }
    return out;
  }

  /** Ordered distinct defIds in the current selection (units first, then buildings). */
  getSubgroups(world: World): string[] {
    const defs: string[] = [];
    const seen = new Set<string>();
    for (const u of this.getSelectedUnits(world)) {
      if (!seen.has(u.defId)) {
        seen.add(u.defId);
        defs.push(u.defId);
      }
    }
    for (const b of this.getSelectedBuildings(world)) {
      if (!seen.has(b.defId)) {
        seen.add(b.defId);
        defs.push(b.defId);
      }
    }
    return defs;
  }

  getActiveSubgroup(world: World): string | null {
    this.syncActiveSubgroup(world);
    return this.activeSubgroupDefId;
  }

  cycleSubgroup(world: World, reverse = false): string | null {
    const subgroups = this.getSubgroups(world);
    if (subgroups.length === 0) {
      this.activeSubgroupDefId = null;
      return null;
    }
    const idx = this.activeSubgroupDefId
      ? subgroups.indexOf(this.activeSubgroupDefId)
      : 0;
    const nextIdx = reverse
      ? (idx - 1 + subgroups.length) % subgroups.length
      : (idx + 1) % subgroups.length;
    this.activeSubgroupDefId = subgroups[nextIdx]!;
    return this.activeSubgroupDefId;
  }

  assignGroup(slot: number, append = false): void {
    if (slot < 0 || slot > 9) return;
    const current = this.getIds();
    if (current.length === 0) return;
    if (append) {
      const existing = new Set(this.groups.get(slot) ?? []);
      for (const id of current) existing.add(id);
      this.groups.set(slot, Array.from(existing));
    } else {
      this.groups.set(slot, current);
    }
  }

  getGroupIds(slot: number): EntityId[] {
    return (this.groups.get(slot) ?? []).slice();
  }

  selectGroup(slot: number, world: World): EntityId[] {
    const ids = (this.groups.get(slot) ?? []).filter(
      (id) => world.units.has(id) || world.buildings.has(id),
    );
    this.groups.set(slot, ids);
    if (ids.length > 0) {
      this.set(ids, world);
    }
    return ids;
  }

  selectNextIdleWorker(world: World): UnitEntity | null {
    const idle: UnitEntity[] = [];
    for (const u of world.units.values()) {
      if (u.owner === this.playerId && world.getUnitDef(u).isWorker && u.orders.length === 0) {
        idle.push(u);
      }
    }
    if (idle.length === 0) return null;
    const chosen = idle[this.idleWorkerCursor % idle.length]!;
    this.idleWorkerCursor = (this.idleWorkerCursor + 1) % idle.length;
    this.set([chosen.id], world);
    return chosen;
  }

  selectAllCombatUnits(world: World): UnitEntity[] {
    const combat: UnitEntity[] = [];
    for (const u of world.units.values()) {
      if (u.owner === this.playerId && !world.getUnitDef(u).isWorker) {
        combat.push(u);
      }
    }
    this.set(combat.map((u) => u.id), world);
    return combat;
  }

  private syncActiveSubgroup(world: World): void {
    const subgroups = this.getSubgroups(world);
    if (subgroups.length === 0) {
      this.activeSubgroupDefId = null;
      return;
    }
    if (!this.activeSubgroupDefId || !subgroups.includes(this.activeSubgroupDefId)) {
      this.activeSubgroupDefId = subgroups[0]!;
    }
  }
}
