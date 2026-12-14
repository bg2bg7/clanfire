import { SUBTILES_PER_TILE } from "../sim/types.ts";

export const TILE_PX = 32;
export const TOP_BAR_H = 34;
export const BOTTOM_HUD_H = 164;
export const MINIMAP_SIZE = 148;
export const MINIMAP_PAD = 8;

export class Camera {
  /** Camera top-left in world pixels. */
  x = 0;
  y = 0;
  viewportW: number;
  viewportH: number;
  readonly mapW: number;
  readonly mapH: number;

  constructor(viewportW: number, viewportH: number, mapW: number, mapH: number) {
    this.viewportW = viewportW;
    this.viewportH = viewportH;
    this.mapW = mapW;
    this.mapH = mapH;
  }

  get playAreaTop(): number {
    return TOP_BAR_H;
  }

  get playAreaHeight(): number {
    return Math.max(100, this.viewportH - TOP_BAR_H - BOTTOM_HUD_H);
  }

  get minimapRect() {
    return {
      x: MINIMAP_PAD,
      y: this.viewportH - BOTTOM_HUD_H + MINIMAP_PAD,
      w: MINIMAP_SIZE,
      h: MINIMAP_SIZE,
    };
  }

  resize(w: number, h: number): void {
    this.viewportW = w;
    this.viewportH = h;
    this.clamp();
  }

  pan(dx: number, dy: number): void {
    this.x += dx;
    this.y += dy;
    this.clamp();
  }

  centerOnWorldSub(worldX: number, worldY: number): void {
    const px = (worldX / SUBTILES_PER_TILE) * TILE_PX;
    const py = (worldY / SUBTILES_PER_TILE) * TILE_PX;
    this.x = px - this.viewportW / 2;
    this.y = py - this.playAreaHeight / 2;
    this.clamp();
  }

  clamp(): void {
    const maxW = Math.max(0, this.mapW * TILE_PX - this.viewportW);
    const maxH = Math.max(0, this.mapH * TILE_PX - this.playAreaHeight);
    this.x = Math.max(0, Math.min(maxW, this.x));
    this.y = Math.max(0, Math.min(maxH, this.y));
  }

  worldSubToScreen(worldX: number, worldY: number): { x: number; y: number } {
    return {
      x: (worldX / SUBTILES_PER_TILE) * TILE_PX - this.x,
      y: (worldY / SUBTILES_PER_TILE) * TILE_PX - this.y + TOP_BAR_H,
    };
  }

  screenToWorldSub(screenX: number, screenY: number): {
    worldX: number;
    worldY: number;
    overMinimap: boolean;
  } {
    const mm = this.minimapRect;
    if (
      screenX >= mm.x &&
      screenX <= mm.x + mm.w &&
      screenY >= mm.y &&
      screenY <= mm.y + mm.h
    ) {
      const u = (screenX - mm.x) / mm.w;
      const v = (screenY - mm.y) / mm.h;
      return {
        worldX: Math.trunc(u * this.mapW * SUBTILES_PER_TILE),
        worldY: Math.trunc(v * this.mapH * SUBTILES_PER_TILE),
        overMinimap: true,
      };
    }

    const wxPx = screenX + this.x;
    const wyPx = screenY - TOP_BAR_H + this.y;
    const worldX = Math.max(
      0,
      Math.min(
        this.mapW * SUBTILES_PER_TILE - 1,
        Math.trunc((wxPx / TILE_PX) * SUBTILES_PER_TILE),
      ),
    );
    const worldY = Math.max(
      0,
      Math.min(
        this.mapH * SUBTILES_PER_TILE - 1,
        Math.trunc((wyPx / TILE_PX) * SUBTILES_PER_TILE),
      ),
    );
    return { worldX, worldY, overMinimap: false };
  }
}
