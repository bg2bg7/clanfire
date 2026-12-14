import type {
  MapDef,
  MapLocation,
  MapTrigger,
  TriggerAction,
  TriggerCompareOp,
  TriggerCondition,
} from "../data/schema.ts";
import {
  SUBTILES_PER_TILE,
  TICKS_PER_SECOND,
  subToTile,
  tileToSubCenter,
  type PlayerId,
  type UnitEntity,
} from "./types.ts";
import type { World } from "./world.ts";

export interface TriggerDisplayMessage {
  id: number;
  text: string;
  createdTick: number;
  expiresTick: number;
}

export class TriggerEngine {
  readonly locations: Map<string, MapLocation> = new Map();
  readonly triggers: MapTrigger[];
  readonly switches: boolean[] = new Array<boolean>(17).fill(false); // 1..16
  readonly switchNames: Record<number, string>;

  private readonly firedOnce = new Set<string>();
  private readonly lastFiredTick = new Map<string, number>();
  private readonly deathsByKey = new Map<string, number>();
  private readonly totalDeathsByPlayer = new Map<PlayerId, number>();

  readonly messages: TriggerDisplayMessage[] = [];
  private nextMessageId = 1;
  pendingCameraCenter: { x: number; y: number } | null = null;

  constructor(mapDef: MapDef) {
    for (const loc of mapDef.locations ?? []) {
      this.locations.set(loc.id, { ...loc });
    }
    this.triggers = (mapDef.triggers ?? []).map((t) => ({
      ...t,
      players: [...t.players],
      conditions: t.conditions.map((c) => ({ ...c })),
      actions: t.actions.map((a) => ({ ...a })),
    }));
    this.switchNames = { ...(mapDef.switchNames ?? {}) };
  }

  hasTriggers(): boolean {
    return this.triggers.length > 0;
  }

  recordUnitDeath(owner: PlayerId, defId: string): void {
    const key = `${owner}:${defId}`;
    this.deathsByKey.set(key, (this.deathsByKey.get(key) ?? 0) + 1);
    this.totalDeathsByPlayer.set(owner, (this.totalDeathsByPlayer.get(owner) ?? 0) + 1);
  }

  getDeaths(owner: PlayerId, unitDefId: string): number {
    if (unitDefId === "any") {
      return this.totalDeathsByPlayer.get(owner) ?? 0;
    }
    return this.deathsByKey.get(`${owner}:${unitDefId}`) ?? 0;
  }

  getActiveMessages(currentTick: number): TriggerDisplayMessage[] {
    return this.messages.filter((m) => m.expiresTick >= currentTick);
  }

  consumeCameraCenter(): { x: number; y: number } | null {
    const target = this.pendingCameraCenter;
    this.pendingCameraCenter = null;
    return target;
  }

  tick(world: World): void {
    if (this.triggers.length === 0) return;

    // Prune expired messages
    while (this.messages.length > 0 && this.messages[0]!.expiresTick < world.tick) {
      this.messages.shift();
    }

    for (const trig of this.triggers) {
      if (!trig.enabled) continue;
      if (this.firedOnce.has(trig.id)) continue;

      if (trig.cooldownSeconds && trig.cooldownSeconds > 0) {
        const prev = this.lastFiredTick.get(trig.id);
        if (prev !== undefined) {
          const minTicks = Math.max(1, Math.round(trig.cooldownSeconds * TICKS_PER_SECOND));
          if (world.tick - prev < minTicks) continue;
        }
      }

      if (!this.evaluateAllConditions(world, trig.conditions)) {
        continue;
      }

      const preserved = this.executeActions(world, trig.actions);
      this.lastFiredTick.set(trig.id, world.tick);
      if (!preserved) {
        this.firedOnce.add(trig.id);
      }
    }
  }

  private compareValue(actual: number, op: TriggerCompareOp, target: number): boolean {
    if (op === "atLeast") return actual >= target;
    if (op === "atMost") return actual <= target;
    return actual === target;
  }

  private isUnitInLocation(unit: UnitEntity, loc: MapLocation): boolean {
    const tile = subToTile(unit.x, unit.y);
    const minX = Math.min(loc.x1, loc.x2);
    const maxX = Math.max(loc.x1, loc.x2);
    const minY = Math.min(loc.y1, loc.y2);
    const maxY = Math.max(loc.y1, loc.y2);
    return tile.tx >= minX && tile.tx <= maxX && tile.ty >= minY && tile.ty <= maxY;
  }

  private getLocationCenterSub(loc: MapLocation): { x: number; y: number; tx: number; ty: number } {
    const minX = Math.min(loc.x1, loc.x2);
    const maxX = Math.max(loc.x1, loc.x2);
    const minY = Math.min(loc.y1, loc.y2);
    const maxY = Math.max(loc.y1, loc.y2);
    const tx = Math.floor((minX + maxX) / 2);
    const ty = Math.floor((minY + maxY) / 2);
    const center = tileToSubCenter(tx, ty);
    return { x: center.x, y: center.y, tx, ty };
  }

  private evaluateAllConditions(world: World, conditions: TriggerCondition[]): boolean {
    if (conditions.length === 0) return false;
    for (const cond of conditions) {
      if (!this.evaluateCondition(world, cond)) return false;
    }
    return true;
  }

  private evaluateCondition(world: World, cond: TriggerCondition): boolean {
    switch (cond.kind) {
      case "always":
        return true;

      case "elapsedTime": {
        const elapsedSec = Math.floor(world.tick / TICKS_PER_SECOND);
        return this.compareValue(elapsedSec, cond.compare, cond.seconds);
      }

      case "bring": {
        const loc = this.locations.get(cond.locationId);
        if (!loc) return false;
        let count = 0;
        for (const u of world.units.values()) {
          if (u.owner !== cond.playerId) continue;
          if (cond.unitDefId !== "any" && u.defId !== cond.unitDefId) continue;
          if (this.isUnitInLocation(u, loc)) count++;
        }
        return this.compareValue(count, cond.compare, cond.count);
      }

      case "command": {
        let count = 0;
        if (cond.entityDefId === "any_unit") {
          for (const u of world.units.values()) {
            if (u.owner === cond.playerId) count++;
          }
        } else if (cond.entityDefId === "any_building") {
          for (const b of world.buildings.values()) {
            if (b.owner === cond.playerId && b.complete) count++;
          }
        } else {
          for (const u of world.units.values()) {
            if (u.owner === cond.playerId && u.defId === cond.entityDefId) count++;
          }
          for (const b of world.buildings.values()) {
            if (b.owner === cond.playerId && b.complete && b.defId === cond.entityDefId) count++;
          }
        }
        return this.compareValue(count, cond.compare, cond.count);
      }

      case "accumulate": {
        const player = world.players.get(cond.playerId);
        if (!player) return false;
        const val = player.resources[cond.resource] ?? 0;
        return this.compareValue(val, cond.compare, cond.amount);
      }

      case "deaths": {
        const d = this.getDeaths(cond.playerId, cond.unitDefId);
        return this.compareValue(d, cond.compare, cond.count);
      }

      case "switchIs": {
        const idx = Math.max(1, Math.min(16, Math.floor(cond.switchIndex)));
        const isSet = this.switches[idx] === true;
        return cond.state === "set" ? isSet : !isSet;
      }

      case "seasonIs": {
        return world.getSeasonState().season.id === cond.seasonId;
      }
    }
  }

  private executeActions(world: World, actions: TriggerAction[]): boolean {
    let preserve = false;

    for (const action of actions) {
      switch (action.kind) {
        case "preserveTrigger": {
          preserve = true;
          break;
        }

        case "comment":
          break;

        case "displayText": {
          const durTicks = Math.max(
            TICKS_PER_SECOND,
            Math.round((action.durationSeconds ?? 8) * TICKS_PER_SECOND),
          );
          this.messages.push({
            id: this.nextMessageId++,
            text: action.text,
            createdTick: world.tick,
            expiresTick: world.tick + durTicks,
          });
          // Cap log length
          if (this.messages.length > 8) {
            this.messages.shift();
          }
          break;
        }

        case "createUnit": {
          const loc = this.locations.get(action.locationId);
          if (!loc || !world.players.has(action.playerId)) break;
          const center = this.getLocationCenterSub(loc);
          const count = Math.max(1, Math.min(50, Math.floor(action.count)));
          for (let i = 0; i < count; i++) {
            const spot =
              world.map.findNearestWalkable(center.tx, center.ty, 8) ?? {
                tx: Math.max(0, Math.min(world.map.width - 1, center.tx)),
                ty: Math.max(0, Math.min(world.map.height - 1, center.ty)),
              };
            const sub = tileToSubCenter(spot.tx, spot.ty);
            // Small deterministic offset so multiple spawned units spread cleanly
            const jitterX = ((i % 3) - 1) * 140;
            const jitterY = (Math.floor(i / 3) % 3 - 1) * 140;
            const sx = Math.max(
              250,
              Math.min(world.map.width * SUBTILES_PER_TILE - 250, sub.x + jitterX),
            );
            const sy = Math.max(
              250,
              Math.min(world.map.height * SUBTILES_PER_TILE - 250, sub.y + jitterY),
            );
            try {
              world.spawnUnit(action.playerId, action.unitDefId, sx, sy);
            } catch {
              // Ignore invalid defId in custom trigger
            }
          }
          break;
        }

        case "removeUnitAtLocation":
        case "killUnitAtLocation": {
          const loc = this.locations.get(action.locationId);
          if (!loc) break;
          const limit = action.count <= 0 ? Infinity : action.count;
          let removed = 0;
          for (const u of Array.from(world.units.values())) {
            if (removed >= limit) break;
            if (u.owner !== action.playerId) continue;
            if (action.unitDefId !== "any" && u.defId !== action.unitDefId) continue;
            if (!this.isUnitInLocation(u, loc)) continue;
            if (action.kind === "killUnitAtLocation") {
              this.recordUnitDeath(u.owner, u.defId);
            }
            world.removeUnit(u.id);
            removed++;
          }
          break;
        }

        case "orderUnits": {
          const fromLoc = this.locations.get(action.fromLocationId);
          const toLoc = this.locations.get(action.toLocationId);
          if (!fromLoc || !toLoc) break;
          const dest = this.getLocationCenterSub(toLoc);
          for (const u of world.units.values()) {
            if (u.owner !== action.playerId) continue;
            if (action.unitDefId !== "any" && u.defId !== action.unitDefId) continue;
            if (!this.isUnitInLocation(u, fromLoc)) continue;
            if (action.order === "move") {
              u.orders = [{ kind: "move", x: dest.x, y: dest.y }];
            } else if (action.order === "attackMove") {
              u.orders = [{ kind: "attackMove", x: dest.x, y: dest.y }];
            } else if (action.order === "patrol") {
              u.orders = [
                { kind: "patrol", x: dest.x, y: dest.y, originX: u.x, originY: u.y },
              ];
            }
            u.path = [];
          }
          break;
        }

        case "setResources": {
          const p = world.players.get(action.playerId);
          if (!p) break;
          const cur = p.resources[action.resource] ?? 0;
          if (action.op === "set") {
            p.resources[action.resource] = Math.max(0, Math.floor(action.amount));
          } else if (action.op === "add") {
            p.resources[action.resource] = Math.max(0, cur + Math.floor(action.amount));
          } else {
            p.resources[action.resource] = Math.max(0, cur - Math.floor(action.amount));
          }
          break;
        }

        case "setSwitch": {
          const idx = Math.max(1, Math.min(16, Math.floor(action.switchIndex)));
          if (action.op === "set") this.switches[idx] = true;
          else if (action.op === "clear") this.switches[idx] = false;
          else this.switches[idx] = !this.switches[idx];
          break;
        }

        case "victory": {
          world.winner = action.playerId;
          for (const p of world.players.values()) {
            if (p.id !== action.playerId) p.defeated = true;
          }
          break;
        }

        case "defeat": {
          const p = world.players.get(action.playerId);
          if (p) p.defeated = true;
          const alive = Array.from(world.players.values()).filter((pl) => !pl.defeated);
          if (alive.length === 1) {
            world.winner = alive[0]!.id;
          }
          break;
        }

        case "centerView": {
          const loc = this.locations.get(action.locationId);
          if (loc) {
            const c = this.getLocationCenterSub(loc);
            this.pendingCameraCenter = { x: c.x, y: c.y };
          }
          break;
        }
      }
    }

    return preserve;
  }
}

export function validateCustomMapDef(raw: unknown): MapDef | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== "string" || typeof obj.name !== "string") return null;
  if (typeof obj.width !== "number" || typeof obj.height !== "number") return null;
  if (obj.width < 16 || obj.width > 128 || obj.height < 16 || obj.height > 128) return null;
  if (!Array.isArray(obj.terrain) || obj.terrain.length !== obj.width * obj.height) return null;
  if (!Array.isArray(obj.resources) || !Array.isArray(obj.starts)) return null;
  return obj as unknown as MapDef;
}
