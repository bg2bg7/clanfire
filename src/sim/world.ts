import { FACTIONS, getFaction } from "../data/factions/index.ts";
import type {
  BuildingDef,
  FactionDef,
  FactionId,
  MapDef,
  ResourceCost,
  UnitDef,
} from "../data/schema.ts";
import { GameMap } from "./map.ts";
import { FogOfWar } from "./fog.ts";
import { DeterministicRng } from "./rng.ts";
import { findPath } from "./pathfinding.ts";
import { getSeasonAtTick, type SeasonState } from "./seasons.ts";
import { TriggerEngine } from "./triggers.ts";
import {
  FULL_EFFICIENCY_PERMILLE,
  HALF_TILE,
  MAX_SUPPLY_CAP,
  SUBTILES_PER_TILE,
  distSub,
  isqrt,
  subToTile,
  tileToSubCenter,
  type ActiveEffect,
  type BuildingEntity,
  type EntityId,
  type Order,
  type PlayerId,
  type PlayerState,
  type Projectile,
  type ResourceNode,
  type SimCommand,
  type UnitEntity,
} from "./types.ts";
import { tickEconomyOrder } from "./economy.ts";
import { tickProductionAndResearch, enqueueTrain, enqueueResearch } from "./production.ts";
import {
  tickCombatAndAbilities,
  tickProjectiles,
  tickBuildingAttacks,
  tickActiveEffects,
  executeAbilityCast,
} from "./combat.ts";

export interface MatchConfig {
  seed: number;
  map: MapDef;
  players: Array<{
    id: PlayerId;
    faction: FactionId;
    isAI: boolean;
  }>;
}

export interface EffectiveUnitStats {
  damage: number;
  armor: number;
  attackRangeSubTiles: number;
  moveSpeedSubTiles: number;
  attackCooldownTicks: number;
}

export class World {
  readonly map: GameMap;
  readonly fog: FogOfWar;
  readonly rng: DeterministicRng;
  readonly triggers: TriggerEngine;
  readonly useCustomVictory: boolean;
  readonly players: Map<PlayerId, PlayerState> = new Map();
  readonly units: Map<EntityId, UnitEntity> = new Map();
  readonly buildings: Map<EntityId, BuildingEntity> = new Map();
  readonly resources: Map<EntityId, ResourceNode> = new Map();
  readonly projectiles: Map<EntityId, Projectile> = new Map();
  readonly effects: Map<EntityId, ActiveEffect> = new Map();

  tick = 0;
  winner: PlayerId | null = null;
  private nextEntityId = 1;
  private pendingCommands: SimCommand[] = [];

  constructor(config: MatchConfig) {
    this.map = new GameMap(config.map);
    this.rng = new DeterministicRng(config.seed);
    this.triggers = new TriggerEngine(config.map);
    this.useCustomVictory = config.map.useCustomVictory === true;
    this.fog = new FogOfWar(
      config.map.width,
      config.map.height,
      config.players.map((p) => p.id),
    );

    // Spawn map resource nodes
    for (const r of config.map.resources) {
      this.spawnResourceNode(r.type, r.tileX, r.tileY, r.amount);
    }

    // Initialize players and starting bases
    for (const pCfg of config.players) {
      const faction = getFaction(pCfg.faction);
      if (!faction.implemented) {
        throw new Error(`Faction ${pCfg.faction} is not implemented yet.`);
      }
      const mapPlayerCfg = config.map.players?.find((mp) => mp.id === pCfg.id);
      const startRes = mapPlayerCfg?.startingResources;
      const player: PlayerState = {
        id: pCfg.id,
        faction: pCfg.faction,
        isAI: pCfg.isAI,
        resources: startRes
          ? { food: startRes.food, timber: startRes.timber, flint: startRes.flint }
          : { food: 160, timber: 160, flint: 60 },
        supplyUsed: 0,
        supplyCap: 0,
        researchedTechs: new Set<string>(),
        defeated: false,
      };
      this.players.set(pCfg.id, player);

      const spawnDefaultBase = mapPlayerCfg?.spawnDefaultBase ?? true;
      const start = config.map.starts.find((s) => s.playerId === pCfg.id);
      if (start && spawnDefaultBase) {
        const hearth = this.spawnBuilding(
          pCfg.id,
          faction.startingTownHall,
          start.tileX,
          start.tileY,
          true,
        );
        // Spawn starting workers fanned out around hearth
        const perimeter = this.getPerimeterWalkableTiles(
          hearth.tx,
          hearth.ty,
          hearth.footprintW,
          hearth.footprintH,
        );
        for (let i = 0; i < faction.startingWorkersCount; i++) {
          const spot = perimeter[i] ?? this.findSpawnTileNearBuilding(hearth);
          if (spot) {
            const center = tileToSubCenter(spot.tx, spot.ty);
            this.spawnUnit(pCfg.id, faction.startingWorker, center.x, center.y);
          }
        }
      }
    }

    // Spawn pre-placed scenario buildings
    for (const pb of config.map.placedBuildings ?? []) {
      if (!this.players.has(pb.owner)) continue;
      try {
        const b = this.spawnBuilding(pb.owner, pb.defId, pb.tileX, pb.tileY, pb.complete ?? true);
        if (typeof pb.hp === "number" && pb.hp > 0) {
          b.hp = Math.min(b.maxHp, Math.floor(pb.hp));
        }
      } catch {
        // Skip invalid custom building placement
      }
    }

    // Spawn pre-placed scenario units
    for (const pu of config.map.placedUnits ?? []) {
      if (!this.players.has(pu.owner)) continue;
      try {
        const center = tileToSubCenter(pu.tileX, pu.tileY);
        const u = this.spawnUnit(pu.owner, pu.defId, center.x, center.y);
        if (typeof pu.hp === "number" && pu.hp > 0) {
          u.hp = Math.min(u.maxHp, Math.floor(pu.hp));
        }
      } catch {
        // Skip invalid custom unit placement
      }
    }

    this.recomputeSupply();
    this.updateFog();
  }

  allocId(): EntityId {
    return this.nextEntityId++;
  }

  getFactionForPlayer(playerId: PlayerId): FactionDef {
    const p = this.players.get(playerId);
    if (!p) throw new Error(`Unknown player ${playerId}`);
    return getFaction(p.faction);
  }

  lookupUnitDef(owner: PlayerId, defId: string): UnitDef {
    const faction = this.getFactionForPlayer(owner);
    if (faction.units[defId]) return faction.units[defId]!;
    for (const f of Object.values(FACTIONS)) {
      if (f.units[defId]) return f.units[defId]!;
    }
    throw new Error(`Unknown unitDef ${defId}`);
  }

  lookupBuildingDef(owner: PlayerId, defId: string): BuildingDef {
    const faction = this.getFactionForPlayer(owner);
    if (faction.buildings[defId]) return faction.buildings[defId]!;
    for (const f of Object.values(FACTIONS)) {
      if (f.buildings[defId]) return f.buildings[defId]!;
    }
    throw new Error(`Unknown buildingDef ${defId}`);
  }

  getUnitDef(unit: UnitEntity): UnitDef {
    return this.lookupUnitDef(unit.owner, unit.defId);
  }

  getBuildingDef(building: BuildingEntity): BuildingDef {
    return this.lookupBuildingDef(building.owner, building.defId);
  }

  getEffectiveUnitStats(unit: UnitEntity): EffectiveUnitStats {
    const player = this.players.get(unit.owner)!;
    const faction = getFaction(player.faction);
    const def = this.lookupUnitDef(unit.owner, unit.defId);

    let damage = def.damage;
    let armor = def.armor;
    let attackRangeSubTiles = def.attackRangeSubTiles;
    let moveSpeedSubTiles = def.moveSpeedSubTiles;
    let attackCooldownTicks = def.attackCooldownTicks;

    for (const techId of player.researchedTechs) {
      const tech = faction.techs[techId];
      if (!tech) continue;
      for (const eff of tech.effects) {
        const matches =
          eff.filter === "all" ||
          (eff.filter === "melee" && def.attackClass === "melee") ||
          (eff.filter === "ranged" && def.attackClass === "ranged") ||
          (eff.filter === "worker" && def.isWorker);
        if (!matches) continue;
        if (eff.stat === "damage") damage += eff.delta;
        else if (eff.stat === "armor") armor += eff.delta;
        else if (eff.stat === "range") attackRangeSubTiles += eff.delta;
        else if (eff.stat === "moveSpeed") moveSpeedSubTiles += eff.delta;
      }
    }

    if (unit.warChantTicks > 0) {
      attackCooldownTicks = Math.max(8, Math.floor((attackCooldownTicks * 70) / 100));
    }
    if (unit.ambushLungeTicks > 0) {
      moveSpeedSubTiles += 70;
      damage += 4;
    }
    if (unit.snaredTicks > 0) {
      moveSpeedSubTiles = 0;
    }

    return {
      damage,
      armor,
      attackRangeSubTiles,
      moveSpeedSubTiles,
      attackCooldownTicks,
    };
  }

  canAfford(playerId: PlayerId, cost: ResourceCost): boolean {
    const p = this.players.get(playerId);
    if (!p) return false;
    return (
      p.resources.food >= cost.food &&
      p.resources.timber >= cost.timber &&
      p.resources.flint >= cost.flint
    );
  }

  spendResources(playerId: PlayerId, cost: ResourceCost): boolean {
    if (!this.canAfford(playerId, cost)) return false;
    const p = this.players.get(playerId)!;
    p.resources.food -= cost.food;
    p.resources.timber -= cost.timber;
    p.resources.flint -= cost.flint;
    return true;
  }

  hasPrerequisites(playerId: PlayerId, prereqs: string[]): boolean {
    const p = this.players.get(playerId);
    if (!p) return false;
    for (const req of prereqs) {
      if (p.researchedTechs.has(req)) continue;
      let hasBuilding = false;
      for (const b of this.buildings.values()) {
        if (b.owner === playerId && b.complete && b.defId === req) {
          hasBuilding = true;
          break;
        }
      }
      if (!hasBuilding) return false;
    }
    return true;
  }

  getSeasonState(): SeasonState {
    return getSeasonAtTick(this.tick);
  }

  canPlaceBuildingDef(def: BuildingDef, tx: number, ty: number): boolean {
    if (def.requiresResourceType) {
      if (def.footprintW !== 1 || def.footprintH !== 1) return false;
      if (!this.map.inBounds(tx, ty)) return false;
      const i = this.map.idx(tx, ty);
      if (this.map.buildingGrid[i]! !== 0) return false;
      const resId = this.map.resourceGrid[i]!;
      if (resId === 0) return false;
      const node = this.resources.get(resId);
      return !!node && node.resourceType === def.requiresResourceType && node.quarryBuildingId === null;
    }
    return this.map.canPlaceBuilding(tx, ty, def.footprintW, def.footprintH);
  }

  spawnResourceNode(
    resourceType: "food" | "timber" | "flint",
    tx: number,
    ty: number,
    amount: number,
  ): ResourceNode {
    const id = this.allocId();
    const center = tileToSubCenter(tx, ty);
    const node: ResourceNode = {
      kind: "resource",
      id,
      resourceType,
      tx,
      ty,
      x: center.x,
      y: center.y,
      amount,
      maxAmount: amount,
      efficiencyPermille: FULL_EFFICIENCY_PERMILLE,
      quarryBuildingId: null,
    };
    this.resources.set(id, node);
    this.map.stampResource(id, tx, ty);
    return node;
  }

  spawnUnit(owner: PlayerId, defId: string, x: number, y: number): UnitEntity {
    const def = this.lookupUnitDef(owner, defId);
    const id = this.allocId();
    const unit: UnitEntity = {
      kind: "unit",
      id,
      owner,
      defId,
      x,
      y,
      facing: 0,
      hp: def.maxHp,
      maxHp: def.maxHp,
      orders: [],
      path: [],
      pathTargetTx: -1,
      pathTargetTy: -1,
      attackCooldown: 0,
      abilityCooldowns: {},
      carryingType: null,
      carryingAmount: 0,
      carryingEffPermille: FULL_EFFICIENCY_PERMILLE,
      lastGatherTarget: null,
      warChantTicks: 0,
      ambushLungeTicks: 0,
      snaredTicks: 0,
    };
    this.units.set(id, unit);
    this.recomputeSupply();
    return unit;
  }

  spawnBuilding(
    owner: PlayerId,
    defId: string,
    tx: number,
    ty: number,
    complete: boolean,
  ): BuildingEntity {
    const def = this.lookupBuildingDef(owner, defId);
    const id = this.allocId();
    const rallySpot = this.findSpawnTileNearRect(tx, ty, def.footprintW, def.footprintH);
    const rallyCenter = rallySpot
      ? tileToSubCenter(rallySpot.tx, rallySpot.ty)
      : tileToSubCenter(tx, ty + def.footprintH);
    const building: BuildingEntity = {
      kind: "building",
      id,
      owner,
      defId,
      tx,
      ty,
      footprintW: def.footprintW,
      footprintH: def.footprintH,
      hp: complete ? def.maxHp : Math.max(10, Math.floor(def.maxHp * 0.1)),
      maxHp: def.maxHp,
      complete,
      buildProgress: complete ? def.buildTicks : 0,
      buildTotal: def.buildTicks,
      queue: [],
      rallyX: rallyCenter.x,
      rallyY: rallyCenter.y,
      rallyResourceId: null,
      rallyForestTile: null,
      attackCooldown: 0,
      buildersThisTick: 0,
      extraCostFoodAcc: 0,
      extraCostTimberAcc: 0,
      extraCostFlintAcc: 0,
    };
    this.buildings.set(id, building);
    this.map.stampBuilding(id, tx, ty, def.footprintW, def.footprintH);
    if (def.requiresResourceType && this.map.inBounds(tx, ty)) {
      const resId = this.map.resourceGrid[this.map.idx(tx, ty)]!;
      const node = resId ? this.resources.get(resId) : undefined;
      if (node && node.resourceType === def.requiresResourceType) {
        node.quarryBuildingId = building.id;
      }
    }
    this.recomputeSupply();
    return building;
  }

  removeUnit(id: EntityId, countAsDeath = false): void {
    const u = this.units.get(id);
    if (u && countAsDeath) {
      this.triggers.recordUnitDeath(u.owner, u.defId);
    }
    this.units.delete(id);
    this.recomputeSupply();
  }

  removeBuilding(id: EntityId): void {
    const b = this.buildings.get(id);
    if (!b) return;
    this.map.clearBuilding(b.id, b.tx, b.ty, b.footprintW, b.footprintH);
    for (const r of this.resources.values()) {
      if (r.quarryBuildingId === b.id) {
        r.quarryBuildingId = null;
      }
    }
    this.buildings.delete(id);
    this.recomputeSupply();
  }

  removeResource(id: EntityId): void {
    const r = this.resources.get(id);
    if (!r) return;
    this.map.clearResource(r.id, r.tx, r.ty);
    this.resources.delete(id);
  }

  recomputeSupply(): void {
    for (const p of this.players.values()) {
      p.supplyUsed = 0;
      p.supplyCap = 0;
    }
    for (const u of this.units.values()) {
      const p = this.players.get(u.owner);
      if (!p) continue;
      p.supplyUsed += this.getUnitDef(u).supplyCost;
    }
    for (const b of this.buildings.values()) {
      if (!b.complete) continue;
      const p = this.players.get(b.owner);
      if (!p) continue;
      p.supplyCap = Math.min(
        MAX_SUPPLY_CAP,
        p.supplyCap + this.getBuildingDef(b).supplyProvided,
      );
    }
  }

  findSpawnTileNearBuilding(b: BuildingEntity): { tx: number; ty: number } | null {
    return this.findSpawnTileNearRect(b.tx, b.ty, b.footprintW, b.footprintH);
  }

  getPerimeterWalkableTiles(
    tx: number,
    ty: number,
    w: number,
    h: number,
  ): Array<{ tx: number; ty: number }> {
    const tiles: Array<{ tx: number; ty: number }> = [];
    for (let dx = 0; dx < w; dx++) {
      if (this.map.isWalkable(tx + dx, ty + h)) tiles.push({ tx: tx + dx, ty: ty + h });
    }
    for (let dy = 0; dy < h; dy++) {
      if (this.map.isWalkable(tx + w, ty + dy)) tiles.push({ tx: tx + w, ty: ty + dy });
    }
    for (let dx = w - 1; dx >= 0; dx--) {
      if (this.map.isWalkable(tx + dx, ty - 1)) tiles.push({ tx: tx + dx, ty: ty - 1 });
    }
    for (let dy = h - 1; dy >= 0; dy--) {
      if (this.map.isWalkable(tx - 1, ty + dy)) tiles.push({ tx: tx - 1, ty: ty + dy });
    }
    return tiles;
  }

  findSpawnTileNearRect(
    tx: number,
    ty: number,
    w: number,
    h: number,
  ): { tx: number; ty: number } | null {
    const tiles = this.getPerimeterWalkableTiles(tx, ty, w, h);
    if (tiles.length > 0) return tiles[0]!;
    return this.map.findNearestWalkable(tx + Math.floor(w / 2), ty + h, 5);
  }

  getBuildingCenterSub(b: BuildingEntity): { x: number; y: number } {
    return {
      x: b.tx * SUBTILES_PER_TILE + Math.floor((b.footprintW * SUBTILES_PER_TILE) / 2),
      y: b.ty * SUBTILES_PER_TILE + Math.floor((b.footprintH * SUBTILES_PER_TILE) / 2),
    };
  }

  enqueueCommand(cmd: SimCommand): void {
    this.pendingCommands.push(cmd);
  }

  applyCommand(cmd: SimCommand): void {
    const pushOrder = (u: UnitEntity, order: Order, queue: boolean) => {
      if (!queue) {
        u.orders = [order];
        u.path = [];
      } else {
        u.orders.push(order);
      }
    };

    switch (cmd.type) {
      case "move": {
        for (const id of cmd.unitIds) {
          const u = this.units.get(id);
          if (u && u.owner === cmd.playerId) {
            pushOrder(u, { kind: "move", x: cmd.x, y: cmd.y }, cmd.queue);
          }
        }
        break;
      }
      case "attackMove": {
        for (const id of cmd.unitIds) {
          const u = this.units.get(id);
          if (u && u.owner === cmd.playerId) {
            pushOrder(u, { kind: "attackMove", x: cmd.x, y: cmd.y }, cmd.queue);
          }
        }
        break;
      }
      case "attackEntity": {
        for (const id of cmd.unitIds) {
          const u = this.units.get(id);
          if (u && u.owner === cmd.playerId) {
            pushOrder(u, { kind: "attackEntity", targetId: cmd.targetId }, cmd.queue);
          }
        }
        break;
      }
      case "patrol": {
        for (const id of cmd.unitIds) {
          const u = this.units.get(id);
          if (u && u.owner === cmd.playerId) {
            pushOrder(
              u,
              {
                kind: "patrol",
                x: cmd.x,
                y: cmd.y,
                originX: u.x,
                originY: u.y,
              },
              cmd.queue,
            );
          }
        }
        break;
      }
      case "stop": {
        for (const id of cmd.unitIds) {
          const u = this.units.get(id);
          if (u && u.owner === cmd.playerId) {
            u.orders = [];
            u.path = [];
          }
        }
        break;
      }
      case "holdPosition": {
        for (const id of cmd.unitIds) {
          const u = this.units.get(id);
          if (u && u.owner === cmd.playerId) {
            u.orders = [{ kind: "holdPosition" }];
            u.path = [];
          }
        }
        break;
      }
      case "gather": {
        for (const id of cmd.unitIds) {
          const u = this.units.get(id);
          if (u && u.owner === cmd.playerId && this.getUnitDef(u).isWorker) {
            pushOrder(u, { kind: "gather", resourceId: cmd.resourceId }, cmd.queue);
          }
        }
        break;
      }
      case "gatherForest": {
        for (const id of cmd.unitIds) {
          const u = this.units.get(id);
          if (u && u.owner === cmd.playerId && this.getUnitDef(u).isWorker) {
            pushOrder(
              u,
              { kind: "gatherForest", tx: cmd.tx, ty: cmd.ty },
              cmd.queue,
            );
          }
        }
        break;
      }
      case "build": {
        const faction = this.getFactionForPlayer(cmd.playerId);
        const bDef = faction.buildings[cmd.buildingDefId];
        if (!bDef) break;
        if (!this.hasPrerequisites(cmd.playerId, bDef.prerequisites)) break;
        if (!this.canPlaceBuildingDef(bDef, cmd.tx, cmd.ty)) {
          break;
        }
        const workers = cmd.unitIds
          .map((id) => this.units.get(id))
          .filter((u): u is UnitEntity => !!u && u.owner === cmd.playerId && this.getUnitDef(u).isWorker);
        if (workers.length === 0) break;
        if (!this.spendResources(cmd.playerId, bDef.cost)) break;
        const b = this.spawnBuilding(cmd.playerId, cmd.buildingDefId, cmd.tx, cmd.ty, false);
        for (const w of workers) {
          let resumeOrder: Order | undefined;
          if (!cmd.queue) {
            const cur = w.orders[0];
            if (cur?.kind === "gather" || cur?.kind === "gatherForest") {
              resumeOrder = { ...cur };
            } else if (cur?.kind === "returnResource" && w.lastGatherTarget) {
              resumeOrder =
                w.lastGatherTarget.kind === "node"
                  ? { kind: "gather", resourceId: w.lastGatherTarget.resourceId }
                  : {
                      kind: "gatherForest",
                      tx: w.lastGatherTarget.tx,
                      ty: w.lastGatherTarget.ty,
                    };
            } else if (
              cur &&
              (cur.kind === "move" ||
                cur.kind === "attackMove" ||
                cur.kind === "patrol" ||
                cur.kind === "holdPosition" ||
                cur.kind === "repair")
            ) {
              resumeOrder = { ...cur };
            } else if (cur?.kind === "build" && cur.resumeOrder) {
              resumeOrder = { ...cur.resumeOrder };
            } else {
              resumeOrder = { kind: "move", x: w.x, y: w.y };
            }
          }
          pushOrder(
            w,
            {
              kind: "build",
              buildingDefId: cmd.buildingDefId,
              tx: cmd.tx,
              ty: cmd.ty,
              buildingId: b.id,
              resumeOrder,
            },
            cmd.queue,
          );
        }
        break;
      }
      case "repair": {
        const target = this.buildings.get(cmd.buildingId);
        if (!target || target.owner !== cmd.playerId) break;
        for (const id of cmd.unitIds) {
          const u = this.units.get(id);
          if (u && u.owner === cmd.playerId && this.getUnitDef(u).isWorker) {
            pushOrder(u, { kind: "repair", buildingId: cmd.buildingId }, cmd.queue);
          }
        }
        break;
      }
      case "train": {
        enqueueTrain(this, cmd.playerId, cmd.buildingId, cmd.unitDefId);
        break;
      }
      case "research": {
        enqueueResearch(this, cmd.playerId, cmd.buildingId, cmd.techDefId);
        break;
      }
      case "setRally": {
        for (const bid of cmd.buildingIds) {
          const b = this.buildings.get(bid);
          if (b && b.owner === cmd.playerId) {
            b.rallyX = cmd.x;
            b.rallyY = cmd.y;
            b.rallyResourceId = cmd.resourceId ?? null;
            b.rallyForestTile = cmd.forestTile ?? null;
          }
        }
        break;
      }
      case "castAbility": {
        for (const id of cmd.unitIds) {
          const u = this.units.get(id);
          if (!u || u.owner !== cmd.playerId) continue;
          const def = this.getUnitDef(u);
          if (!def.abilities.includes(cmd.abilityId)) continue;
          // Immediate cast if in range or self-cast and not queued
          if (!cmd.queue) {
            const casted = executeAbilityCast(this, u, cmd.abilityId, cmd.x, cmd.y);
            if (!casted) {
              pushOrder(
                u,
                { kind: "castAbility", abilityId: cmd.abilityId, x: cmd.x, y: cmd.y },
                false,
              );
            }
          } else {
            pushOrder(
              u,
              { kind: "castAbility", abilityId: cmd.abilityId, x: cmd.x, y: cmd.y },
              true,
            );
          }
        }
        break;
      }
    }
  }

  /** Moves a unit toward a sub-tile point using A* pathing. Returns true when arrived. */
  moveUnitToward(unit: UnitEntity, targetX: number, targetY: number, arrivalDist = 350): boolean {
    const d = distSub(unit.x, unit.y, targetX, targetY);
    if (d <= arrivalDist) {
      unit.path = [];
      return true;
    }

    const stats = this.getEffectiveUnitStats(unit);
    if (stats.moveSpeedSubTiles <= 0) return false;

    const curTile = subToTile(unit.x, unit.y);
    const goalTile = subToTile(targetX, targetY);

    if (
      unit.path.length === 0 ||
      unit.pathTargetTx !== goalTile.tx ||
      unit.pathTargetTy !== goalTile.ty
    ) {
      unit.path = findPath(this.map, curTile.tx, curTile.ty, goalTile.tx, goalTile.ty);
      unit.pathTargetTx = goalTile.tx;
      unit.pathTargetTy = goalTile.ty;
    }

    let stepX = targetX;
    let stepY = targetY;

    if (unit.path.length > 0) {
      const nextTile = unit.path[0]!;
      const wp = tileToSubCenter(nextTile.tx, nextTile.ty);
      if (distSub(unit.x, unit.y, wp.x, wp.y) <= 260) {
        unit.path.shift();
        if (unit.path.length > 0) {
          const after = unit.path[0]!;
          const wp2 = tileToSubCenter(after.tx, after.ty);
          stepX = wp2.x;
          stepY = wp2.y;
        }
      } else {
        stepX = wp.x;
        stepY = wp.y;
      }
    }

    const dx = stepX - unit.x;
    const dy = stepY - unit.y;
    const stepDist = isqrt(dx * dx + dy * dy);
    if (stepDist === 0) return false;

    const speed = Math.min(stats.moveSpeedSubTiles, stepDist);
    const nx = unit.x + Math.trunc((dx * speed) / stepDist);
    const ny = unit.y + Math.trunc((dy * speed) / stepDist);

    const nextTilePos = subToTile(nx, ny);
    if (
      this.map.isWalkable(nextTilePos.tx, nextTilePos.ty) ||
      (nextTilePos.tx === curTile.tx && nextTilePos.ty === curTile.ty)
    ) {
      unit.x = nx;
      unit.y = ny;
      unit.facing = computeFacing8(dx, dy);
    } else {
      // Re-path next tick if newly blocked
      unit.path = [];
    }

    return distSub(unit.x, unit.y, targetX, targetY) <= arrivalDist;
  }

  /** Local deterministic separation so units don't stack on identical pixels. */
  private applyUnitSeparation(): void {
    const unitList = Array.from(this.units.values());
    const minSep = 520;
    for (let i = 0; i < unitList.length; i++) {
      const a = unitList[i]!;
      if (a.snaredTicks > 0) continue;
      let pushX = 0;
      let pushY = 0;
      for (let j = 0; j < unitList.length; j++) {
        if (i === j) continue;
        const b = unitList[j]!;
        const dx = a.x - b.x;
        const dy = a.y - b.y;
        if (Math.abs(dx) >= minSep || Math.abs(dy) >= minSep) continue;
        const d = isqrt(dx * dx + dy * dy);
        if (d < minSep) {
          if (d === 0) {
            pushX += a.id < b.id ? -35 : 35;
            pushY += a.id < b.id ? -25 : 25;
          } else {
            const strength = Math.trunc(((minSep - d) * 65) / minSep);
            pushX += Math.trunc((dx * strength) / d);
            pushY += Math.trunc((dy * strength) / d);
          }
        }
      }
      if (pushX !== 0 || pushY !== 0) {
        const nx = Math.max(
          HALF_TILE,
          Math.min(this.map.width * SUBTILES_PER_TILE - HALF_TILE, a.x + pushX),
        );
        const ny = Math.max(
          HALF_TILE,
          Math.min(this.map.height * SUBTILES_PER_TILE - HALF_TILE, a.y + pushY),
        );
        const t = subToTile(nx, ny);
        if (this.map.isWalkable(t.tx, t.ty)) {
          a.x = nx;
          a.y = ny;
        }
      }
    }
  }

  updateFog(): void {
    this.fog.beginTick();
    for (const u of this.units.values()) {
      const t = subToTile(u.x, u.y);
      this.fog.revealCircle(u.owner, t.tx, t.ty, this.getUnitDef(u).sightTiles);
    }
    for (const b of this.buildings.values()) {
      const cx = b.tx + Math.floor(b.footprintW / 2);
      const cy = b.ty + Math.floor(b.footprintH / 2);
      this.fog.revealCircle(b.owner, cx, cy, this.getBuildingDef(b).sightTiles);
    }
    for (const e of this.effects.values()) {
      if (e.kind === "torchFlare") {
        const t = subToTile(e.x, e.y);
        const rTiles = Math.max(1, Math.floor(e.radiusSubTiles / SUBTILES_PER_TILE));
        this.fog.revealCircle(e.owner, t.tx, t.ty, rTiles);
      }
    }
  }

  private checkVictory(): void {
    if (this.winner !== null || this.useCustomVictory) return;
    const alivePlayers: PlayerId[] = [];
    for (const p of this.players.values()) {
      let hasAssets = false;
      for (const b of this.buildings.values()) {
        if (b.owner === p.id) {
          hasAssets = true;
          break;
        }
      }
      if (!hasAssets) {
        for (const u of this.units.values()) {
          if (u.owner === p.id) {
            hasAssets = true;
            break;
          }
        }
      }
      if (!hasAssets) {
        p.defeated = true;
      } else {
        alivePlayers.push(p.id);
      }
    }
    if (alivePlayers.length === 1) {
      this.winner = alivePlayers[0]!;
    }
  }

  /** Advances the deterministic simulation by exactly 1 tick (50ms / 20 Hz). */
  step(commands: SimCommand[] = []): void {
    const allCmds = this.pendingCommands.length > 0
      ? this.pendingCommands.splice(0).concat(commands)
      : commands;
    for (const cmd of allCmds) {
      this.applyCommand(cmd);
    }

    this.tick++;

    for (const b of this.buildings.values()) {
      b.buildersThisTick = 0;
    }

    // Tick unit cooldowns, buffs, and orders
    for (const unit of Array.from(this.units.values())) {
      if (!this.units.has(unit.id)) continue;
      if (unit.attackCooldown > 0) unit.attackCooldown--;
      if (unit.warChantTicks > 0) unit.warChantTicks--;
      if (unit.ambushLungeTicks > 0) unit.ambushLungeTicks--;
      if (unit.snaredTicks > 0) unit.snaredTicks--;
      for (const abId of Object.keys(unit.abilityCooldowns)) {
        const cd = unit.abilityCooldowns[abId]!;
        if (cd > 0) unit.abilityCooldowns[abId] = cd - 1;
      }

      const handledByEconomy = tickEconomyOrder(this, unit);
      if (!handledByEconomy) {
        tickCombatAndAbilities(this, unit);
      }
    }

    this.applyUnitSeparation();
    tickBuildingAttacks(this);
    tickProjectiles(this);
    tickActiveEffects(this);
    tickProductionAndResearch(this);
    this.triggers.tick(this);
    this.updateFog();
    this.checkVictory();
  }

  /**
   * Computes a deterministic 32-bit FNV-1a hash of the entire simulation state.
   * Used to guarantee bit-identical replay and lockstep readiness.
   */
  computeStateHash(): number {
    let h = 0x811c9dc5;
    const mix = (n: number) => {
      h ^= n & 0xff;
      h = Math.imul(h, 0x01000193);
      h ^= (n >>> 8) & 0xff;
      h = Math.imul(h, 0x01000193);
      h ^= (n >>> 16) & 0xff;
      h = Math.imul(h, 0x01000193);
      h ^= (n >>> 24) & 0xff;
      h = Math.imul(h, 0x01000193);
    };

    mix(this.tick);
    mix(this.rng.getState());
    for (const p of this.players.values()) {
      mix(p.id);
      mix(p.resources.food);
      mix(p.resources.timber);
      mix(p.resources.flint);
      mix(p.supplyUsed);
      mix(p.supplyCap);
      mix(p.researchedTechs.size);
    }
    for (const u of this.units.values()) {
      mix(u.id);
      mix(u.x);
      mix(u.y);
      mix(u.hp);
      mix(u.carryingAmount);
      mix(u.orders.length);
    }
    for (const b of this.buildings.values()) {
      mix(b.id);
      mix(b.hp);
      mix(b.buildProgress);
      mix(b.queue.length);
    }
    for (const r of this.resources.values()) {
      mix(r.id);
      mix(r.amount);
    }
    return h >>> 0;
  }
}

function computeFacing8(dx: number, dy: number): number {
  // 0=E, 1=SE, 2=S, 3=SW, 4=W, 5=NW, 6=N, 7=NE
  if (dx === 0 && dy === 0) return 0;
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax > ay * 2) return dx > 0 ? 0 : 4;
  if (ay > ax * 2) return dy > 0 ? 2 : 6;
  if (dx > 0 && dy > 0) return 1;
  if (dx < 0 && dy > 0) return 3;
  if (dx < 0 && dy < 0) return 5;
  return 7;
}
