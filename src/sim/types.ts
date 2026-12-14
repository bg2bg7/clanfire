import type { FactionId, ResourceType } from "../data/schema.ts";

export const SUBTILES_PER_TILE = 1000;
export const HALF_TILE = 500;
export const TICKS_PER_SECOND = 20;
export const TICK_MS = 1000 / TICKS_PER_SECOND;
export const MAX_SUPPLY_CAP = 100;
export const FULL_EFFICIENCY_PERMILLE = 1000;
export const MIN_EFFICIENCY_PERMILLE = 250;
export const RAW_FLINT_EFFICIENCY_PERMILLE = 250;

export type EntityId = number;
export type PlayerId = number;

export interface Vec2i {
  x: number; // sub-tiles
  y: number; // sub-tiles
}

export interface TilePos {
  tx: number;
  ty: number;
}

export function tileToSubCenter(tx: number, ty: number): Vec2i {
  return {
    x: tx * SUBTILES_PER_TILE + HALF_TILE,
    y: ty * SUBTILES_PER_TILE + HALF_TILE,
  };
}

export function subToTile(x: number, y: number): TilePos {
  return {
    tx: Math.floor(x / SUBTILES_PER_TILE),
    ty: Math.floor(y / SUBTILES_PER_TILE),
  };
}

/** Deterministic integer square root (floor). */
export function isqrt(n: number): number {
  if (n <= 0) return 0;
  let x = Math.floor(Math.sqrt(n));
  // Guard against any float rounding edge case
  while ((x + 1) * (x + 1) <= n) x++;
  while (x * x > n) x--;
  return x;
}

export function distSub(ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  return isqrt(dx * dx + dy * dy);
}

export type Order =
  | { kind: "move"; x: number; y: number }
  | { kind: "attackMove"; x: number; y: number }
  | { kind: "attackEntity"; targetId: EntityId }
  | { kind: "patrol"; x: number; y: number; originX: number; originY: number }
  | { kind: "holdPosition" }
  | { kind: "gather"; resourceId: EntityId }
  | { kind: "gatherForest"; tx: number; ty: number }
  | { kind: "returnResource"; dropOffId: EntityId }
  | {
      kind: "build";
      buildingDefId: string;
      tx: number;
      ty: number;
      buildingId?: EntityId;
      /** Previous task or location to auto-resume after construction completes. */
      resumeOrder?: Order;
    }
  | { kind: "repair"; buildingId: EntityId }
  | { kind: "castAbility"; abilityId: string; x: number; y: number };

export interface UnitEntity {
  kind: "unit";
  id: EntityId;
  owner: PlayerId;
  defId: string;
  x: number; // sub-tiles
  y: number; // sub-tiles
  facing: number; // 0..7 (8 oblique directions)
  hp: number;
  maxHp: number;
  orders: Order[];
  path: TilePos[];
  pathTargetTx: number;
  pathTargetTy: number;
  attackCooldown: number;
  abilityCooldowns: Record<string, number>;
  // Worker carrying state
  carryingType: ResourceType | null;
  carryingAmount: number;
  /** Effective yield multiplier in permille (1000 = 100%) captured when harvesting. */
  carryingEffPermille: number;
  lastGatherTarget:
    | { kind: "node"; resourceId: EntityId }
    | { kind: "forest"; tx: number; ty: number }
    | null;
  // Status buffs/debuffs (ticks remaining)
  warChantTicks: number;
  ambushLungeTicks: number;
  snaredTicks: number;
}

export interface ProductionItem {
  kind: "unit" | "tech";
  defId: string;
  remainingTicks: number;
  totalTicks: number;
}

export interface BuildingEntity {
  kind: "building";
  id: EntityId;
  owner: PlayerId;
  defId: string;
  tx: number; // top-left tile X
  ty: number; // top-left tile Y
  footprintW: number;
  footprintH: number;
  hp: number;
  maxHp: number;
  complete: boolean;
  buildProgress: number;
  buildTotal: number;
  queue: ProductionItem[];
  rallyX: number;
  rallyY: number;
  rallyResourceId: EntityId | null;
  rallyForestTile: TilePos | null;
  attackCooldown: number;
  /** Number of workers that contributed build progress on the current tick (reset each tick). */
  buildersThisTick: number;
  /** Integer fractional accumulators (denominator = buildTotal * 100) for multi-builder extra cost. */
  extraCostFoodAcc: number;
  extraCostTimberAcc: number;
  extraCostFlintAcc: number;
}

export interface ResourceNode {
  kind: "resource";
  id: EntityId;
  resourceType: ResourceType;
  tx: number;
  ty: number;
  x: number;
  y: number;
  /** Remaining richness before hitting the permanent 25% efficiency floor (node is never destroyed). */
  amount: number;
  maxAmount: number;
  /** Current node efficiency in permille (1000 = 100%, floors permanently at 250 = 25%). */
  efficiencyPermille: number;
  /** Optional completed or under-construction Quarry building on this Flint outcrop. */
  quarryBuildingId: EntityId | null;
}

export interface Projectile {
  id: EntityId;
  owner: PlayerId;
  sourceId: EntityId;
  targetId: EntityId;
  x: number;
  y: number;
  targetX: number;
  targetY: number;
  speedSubTiles: number;
  damage: number;
}

export interface ActiveEffect {
  id: EntityId;
  owner: PlayerId;
  kind: "torchFlare" | "snareTrap" | "highlandMend" | "obsidianVolley";
  x: number;
  y: number;
  radiusSubTiles: number;
  remainingTicks: number;
  triggered: boolean;
}

export interface PlayerState {
  id: PlayerId;
  faction: FactionId;
  isAI: boolean;
  resources: Record<ResourceType, number>;
  supplyUsed: number;
  supplyCap: number;
  researchedTechs: Set<string>;
  defeated: boolean;
}

export type SimCommand =
  | {
      type: "move";
      playerId: PlayerId;
      unitIds: EntityId[];
      x: number;
      y: number;
      queue: boolean;
    }
  | {
      type: "attackMove";
      playerId: PlayerId;
      unitIds: EntityId[];
      x: number;
      y: number;
      queue: boolean;
    }
  | {
      type: "attackEntity";
      playerId: PlayerId;
      unitIds: EntityId[];
      targetId: EntityId;
      queue: boolean;
    }
  | {
      type: "patrol";
      playerId: PlayerId;
      unitIds: EntityId[];
      x: number;
      y: number;
      queue: boolean;
    }
  | {
      type: "stop";
      playerId: PlayerId;
      unitIds: EntityId[];
    }
  | {
      type: "holdPosition";
      playerId: PlayerId;
      unitIds: EntityId[];
    }
  | {
      type: "gather";
      playerId: PlayerId;
      unitIds: EntityId[];
      resourceId: EntityId;
      queue: boolean;
    }
  | {
      type: "gatherForest";
      playerId: PlayerId;
      unitIds: EntityId[];
      tx: number;
      ty: number;
      queue: boolean;
    }
  | {
      type: "build";
      playerId: PlayerId;
      unitIds: EntityId[];
      buildingDefId: string;
      tx: number;
      ty: number;
      queue: boolean;
    }
  | {
      type: "repair";
      playerId: PlayerId;
      unitIds: EntityId[];
      buildingId: EntityId;
      queue: boolean;
    }
  | {
      type: "train";
      playerId: PlayerId;
      buildingId: EntityId;
      unitDefId: string;
    }
  | {
      type: "research";
      playerId: PlayerId;
      buildingId: EntityId;
      techDefId: string;
    }
  | {
      type: "setRally";
      playerId: PlayerId;
      buildingIds: EntityId[];
      x: number;
      y: number;
      resourceId?: EntityId | null;
      forestTile?: TilePos | null;
    }
  | {
      type: "castAbility";
      playerId: PlayerId;
      unitIds: EntityId[];
      abilityId: string;
      x: number;
      y: number;
      queue: boolean;
    };
