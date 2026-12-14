export const FOG_UNEXPLORED = 0;
export const FOG_EXPLORED = 1;
export const FOG_VISIBLE = 2;

export type FogState = 0 | 1 | 2;

/**
 * Per-player 3-state Fog of War grid.
 * 0 = Unexplored, 1 = Explored (shroud), 2 = Currently Visible.
 */
export class FogOfWar {
  readonly width: number;
  readonly height: number;
  private readonly grids: Map<number, Uint8Array> = new Map();

  constructor(width: number, height: number, playerIds: number[]) {
    this.width = width;
    this.height = height;
    for (const pid of playerIds) {
      this.grids.set(pid, new Uint8Array(width * height));
    }
  }

  /** Demotes all VISIBLE tiles to EXPLORED before recomputing current vision. */
  beginTick(): void {
    for (const grid of this.grids.values()) {
      for (let i = 0; i < grid.length; i++) {
        if (grid[i] === FOG_VISIBLE) {
          grid[i] = FOG_EXPLORED;
        }
      }
    }
  }

  /** Reveals a circular area of radius tiles around (cx, cy) for a player. */
  revealCircle(playerId: number, cx: number, cy: number, radiusTiles: number): void {
    const grid = this.grids.get(playerId);
    if (!grid) return;
    const r2 = radiusTiles * radiusTiles;
    const minX = Math.max(0, cx - radiusTiles);
    const maxX = Math.min(this.width - 1, cx + radiusTiles);
    const minY = Math.max(0, cy - radiusTiles);
    const maxY = Math.min(this.height - 1, cy + radiusTiles);

    for (let y = minY; y <= maxY; y++) {
      const dy = y - cy;
      const rowOffset = y * this.width;
      for (let x = minX; x <= maxX; x++) {
        const dx = x - cx;
        if (dx * dx + dy * dy <= r2) {
          grid[rowOffset + x] = FOG_VISIBLE;
        }
      }
    }
  }

  getState(playerId: number, tx: number, ty: number): FogState {
    const grid = this.grids.get(playerId);
    if (!grid || tx < 0 || ty < 0 || tx >= this.width || ty >= this.height) {
      return FOG_UNEXPLORED;
    }
    return grid[ty * this.width + tx] as FogState;
  }

  isVisible(playerId: number, tx: number, ty: number): boolean {
    return this.getState(playerId, tx, ty) === FOG_VISIBLE;
  }

  getGrid(playerId: number): Uint8Array | undefined {
    return this.grids.get(playerId);
  }
}
