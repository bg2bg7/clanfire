import type { MapDef, TerrainType } from "../data/schema.ts";
import {
  FULL_EFFICIENCY_PERMILLE,
  MIN_EFFICIENCY_PERMILLE,
  type EntityId,
} from "./types.ts";

export class GameMap {
  readonly id: string;
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly terrain: TerrainType[];
  readonly forestMaxTimber: number;
  readonly brushMaxTimber: number;
  readonly forestTimber: Int32Array;
  /** EntityId of occupying building on this tile, or 0 if unoccupied. */
  readonly buildingGrid: Int32Array;
  /** EntityId of occupying resource node on this tile, or 0 if none. */
  readonly resourceGrid: Int32Array;

  constructor(def: MapDef) {
    this.id = def.id;
    this.name = def.name;
    this.width = def.width;
    this.height = def.height;
    this.terrain = def.terrain.slice();
    this.forestMaxTimber = Math.max(1, def.forestTimberPerTile);
    this.brushMaxTimber = Math.max(1, def.brushTimberPerTile ?? 80);
    const size = def.width * def.height;
    this.forestTimber = new Int32Array(size);
    this.buildingGrid = new Int32Array(size);
    this.resourceGrid = new Int32Array(size);

    for (let i = 0; i < size; i++) {
      if (this.terrain[i] === "forest") {
        this.forestTimber[i] = this.forestMaxTimber;
      } else if (this.terrain[i] === "brush") {
        this.forestTimber[i] = this.brushMaxTimber;
      }
    }
  }

  inBounds(tx: number, ty: number): boolean {
    return tx >= 0 && ty >= 0 && tx < this.width && ty < this.height;
  }

  idx(tx: number, ty: number): number {
    return ty * this.width + tx;
  }

  getTerrain(tx: number, ty: number): TerrainType {
    if (!this.inBounds(tx, ty)) return "rock";
    return this.terrain[this.idx(tx, ty)]!;
  }

  isDeepForest(tx: number, ty: number): boolean {
    return this.inBounds(tx, ty) && this.terrain[this.idx(tx, ty)] === "forest";
  }

  isBrush(tx: number, ty: number): boolean {
    return this.inBounds(tx, ty) && this.terrain[this.idx(tx, ty)] === "brush";
  }

  /** True for both permanent deep forest and clearable thin brush tiles. */
  isForest(tx: number, ty: number): boolean {
    if (!this.inBounds(tx, ty)) return false;
    const t = this.terrain[this.idx(tx, ty)];
    return t === "forest" || t === "brush";
  }

  /**
   * Returns harvesting efficiency in permille (1000 = 100%, floor 250 = 25%).
   * Thin brush stays at 100% until cleared; deep forest decays smoothly to 25%.
   */
  getForestEfficiencyPermille(tx: number, ty: number): number {
    if (!this.inBounds(tx, ty)) return MIN_EFFICIENCY_PERMILLE;
    const i = this.idx(tx, ty);
    const t = this.terrain[i];
    if (t === "brush") return FULL_EFFICIENCY_PERMILLE;
    if (t !== "forest") return 0;
    const rem = Math.max(0, this.forestTimber[i]!);
    return (
      MIN_EFFICIENCY_PERMILLE +
      Math.floor(
        ((FULL_EFFICIENCY_PERMILLE - MIN_EFFICIENCY_PERMILLE) * rem) / this.forestMaxTimber,
      )
    );
  }

  /**
   * Harvests timber from a forest or brush tile.
   * - Deep "forest": permanent barrier; decays efficiency toward 25% floor and never disappears.
   * - Thin "brush": once depleted, converts to passable, buildable "cleared" ground.
   */
  harvestForest(tx: number, ty: number, amount: number): number {
    if (!this.isForest(tx, ty)) return 0;
    const i = this.idx(tx, ty);
    const t = this.terrain[i];

    if (t === "brush") {
      const available = this.forestTimber[i]!;
      const taken = Math.min(available, amount);
      this.forestTimber[i] = available - taken;
      if (this.forestTimber[i]! <= 0) {
        this.forestTimber[i] = 0;
        this.terrain[i] = "cleared";
      }
      return taken;
    }

    // Permanent deep forest: decay richness pool down to 0 (25% efficiency floor) without clearing
    const rem = this.forestTimber[i]!;
    if (rem > 0) {
      this.forestTimber[i] = Math.max(0, rem - amount);
    }
    return amount;
  }

  isWalkable(tx: number, ty: number, ignoreBuildingId = 0): boolean {
    if (!this.inBounds(tx, ty)) return false;
    const i = this.idx(tx, ty);
    const t = this.terrain[i]!;
    if (t === "water" || t === "rock" || t === "forest" || t === "brush") return false;
    const bId = this.buildingGrid[i]!;
    if (bId !== 0 && bId !== ignoreBuildingId) return false;
    if (this.resourceGrid[i]! !== 0) return false;
    return true;
  }

  canPlaceBuilding(tx: number, ty: number, w: number, h: number): boolean {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        const cx = tx + dx;
        const cy = ty + dy;
        if (!this.inBounds(cx, cy)) return false;
        const i = this.idx(cx, cy);
        const t = this.terrain[i]!;
        if (t !== "grass" && t !== "dirt" && t !== "cleared") return false;
        if (this.buildingGrid[i]! !== 0) return false;
        if (this.resourceGrid[i]! !== 0) return false;
      }
    }
    return true;
  }

  stampBuilding(id: EntityId, tx: number, ty: number, w: number, h: number): void {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        if (this.inBounds(tx + dx, ty + dy)) {
          this.buildingGrid[this.idx(tx + dx, ty + dy)] = id;
        }
      }
    }
  }

  clearBuilding(id: EntityId, tx: number, ty: number, w: number, h: number): void {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        if (this.inBounds(tx + dx, ty + dy)) {
          const i = this.idx(tx + dx, ty + dy);
          if (this.buildingGrid[i] === id) {
            this.buildingGrid[i] = 0;
          }
        }
      }
    }
  }

  stampResource(id: EntityId, tx: number, ty: number): void {
    if (this.inBounds(tx, ty)) {
      this.resourceGrid[this.idx(tx, ty)] = id;
    }
  }

  clearResource(id: EntityId, tx: number, ty: number): void {
    if (this.inBounds(tx, ty)) {
      const i = this.idx(tx, ty);
      if (this.resourceGrid[i] === id) {
        this.resourceGrid[i] = 0;
      }
    }
  }

  /** Finds nearest walkable tile around a target tile (spiral search). */
  findNearestWalkable(tx: number, ty: number, maxRadius = 6): { tx: number; ty: number } | null {
    if (this.isWalkable(tx, ty)) return { tx, ty };
    for (let r = 1; r <= maxRadius; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const cx = tx + dx;
          const cy = ty + dy;
          if (this.isWalkable(cx, cy)) return { tx: cx, ty: cy };
        }
      }
    }
    return null;
  }

  /** Finds nearest forest or brush tile to (tx, ty) within maxRadius. */
  findNearestForest(tx: number, ty: number, maxRadius = 12): { tx: number; ty: number } | null {
    let best: { tx: number; ty: number } | null = null;
    let bestDistSq = Infinity;
    for (let dy = -maxRadius; dy <= maxRadius; dy++) {
      for (let dx = -maxRadius; dx <= maxRadius; dx++) {
        const cx = tx + dx;
        const cy = ty + dy;
        if (!this.isForest(cx, cy)) continue;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestDistSq) {
          bestDistSq = d2;
          best = { tx: cx, ty: cy };
        }
      }
    }
    return best;
  }
}
