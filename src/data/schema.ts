export type ResourceType = "food" | "timber" | "flint";

export interface ResourceCost {
  food: number;
  timber: number;
  flint: number;
}

export type FactionId = "sapiens" | "neanderthal" | "denisovan";

export type BuildRole = "townHall" | "housing" | "barracks" | "forge" | "special" | "quarry";

export type AbilityEffectKind =
  | "warChant"
  | "torchFlare"
  | "ambushLunge"
  | "snareTrap"
  | "highlandMend"
  | "obsidianVolley";

export interface AbilityDef {
  id: string;
  name: string;
  description: string;
  targetMode: "point" | "self";
  cooldownTicks: number;
  rangeSubTiles: number;
  radiusSubTiles: number;
  durationTicks: number;
  effectKind: AbilityEffectKind;
}

export type AttackClass = "melee" | "ranged";

export interface UnitDef {
  id: string;
  faction: FactionId;
  name: string;
  cost: ResourceCost;
  supplyCost: number;
  trainTicks: number;
  maxHp: number;
  armor: number;
  damage: number;
  attackClass: AttackClass;
  attackRangeSubTiles: number;
  attackCooldownTicks: number;
  projectileSpeedSubTiles: number; // 0 for instant melee
  moveSpeedSubTiles: number; // sub-tiles per tick (1000 sub-tiles = 1 tile, 20 ticks/sec)
  sightTiles: number;
  isWorker: boolean;
  carryCapacity: number;
  gatherAmountPerTick: number;
  abilities: string[];
  prerequisites: string[]; // building or tech IDs required
  spriteKey: string;
}

export interface BuildingAttackDef {
  damage: number;
  rangeSubTiles: number;
  cooldownTicks: number;
  projectileSpeedSubTiles: number;
}

export interface BuildingDef {
  id: string;
  faction: FactionId;
  role: BuildRole;
  name: string;
  cost: ResourceCost;
  buildTicks: number;
  footprintW: number;
  footprintH: number;
  maxHp: number;
  armor: number;
  sightTiles: number;
  supplyProvided: number;
  isDropOff: boolean;
  trains: string[];
  researches: string[];
  prerequisites: string[];
  requiresResourceType?: ResourceType;
  attack?: BuildingAttackDef;
  spriteKey: string;
}

export interface TechEffect {
  filter: "all" | "melee" | "ranged" | "worker";
  stat: "damage" | "range" | "armor" | "moveSpeed";
  delta: number;
}

export interface TechDef {
  id: string;
  faction: FactionId;
  name: string;
  description: string;
  cost: ResourceCost;
  researchTicks: number;
  prerequisites: string[];
  effects: TechEffect[];
}

export interface FactionDef {
  id: FactionId;
  name: string;
  subtitle: string;
  implemented: boolean;
  primaryColor: [number, number, number];
  accentColor: [number, number, number];
  startingTownHall: string;
  startingWorker: string;
  startingWorkersCount: number;
  units: Record<string, UnitDef>;
  buildings: Record<string, BuildingDef>;
  techs: Record<string, TechDef>;
  abilities: Record<string, AbilityDef>;
}

export type TerrainType =
  | "grass"
  | "dirt"
  | "cleared"
  | "water"
  | "shallow"
  | "forest"
  | "brush"
  | "rock";

export interface MapResourceSpawn {
  type: ResourceType;
  tileX: number;
  tileY: number;
  amount: number;
}

export interface MapStartLocation {
  playerId: number;
  tileX: number;
  tileY: number;
}

export interface MapPlayerConfig {
  id: number;
  name?: string;
  faction: FactionId;
  isAI: boolean;
  startingResources?: ResourceCost;
  spawnDefaultBase?: boolean;
}

export interface MapPlacedUnit {
  id?: string;
  owner: number;
  defId: string;
  tileX: number;
  tileY: number;
  hp?: number;
}

export interface MapPlacedBuilding {
  id?: string;
  owner: number;
  defId: string;
  tileX: number;
  tileY: number;
  complete?: boolean;
  hp?: number;
}

export interface MapLocation {
  id: string;
  name: string;
  x1: number; // inclusive tile X
  y1: number; // inclusive tile Y
  x2: number; // inclusive tile X
  y2: number; // inclusive tile Y
}

export type TriggerCompareOp = "atLeast" | "atMost" | "exactly";

export type TriggerCondition =
  | { kind: "always" }
  | { kind: "elapsedTime"; compare: TriggerCompareOp; seconds: number }
  | {
      kind: "bring";
      playerId: number;
      unitDefId: string; // "any" or specific unitDefId
      locationId: string;
      compare: TriggerCompareOp;
      count: number;
    }
  | {
      kind: "command";
      playerId: number;
      entityDefId: string; // "any_unit" | "any_building" | specific unitDefId or buildingDefId
      compare: TriggerCompareOp;
      count: number;
    }
  | {
      kind: "accumulate";
      playerId: number;
      resource: ResourceType;
      compare: TriggerCompareOp;
      amount: number;
    }
  | {
      kind: "deaths";
      playerId: number;
      unitDefId: string; // "any" or specific unitDefId
      compare: TriggerCompareOp;
      count: number;
    }
  | {
      kind: "switchIs";
      switchIndex: number; // 1..16
      state: "set" | "cleared";
    }
  | {
      kind: "seasonIs";
      seasonId: "spring" | "summer" | "autumn" | "winter";
    };

export type TriggerAction =
  | { kind: "displayText"; text: string; durationSeconds?: number }
  | {
      kind: "createUnit";
      playerId: number;
      unitDefId: string;
      count: number;
      locationId: string;
    }
  | {
      kind: "removeUnitAtLocation";
      playerId: number;
      unitDefId: string; // "any" or specific unitDefId
      locationId: string;
      count: number; // 0 = all
    }
  | {
      kind: "killUnitAtLocation";
      playerId: number;
      unitDefId: string; // "any" or specific unitDefId
      locationId: string;
      count: number; // 0 = all
    }
  | {
      kind: "orderUnits";
      playerId: number;
      unitDefId: string; // "any" or specific unitDefId
      fromLocationId: string;
      toLocationId: string;
      order: "move" | "attackMove" | "patrol";
    }
  | {
      kind: "setResources";
      playerId: number;
      resource: ResourceType;
      op: "set" | "add" | "subtract";
      amount: number;
    }
  | {
      kind: "setSwitch";
      switchIndex: number; // 1..16
      op: "set" | "clear" | "toggle";
    }
  | { kind: "victory"; playerId: number }
  | { kind: "defeat"; playerId: number }
  | { kind: "centerView"; locationId: string }
  | { kind: "preserveTrigger" }
  | { kind: "comment"; text: string };

export interface MapTrigger {
  id: string;
  name: string;
  enabled: boolean;
  players: number[]; // owner player IDs (for organizational/Brood War parity)
  conditions: TriggerCondition[];
  actions: TriggerAction[];
  /** Optional minimum seconds between repeat executions when Preserve Trigger is used. */
  cooldownSeconds?: number;
}

export interface MapDef {
  id: string;
  name: string;
  description?: string;
  width: number;
  height: number;
  terrain: TerrainType[]; // row-major width * height
  forestTimberPerTile: number;
  brushTimberPerTile: number;
  resources: MapResourceSpawn[];
  starts: MapStartLocation[];
  players?: MapPlayerConfig[];
  placedUnits?: MapPlacedUnit[];
  placedBuildings?: MapPlacedBuilding[];
  locations?: MapLocation[];
  triggers?: MapTrigger[];
  switchNames?: Record<number, string>;
  useCustomVictory?: boolean;
}
