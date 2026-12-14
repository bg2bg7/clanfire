import type { MapDef, TerrainType } from "../data/schema.ts";
import type { EntityId } from "./types.ts";

export class GameMap {
  readonly id: string;
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly terrain: TerrainType[];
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
    const size = def.width * def.height;
    this.forestTimber = new Int32Array(size);
    this.buildingGrid = new Int32Array(size);
    this.resourceGrid = new Int32Array(size);

    for (let i = 0; i < size; i++) {
      if (this.terrain[i] === "forest") {
        this.forestTimber[i] = def.forestTimberPerTile;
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

  isForest(tx: number, ty: number): boolean {
    return this.inBounds(tx, ty) && this.terrain[this.idx(tx, ty)] === "forest";
  }

  /**
   * Harvests timber from a forest tile.
   * When depleted, the tile becomes passable "cleared" ground (classic WC2 mechanic).
   */
  harvestForest(tx: number, ty: number, amount: number): number {
    if (!this.isForest(tx, ty)) return 0;
    const i = this.idx(tx, ty);
    const available = this.forestTimber[i]!;
    const taken = Math.min(available, amount);
    this.forestTimber[i] = available - taken;
    if (this.forestTimber[i]! <= 0) {
      this.forestTimber[i] = 0;
      this.terrain[i] = "cleared";
    }
    return taken;
  }

  isWalkable(tx: number, ty: number, ignoreBuildingId = 0): boolean {
    if (!this.inBounds(tx, ty)) return false;
    const i = this.idx(tx, ty);
    const t = this.terrain[i]!;
    if (t === "water" || t === "rock" || t === "forest") return false;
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

  /** Finds nearest forest tile to (tx, ty) within maxRadius. */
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
