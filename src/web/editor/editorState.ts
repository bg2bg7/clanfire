import { FACTIONS } from "../../data/factions/index.ts";
import { createRiverValleyMap } from "../../data/maps/river_valley.ts";
import type {
  BuildingDef,
  MapDef,
  MapLocation,
  MapPlacedBuilding,
  MapPlacedUnit,
  MapPlayerConfig,
  MapResourceSpawn,
  MapTrigger,
  TerrainType,
  UnitDef,
} from "../../data/schema.ts";
import { validateCustomMapDef } from "../../sim/triggers.ts";

export type EditorLayer =
  | "terrain"
  | "resources"
  | "units"
  | "buildings"
  | "locations"
  | "starts"
  | "select";

export type BrushSize = 1 | 2 | 3 | 5 | "fill";

export type SelectedEditorObject =
  | { kind: "unit"; index: number }
  | { kind: "building"; index: number }
  | { kind: "resource"; index: number }
  | { kind: "location"; index: number }
  | { kind: "start"; index: number };

export const ALL_TERRAINS: Array<{ id: TerrainType; label: string; spriteKey: string }> = [
  { id: "grass", label: "Grass", spriteKey: "tile_grass" },
  { id: "dirt", label: "Dirt", spriteKey: "tile_dirt" },
  { id: "cleared", label: "Cleared", spriteKey: "tile_cleared" },
  { id: "water", label: "Deep Water", spriteKey: "tile_water" },
  { id: "shallow", label: "Shallow Ford", spriteKey: "tile_shallow" },
  { id: "forest", label: "Deep Forest", spriteKey: "tile_forest" },
  { id: "brush", label: "Thin Brush", spriteKey: "tile_brush" },
  { id: "rock", label: "Rock Cliff", spriteKey: "tile_rock" },
];

export const EDITOR_STORAGE_KEY = "clanfire_editor_map";

export function getAllUnitDefs(): UnitDef[] {
  const list: UnitDef[] = [];
  for (const faction of Object.values(FACTIONS)) {
    if (!faction.implemented) continue;
    for (const u of Object.values(faction.units)) {
      list.push(u);
    }
  }
  return list;
}

export function getAllBuildingDefs(): BuildingDef[] {
  const list: BuildingDef[] = [];
  for (const faction of Object.values(FACTIONS)) {
    if (!faction.implemented) continue;
    for (const b of Object.values(faction.buildings)) {
      list.push(b);
    }
  }
  return list;
}

export function findUnitDef(defId: string): UnitDef | undefined {
  for (const faction of Object.values(FACTIONS)) {
    if (faction.units[defId]) return faction.units[defId];
  }
  return undefined;
}

export function findBuildingDef(defId: string): BuildingDef | undefined {
  for (const faction of Object.values(FACTIONS)) {
    if (faction.buildings[defId]) return faction.buildings[defId];
  }
  return undefined;
}

function defaultPlayers(): MapPlayerConfig[] {
  return [
    {
      id: 0,
      name: "Player 1",
      faction: "sapiens",
      isAI: false,
      startingResources: { food: 160, timber: 160, flint: 60 },
      spawnDefaultBase: true,
    },
    {
      id: 1,
      name: "Player 2",
      faction: "neanderthal",
      isAI: true,
      startingResources: { food: 160, timber: 160, flint: 60 },
      spawnDefaultBase: true,
    },
  ];
}

export function normalizeEditorMap(raw: MapDef): MapDef {
  return {
    ...raw,
    description: raw.description ?? "",
    terrain: raw.terrain.slice(),
    resources: raw.resources.map((r) => ({ ...r })),
    starts: raw.starts.map((s) => ({ ...s })),
    players:
      raw.players && raw.players.length >= 2
        ? raw.players.map((p) => ({
            ...p,
            startingResources: p.startingResources
              ? { ...p.startingResources }
              : { food: 160, timber: 160, flint: 60 },
            spawnDefaultBase: p.spawnDefaultBase ?? true,
          }))
        : defaultPlayers(),
    placedUnits: (raw.placedUnits ?? []).map((u) => ({ ...u })),
    placedBuildings: (raw.placedBuildings ?? []).map((b) => ({ ...b })),
    locations: (raw.locations ?? []).map((l) => ({ ...l })),
    triggers: (raw.triggers ?? []).map((t) => ({
      ...t,
      players: [...t.players],
      conditions: t.conditions.map((c) => ({ ...c })),
      actions: t.actions.map((a) => ({ ...a })),
    })),
    switchNames: { ...(raw.switchNames ?? {}) },
    useCustomVictory: raw.useCustomVictory ?? false,
  };
}

export function createBlankMap(
  name: string,
  size: number,
  baseTerrain: TerrainType = "grass",
): MapDef {
  const s = Math.max(16, Math.min(128, Math.floor(size)));
  const terrain = new Array<TerrainType>(s * s).fill(baseTerrain);
  return normalizeEditorMap({
    id: `custom_${Date.now()}`,
    name: name.trim() || "Untitled Valley",
    description: "Custom Clanfire scenario",
    width: s,
    height: s,
    terrain,
    forestTimberPerTile: 160,
    brushTimberPerTile: 80,
    resources: [],
    starts: [
      { playerId: 0, tileX: 6, tileY: 6 },
      { playerId: 1, tileX: Math.max(10, s - 9), tileY: Math.max(10, s - 9) },
    ],
    locations: [
      {
        id: "loc_center",
        name: "Center Arena",
        x1: Math.floor(s / 2) - 4,
        y1: Math.floor(s / 2) - 4,
        x2: Math.floor(s / 2) + 4,
        y2: Math.floor(s / 2) + 4,
      },
    ],
    triggers: [],
  });
}

export function createRiverValleyTemplate(): MapDef {
  const base = createRiverValleyMap();
  return normalizeEditorMap({
    ...base,
    id: "river_valley_custom",
    name: "River Valley (Custom)",
    description: "Customizable River Valley skirmish with sample locations and briefing trigger.",
    locations: [
      { id: "loc_p1_base", name: "Player 1 Base", x1: 4, y1: 4, x2: 14, y2: 14 },
      { id: "loc_center_ford", name: "Center Ford", x1: 28, y1: 28, x2: 35, y2: 35 },
      { id: "loc_p2_base", name: "Player 2 Base", x1: 49, y1: 49, x2: 59, y2: 59 },
    ],
    triggers: [
      {
        id: "trig_welcome",
        name: "Opening Briefing",
        enabled: true,
        players: [0],
        conditions: [{ kind: "elapsedTime", compare: "atLeast", seconds: 1 }],
        actions: [
          {
            kind: "displayText",
            text: "Elder Scout: Hold the Center Ford and drive back the rival clan!",
            durationSeconds: 8,
          },
        ],
      },
    ],
  });
}

export class EditorState {
  map: MapDef;
  layer: EditorLayer = "terrain";
  terrainBrush: TerrainType = "grass";
  brushSize: BrushSize = 1;
  resourceType: "food" | "flint" = "food";
  resourceAmount = 450;
  unitDefId = "sapiens_spear_runner";
  buildingDefId = "sapiens_lodge";
  owner = 0;

  showGrid = true;
  showLocations = true;
  zoom = 1;

  selected: SelectedEditorObject | null = null;

  private undoStack: string[] = [];
  private redoStack: string[] = [];
  private readonly maxHistory = 40;

  constructor(initialMap?: MapDef) {
    this.map = normalizeEditorMap(initialMap ?? createRiverValleyTemplate());
  }

  canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  pushUndo(): void {
    this.undoStack.push(JSON.stringify(this.map));
    if (this.undoStack.length > this.maxHistory) {
      this.undoStack.shift();
    }
    this.redoStack = [];
  }

  undo(): boolean {
    const prev = this.undoStack.pop();
    if (!prev) return false;
    this.redoStack.push(JSON.stringify(this.map));
    this.map = normalizeEditorMap(JSON.parse(prev) as MapDef);
    this.selected = null;
    return true;
  }

  redo(): boolean {
    const next = this.redoStack.pop();
    if (!next) return false;
    this.undoStack.push(JSON.stringify(this.map));
    this.map = normalizeEditorMap(JSON.parse(next) as MapDef);
    this.selected = null;
    return true;
  }

  inBounds(tx: number, ty: number): boolean {
    return tx >= 0 && ty >= 0 && tx < this.map.width && ty < this.map.height;
  }

  getTerrain(tx: number, ty: number): TerrainType {
    if (!this.inBounds(tx, ty)) return "rock";
    return this.map.terrain[ty * this.map.width + tx]!;
  }

  paintTerrain(tx: number, ty: number): boolean {
    if (!this.inBounds(tx, ty)) return false;

    if (this.brushSize === "fill") {
      const target = this.getTerrain(tx, ty);
      if (target === this.terrainBrush) return false;
      const w = this.map.width;
      const h = this.map.height;
      const visited = new Uint8Array(w * h);
      const queue: Array<[number, number]> = [[tx, ty]];
      visited[ty * w + tx] = 1;
      let changed = false;
      while (queue.length > 0) {
        const [cx, cy] = queue.shift()!;
        const idx = cy * w + cx;
        if (this.map.terrain[idx] !== target) continue;
        this.map.terrain[idx] = this.terrainBrush;
        changed = true;
        const dirs: Array<[number, number]> = [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ];
        for (const [dx, dy] of dirs) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const nIdx = ny * w + nx;
          if (!visited[nIdx] && this.map.terrain[nIdx] === target) {
            visited[nIdx] = 1;
            queue.push([nx, ny]);
          }
        }
      }
      return changed;
    }

    const size = this.brushSize;
    const offset = Math.floor(size / 2);
    let changed = false;
    for (let dy = 0; dy < size; dy++) {
      for (let dx = 0; dx < size; dx++) {
        const cx = tx - offset + dx;
        const cy = ty - offset + dy;
        if (!this.inBounds(cx, cy)) continue;
        const idx = cy * this.map.width + cx;
        if (this.map.terrain[idx] !== this.terrainBrush) {
          this.map.terrain[idx] = this.terrainBrush;
          changed = true;
        }
      }
    }
    return changed;
  }

  placeResource(tx: number, ty: number): boolean {
    if (!this.inBounds(tx, ty)) return false;
    const existing = this.map.resources.findIndex((r) => r.tileX === tx && r.tileY === ty);
    const spawn: MapResourceSpawn = {
      type: this.resourceType,
      tileX: tx,
      tileY: ty,
      amount: Math.max(50, Math.floor(this.resourceAmount)),
    };
    if (existing >= 0) {
      this.map.resources[existing] = spawn;
    } else {
      this.map.resources.push(spawn);
    }
    return true;
  }

  placeUnit(tx: number, ty: number): boolean {
    if (!this.inBounds(tx, ty)) return false;
    const def = findUnitDef(this.unitDefId);
    if (!def) return false;
    const units = this.map.placedUnits!;
    const unit: MapPlacedUnit = {
      id: `u_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
      owner: this.owner,
      defId: this.unitDefId,
      tileX: tx,
      tileY: ty,
      hp: def.maxHp,
    };
    units.push(unit);
    this.selected = { kind: "unit", index: units.length - 1 };
    return true;
  }

  canPlaceBuildingAt(defId: string, tx: number, ty: number): boolean {
    const def = findBuildingDef(defId);
    if (!def) return false;
    if (def.requiresResourceType) {
      if (!this.inBounds(tx, ty)) return false;
      return this.map.resources.some(
        (r) => r.tileX === tx && r.tileY === ty && r.type === def.requiresResourceType,
      );
    }
    for (let dy = 0; dy < def.footprintH; dy++) {
      for (let dx = 0; dx < def.footprintW; dx++) {
        const cx = tx + dx;
        const cy = ty + dy;
        if (!this.inBounds(cx, cy)) return false;
        const t = this.getTerrain(cx, cy);
        if (t !== "grass" && t !== "dirt" && t !== "cleared") return false;
      }
    }
    return true;
  }

  placeBuilding(tx: number, ty: number): boolean {
    const def = findBuildingDef(this.buildingDefId);
    if (!def) return false;
    if (!this.canPlaceBuildingAt(this.buildingDefId, tx, ty)) return false;
    const buildings = this.map.placedBuildings!;
    const b: MapPlacedBuilding = {
      id: `b_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
      owner: this.owner,
      defId: this.buildingDefId,
      tileX: tx,
      tileY: ty,
      complete: true,
      hp: def.maxHp,
    };
    buildings.push(b);
    this.selected = { kind: "building", index: buildings.length - 1 };
    return true;
  }

  placeStartLocation(tx: number, ty: number): boolean {
    if (!this.inBounds(tx, ty)) return false;
    const idx = this.map.starts.findIndex((s) => s.playerId === this.owner);
    if (idx >= 0) {
      this.map.starts[idx] = { playerId: this.owner, tileX: tx, tileY: ty };
      this.selected = { kind: "start", index: idx };
    } else {
      this.map.starts.push({ playerId: this.owner, tileX: tx, tileY: ty });
      this.selected = { kind: "start", index: this.map.starts.length - 1 };
    }
    return true;
  }

  addLocation(x1: number, y1: number, x2: number, y2: number, name?: string): MapLocation {
    const locs = this.map.locations!;
    const minX = Math.max(0, Math.min(this.map.width - 1, Math.min(x1, x2)));
    const maxX = Math.max(0, Math.min(this.map.width - 1, Math.max(x1, x2)));
    const minY = Math.max(0, Math.min(this.map.height - 1, Math.min(y1, y2)));
    const maxY = Math.max(0, Math.min(this.map.height - 1, Math.max(y1, y2)));
    const num = locs.length + 1;
    const loc: MapLocation = {
      id: `loc_${Date.now()}_${num}`,
      name: name ?? `Location ${num}`,
      x1: minX,
      y1: minY,
      x2: maxX,
      y2: maxY,
    };
    locs.push(loc);
    this.selected = { kind: "location", index: locs.length - 1 };
    return loc;
  }

  selectAt(tx: number, ty: number): SelectedEditorObject | null {
    // 1. Units (topmost)
    const units = this.map.placedUnits!;
    for (let i = units.length - 1; i >= 0; i--) {
      if (units[i]!.tileX === tx && units[i]!.tileY === ty) {
        this.selected = { kind: "unit", index: i };
        return this.selected;
      }
    }
    // 2. Buildings
    const buildings = this.map.placedBuildings!;
    for (let i = buildings.length - 1; i >= 0; i--) {
      const b = buildings[i]!;
      const def = findBuildingDef(b.defId);
      const w = def?.footprintW ?? 2;
      const h = def?.footprintH ?? 2;
      if (tx >= b.tileX && tx < b.tileX + w && ty >= b.tileY && ty < b.tileY + h) {
        this.selected = { kind: "building", index: i };
        return this.selected;
      }
    }
    // 3. Resources
    for (let i = this.map.resources.length - 1; i >= 0; i--) {
      const r = this.map.resources[i]!;
      if (r.tileX === tx && r.tileY === ty) {
        this.selected = { kind: "resource", index: i };
        return this.selected;
      }
    }
    // 4. Start locations
    for (let i = this.map.starts.length - 1; i >= 0; i--) {
      const s = this.map.starts[i]!;
      if (tx >= s.tileX && tx < s.tileX + 3 && ty >= s.tileY && ty < s.tileY + 3) {
        this.selected = { kind: "start", index: i };
        return this.selected;
      }
    }
    // 5. Locations
    if (this.showLocations) {
      const locs = this.map.locations!;
      for (let i = locs.length - 1; i >= 0; i--) {
        const l = locs[i]!;
        if (tx >= l.x1 && tx <= l.x2 && ty >= l.y1 && ty <= l.y2) {
          this.selected = { kind: "location", index: i };
          return this.selected;
        }
      }
    }

    this.selected = null;
    return null;
  }

  deleteSelected(): boolean {
    if (!this.selected) return false;
    this.pushUndo();
    const sel = this.selected;
    if (sel.kind === "unit") {
      this.map.placedUnits!.splice(sel.index, 1);
    } else if (sel.kind === "building") {
      this.map.placedBuildings!.splice(sel.index, 1);
    } else if (sel.kind === "resource") {
      this.map.resources.splice(sel.index, 1);
    } else if (sel.kind === "location") {
      this.map.locations!.splice(sel.index, 1);
    } else if (sel.kind === "start") {
      this.map.starts.splice(sel.index, 1);
    }
    this.selected = null;
    return true;
  }

  eraseAt(tx: number, ty: number): boolean {
    const hit = this.selectAt(tx, ty);
    if (!hit) return false;
    return this.deleteSelected();
  }

  exportJson(): string {
    return JSON.stringify(this.map, null, 2);
  }

  importJson(rawText: string): boolean {
    try {
      const parsed = validateCustomMapDef(JSON.parse(rawText));
      if (!parsed) return false;
      this.pushUndo();
      this.map = normalizeEditorMap(parsed);
      this.selected = null;
      return true;
    } catch {
      return false;
    }
  }

  addTrigger(trigger: MapTrigger): void {
    this.pushUndo();
    this.map.triggers!.push(trigger);
  }
}
