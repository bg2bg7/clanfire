import type { TerrainType } from "../../data/schema.ts";
import type { SpriteAtlas } from "../../render/atlas.ts";
import { TILE_PX } from "../../render/camera.ts";
import {
  findBuildingDef,
  findUnitDef,
  type EditorState,
} from "./editorState.ts";

export interface EditorViewport {
  camX: number; // world px (at 1x scale)
  camY: number; // world px (at 1x scale)
  hoverTx: number;
  hoverTy: number;
  hoverInside: boolean;
  locDragStart: { tx: number; ty: number } | null;
}

const TERRAIN_MINIMAP_COLORS: Record<TerrainType, string> = {
  grass: "#4c723a",
  dirt: "#846644",
  cleared: "#706c42",
  water: "#2a568a",
  shallow: "#4a809a",
  forest: "#1e4a22",
  brush: "#4b7f3c",
  rock: "#62605e",
};

const PLAYER_COLORS = ["#d77634", "#5c8ab2", "#54d070", "#d4588c"];

export function getPlayerColor(playerId: number): string {
  return PLAYER_COLORS[playerId] ?? "#f0c850";
}

export class EditorCanvasRenderer {
  private readonly atlas: SpriteAtlas;

  constructor(atlas: SpriteAtlas) {
    this.atlas = atlas;
  }

  renderMain(
    ctx: CanvasRenderingContext2D,
    canvasW: number,
    canvasH: number,
    state: EditorState,
    vp: EditorViewport,
  ): void {
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = "#0f1012";
    ctx.fillRect(0, 0, canvasW, canvasH);

    const tilePx = TILE_PX * state.zoom;
    const map = state.map;

    const minTx = Math.max(0, Math.floor((vp.camX * state.zoom) / tilePx));
    const maxTx = Math.min(map.width - 1, Math.ceil((vp.camX * state.zoom + canvasW) / tilePx));
    const minTy = Math.max(0, Math.floor((vp.camY * state.zoom) / tilePx));
    const maxTy = Math.min(map.height - 1, Math.ceil((vp.camY * state.zoom + canvasH) / tilePx));

    const toScreenX = (tx: number) => Math.floor((tx * TILE_PX - vp.camX) * state.zoom);
    const toScreenY = (ty: number) => Math.floor((ty * TILE_PX - vp.camY) * state.zoom);
    const step = Math.ceil(tilePx);

    // 1. Terrain tiles
    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        const terrain = state.getTerrain(tx, ty);
        const region = this.atlas.getRegion(`tile_${terrain}`);
        const sx = toScreenX(tx);
        const sy = toScreenY(ty);
        if (region) {
          ctx.drawImage(
            this.atlas.canvas,
            region.x,
            region.y,
            region.w,
            region.h,
            sx,
            sy,
            step,
            step,
          );
        }
      }
    }

    // 2. Optional tile grid
    if (state.showGrid && tilePx >= 12) {
      ctx.strokeStyle = "rgba(0, 0, 0, 0.22)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      const leftPx = toScreenX(minTx);
      const rightPx = toScreenX(maxTx + 1);
      const topPx = toScreenY(minTy);
      const botPx = toScreenY(maxTy + 1);
      for (let tx = minTx; tx <= maxTx + 1; tx++) {
        const x = toScreenX(tx) + 0.5;
        ctx.moveTo(x, topPx);
        ctx.lineTo(x, botPx);
      }
      for (let ty = minTy; ty <= maxTy + 1; ty++) {
        const y = toScreenY(ty) + 0.5;
        ctx.moveTo(leftPx, y);
        ctx.lineTo(rightPx, y);
      }
      ctx.stroke();
    }

    // Map border
    ctx.strokeStyle = "#9b825d";
    ctx.lineWidth = 2;
    ctx.strokeRect(
      toScreenX(0),
      toScreenY(0),
      Math.ceil(map.width * tilePx),
      Math.ceil(map.height * tilePx),
    );

    // 3. Resources
    for (let i = 0; i < map.resources.length; i++) {
      const r = map.resources[i]!;
      if (r.tileX < minTx || r.tileX > maxTx || r.tileY < minTy || r.tileY > maxTy) continue;
      const key = r.type === "flint" ? "res_flint" : "res_food";
      const region = this.atlas.getRegion(key);
      const sx = toScreenX(r.tileX);
      const sy = toScreenY(r.tileY);
      if (region) {
        ctx.drawImage(
          this.atlas.canvas,
          region.x,
          region.y,
          region.w,
          region.h,
          sx,
          sy,
          step,
          step,
        );
      }
      if (state.selected?.kind === "resource" && state.selected.index === i) {
        ctx.strokeStyle = "#f0c850";
        ctx.lineWidth = 2;
        ctx.strokeRect(sx + 1, sy + 1, step - 2, step - 2);
      }
    }

    // 4. Start Locations (3x3 footprint marker)
    for (let i = 0; i < map.starts.length; i++) {
      const s = map.starts[i]!;
      const sx = toScreenX(s.tileX);
      const sy = toScreenY(s.tileY);
      const wPx = Math.ceil(3 * tilePx);
      const hPx = Math.ceil(3 * tilePx);
      const color = getPlayerColor(s.playerId);

      ctx.fillStyle = s.playerId === 0 ? "rgba(215, 118, 52, 0.24)" : "rgba(92, 138, 178, 0.24)";
      ctx.fillRect(sx, sy, wPx, hPx);
      ctx.strokeStyle =
        state.selected?.kind === "start" && state.selected.index === i ? "#f0c850" : color;
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 3]);
      ctx.strokeRect(sx + 1, sy + 1, wPx - 2, hPx - 2);
      ctx.setLineDash([]);

      ctx.fillStyle = "rgba(18, 16, 14, 0.85)";
      ctx.fillRect(sx + 4, sy + 4, Math.min(wPx - 8, 66), 16);
      ctx.fillStyle = color;
      ctx.font = "bold 11px ui-monospace, monospace";
      ctx.fillText(`P${s.playerId + 1} START`, sx + 8, sy + 15);
    }

    // 5. Placed Buildings
    const buildings = map.placedBuildings ?? [];
    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i]!;
      const def = findBuildingDef(b.defId);
      if (!def) continue;
      const sx = toScreenX(b.tileX);
      const sy = toScreenY(b.tileY);
      const wPx = Math.ceil(def.footprintW * tilePx);
      const hPx = Math.ceil(def.footprintH * tilePx);
      const region = this.atlas.getRegion(def.spriteKey);
      if (region) {
        ctx.drawImage(
          this.atlas.canvas,
          region.x,
          region.y,
          region.w,
          region.h,
          sx,
          sy,
          wPx,
          hPx,
        );
      }
      const color = getPlayerColor(b.owner);
      ctx.strokeStyle =
        state.selected?.kind === "building" && state.selected.index === i ? "#54f070" : color;
      ctx.lineWidth = state.selected?.kind === "building" && state.selected.index === i ? 2.5 : 1.5;
      ctx.strokeRect(sx + 1, sy + 1, wPx - 2, hPx - 2);

      // Small owner tag
      ctx.fillStyle = color;
      ctx.fillRect(sx + 2, sy + 2, 16, 12);
      ctx.fillStyle = "#12100e";
      ctx.font = "bold 9px ui-monospace, monospace";
      ctx.fillText(`P${b.owner + 1}`, sx + 4, sy + 11);
    }

    // 6. Placed Units
    const units = map.placedUnits ?? [];
    for (let i = 0; i < units.length; i++) {
      const u = units[i]!;
      if (u.tileX < minTx - 1 || u.tileX > maxTx + 1 || u.tileY < minTy - 1 || u.tileY > maxTy + 1) {
        continue;
      }
      const def = findUnitDef(u.defId);
      if (!def) continue;
      const sx = toScreenX(u.tileX);
      const sy = toScreenY(u.tileY);
      const color = getPlayerColor(u.owner);

      // Owner foot ring
      ctx.strokeStyle =
        state.selected?.kind === "unit" && state.selected.index === i ? "#54f070" : color;
      ctx.lineWidth = state.selected?.kind === "unit" && state.selected.index === i ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.ellipse(
        sx + step / 2,
        sy + step * 0.72,
        step * 0.36,
        step * 0.2,
        0,
        0,
        Math.PI * 2,
      );
      ctx.stroke();

      const region = this.atlas.getRegion(def.spriteKey);
      if (region) {
        ctx.drawImage(
          this.atlas.canvas,
          region.x,
          region.y,
          region.w,
          region.h,
          sx,
          sy,
          step,
          step,
        );
      }
    }

    // 7. Locations (Brood War-style translucent named regions)
    if (state.showLocations) {
      const locs = map.locations ?? [];
      for (let i = 0; i < locs.length; i++) {
        const l = locs[i]!;
        const x1 = Math.min(l.x1, l.x2);
        const y1 = Math.min(l.y1, l.y2);
        const x2 = Math.max(l.x1, l.x2);
        const y2 = Math.max(l.y1, l.y2);
        const sx = toScreenX(x1);
        const sy = toScreenY(y1);
        const wPx = Math.ceil((x2 - x1 + 1) * tilePx);
        const hPx = Math.ceil((y2 - y1 + 1) * tilePx);
        const isSel = state.selected?.kind === "location" && state.selected.index === i;

        ctx.fillStyle = isSel ? "rgba(108, 196, 240, 0.28)" : "rgba(108, 196, 240, 0.14)";
        ctx.fillRect(sx, sy, wPx, hPx);
        ctx.strokeStyle = isSel ? "#f0c850" : "#6cc4f0";
        ctx.lineWidth = isSel ? 2.5 : 1.5;
        ctx.strokeRect(sx + 0.5, sy + 0.5, wPx - 1, hPx - 1);

        // Label bar
        ctx.font = "bold 11px system-ui, sans-serif";
        const label = l.name;
        const tw = ctx.measureText(label).width;
        ctx.fillStyle = "rgba(14, 24, 32, 0.88)";
        ctx.fillRect(sx + 2, sy + 2, tw + 10, 16);
        ctx.fillStyle = isSel ? "#f0c850" : "#a8e0ff";
        ctx.fillText(label, sx + 7, sy + 14);
      }
    }

    // 8. Active location drag preview
    if (state.layer === "locations" && vp.locDragStart && vp.hoverInside) {
      const x1 = Math.min(vp.locDragStart.tx, vp.hoverTx);
      const y1 = Math.min(vp.locDragStart.ty, vp.hoverTy);
      const x2 = Math.max(vp.locDragStart.tx, vp.hoverTx);
      const y2 = Math.max(vp.locDragStart.ty, vp.hoverTy);
      const sx = toScreenX(x1);
      const sy = toScreenY(y1);
      const wPx = Math.ceil((x2 - x1 + 1) * tilePx);
      const hPx = Math.ceil((y2 - y1 + 1) * tilePx);
      ctx.fillStyle = "rgba(240, 200, 80, 0.2)";
      ctx.fillRect(sx, sy, wPx, hPx);
      ctx.strokeStyle = "#f0c850";
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.strokeRect(sx, sy, wPx, hPx);
      ctx.setLineDash([]);
    }

    // 9. Hover ghost preview
    if (vp.hoverInside && state.inBounds(vp.hoverTx, vp.hoverTy)) {
      if (state.layer === "terrain") {
        const size = state.brushSize === "fill" ? 1 : state.brushSize;
        const off = Math.floor(size / 2);
        const sx = toScreenX(vp.hoverTx - off);
        const sy = toScreenY(vp.hoverTy - off);
        ctx.strokeStyle = "#f0c850";
        ctx.lineWidth = 2;
        ctx.strokeRect(sx, sy, Math.ceil(size * tilePx), Math.ceil(size * tilePx));
      } else if (state.layer === "buildings") {
        const def = findBuildingDef(state.buildingDefId);
        if (def) {
          const valid = state.canPlaceBuildingAt(def.id, vp.hoverTx, vp.hoverTy);
          const sx = toScreenX(vp.hoverTx);
          const sy = toScreenY(vp.hoverTy);
          const wPx = Math.ceil(def.footprintW * tilePx);
          const hPx = Math.ceil(def.footprintH * tilePx);
          const region = this.atlas.getRegion(def.spriteKey);
          if (region) {
            ctx.globalAlpha = 0.65;
            ctx.drawImage(
              this.atlas.canvas,
              region.x,
              region.y,
              region.w,
              region.h,
              sx,
              sy,
              wPx,
              hPx,
            );
            ctx.globalAlpha = 1;
          }
          ctx.fillStyle = valid ? "rgba(84, 240, 112, 0.22)" : "rgba(226, 84, 84, 0.35)";
          ctx.fillRect(sx, sy, wPx, hPx);
          ctx.strokeStyle = valid ? "#54f070" : "#e25454";
          ctx.lineWidth = 2;
          ctx.strokeRect(sx, sy, wPx, hPx);
        }
      } else if (state.layer === "units") {
        const def = findUnitDef(state.unitDefId);
        const sx = toScreenX(vp.hoverTx);
        const sy = toScreenY(vp.hoverTy);
        if (def) {
          const region = this.atlas.getRegion(def.spriteKey);
          if (region) {
            ctx.globalAlpha = 0.7;
            ctx.drawImage(
              this.atlas.canvas,
              region.x,
              region.y,
              region.w,
              region.h,
              sx,
              sy,
              step,
              step,
            );
            ctx.globalAlpha = 1;
          }
        }
        ctx.strokeStyle = getPlayerColor(state.owner);
        ctx.lineWidth = 1.5;
        ctx.strokeRect(sx, sy, step, step);
      } else if (state.layer === "resources") {
        const key = state.resourceType === "flint" ? "res_flint" : "res_food";
        const region = this.atlas.getRegion(key);
        const sx = toScreenX(vp.hoverTx);
        const sy = toScreenY(vp.hoverTy);
        if (region) {
          ctx.globalAlpha = 0.7;
          ctx.drawImage(
            this.atlas.canvas,
            region.x,
            region.y,
            region.w,
            region.h,
            sx,
            sy,
            step,
            step,
          );
          ctx.globalAlpha = 1;
        }
        ctx.strokeStyle = "#f0c850";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(sx, sy, step, step);
      } else if (state.layer === "starts") {
        const sx = toScreenX(vp.hoverTx);
        const sy = toScreenY(vp.hoverTy);
        ctx.strokeStyle = getPlayerColor(state.owner);
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 3]);
        ctx.strokeRect(sx, sy, Math.ceil(3 * tilePx), Math.ceil(3 * tilePx));
        ctx.setLineDash([]);
      } else if (state.layer === "select") {
        const sx = toScreenX(vp.hoverTx);
        const sy = toScreenY(vp.hoverTy);
        ctx.strokeStyle = "rgba(243, 228, 195, 0.75)";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(sx, sy, step, step);
      }
    }
  }

  renderMinimap(
    ctx: CanvasRenderingContext2D,
    miniW: number,
    miniH: number,
    canvasW: number,
    canvasH: number,
    state: EditorState,
    vp: EditorViewport,
  ): void {
    const map = state.map;
    const sx = miniW / map.width;
    const sy = miniH / map.height;

    ctx.fillStyle = "#0c0b0a";
    ctx.fillRect(0, 0, miniW, miniH);

    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        ctx.fillStyle = TERRAIN_MINIMAP_COLORS[state.getTerrain(x, y)];
        ctx.fillRect(
          Math.floor(x * sx),
          Math.floor(y * sy),
          Math.ceil(sx),
          Math.ceil(sy),
        );
      }
    }

    // Resources
    for (const r of map.resources) {
      ctx.fillStyle = r.type === "flint" ? "#b4d0ee" : "#e85460";
      ctx.fillRect(Math.floor(r.tileX * sx), Math.floor(r.tileY * sy), Math.max(2, Math.ceil(sx)), Math.max(2, Math.ceil(sy)));
    }

    // Buildings
    for (const b of map.placedBuildings ?? []) {
      const def = findBuildingDef(b.defId);
      ctx.fillStyle = getPlayerColor(b.owner);
      ctx.fillRect(
        Math.floor(b.tileX * sx),
        Math.floor(b.tileY * sy),
        Math.max(3, Math.ceil((def?.footprintW ?? 2) * sx)),
        Math.max(3, Math.ceil((def?.footprintH ?? 2) * sy)),
      );
    }

    // Units
    for (const u of map.placedUnits ?? []) {
      ctx.fillStyle = getPlayerColor(u.owner);
      ctx.fillRect(Math.floor(u.tileX * sx), Math.floor(u.tileY * sy), 3, 3);
    }

    // Starts
    for (const s of map.starts) {
      ctx.strokeStyle = "#f0c850";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(Math.floor(s.tileX * sx), Math.floor(s.tileY * sy), Math.max(5, Math.ceil(3 * sx)), Math.max(5, Math.ceil(3 * sy)));
    }

    // Locations
    if (state.showLocations) {
      ctx.strokeStyle = "rgba(108, 196, 240, 0.85)";
      ctx.lineWidth = 1;
      for (const l of map.locations ?? []) {
        const x1 = Math.min(l.x1, l.x2);
        const y1 = Math.min(l.y1, l.y2);
        const w = Math.abs(l.x2 - l.x1) + 1;
        const h = Math.abs(l.y2 - l.y1) + 1;
        ctx.strokeRect(x1 * sx, y1 * sy, w * sx, h * sy);
      }
    }

    // Camera viewport rect
    const viewTilesW = canvasW / (TILE_PX * state.zoom);
    const viewTilesH = canvasH / (TILE_PX * state.zoom);
    const vx = (vp.camX / TILE_PX) * sx;
    const vy = (vp.camY / TILE_PX) * sy;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(vx, vy, viewTilesW * sx, viewTilesH * sy);
  }
}
