import type { World } from "../sim/world.ts";
import { FOG_EXPLORED, FOG_UNEXPLORED, FOG_VISIBLE } from "../sim/fog.ts";
import { SUBTILES_PER_TILE, subToTile, type PlayerId } from "../sim/types.ts";
import { Camera, TILE_PX } from "../render/camera.ts";

export class MinimapRenderer {
  render(
    ctx: CanvasRenderingContext2D,
    canvasW: number,
    canvasH: number,
    world: World,
    camera: Camera,
    viewerId: PlayerId,
    revealAllFog: boolean,
  ): void {
    ctx.fillStyle = "#0b0d10";
    ctx.fillRect(0, 0, canvasW, canvasH);

    const scaleX = canvasW / world.map.width;
    const scaleY = canvasH / world.map.height;

    // Terrain + Fog
    for (let ty = 0; ty < world.map.height; ty++) {
      for (let tx = 0; tx < world.map.width; tx++) {
        const fog = revealAllFog ? FOG_VISIBLE : world.fog.getState(viewerId, tx, ty);
        if (fog === FOG_UNEXPLORED) continue;

        const t = world.map.getTerrain(tx, ty);
        let r = 68;
        let g = 104;
        let b = 52;
        if (t === "forest") {
          r = 26;
          g = 62;
          b = 28;
        } else if (t === "brush") {
          r = 62;
          g = 114;
          b = 52;
        } else if (t === "water") {
          r = 38;
          g = 80;
          b = 132;
        } else if (t === "shallow") {
          r = 68;
          g = 118;
          b = 144;
        } else if (t === "dirt" || t === "cleared") {
          r = 122;
          g = 96;
          b = 64;
        } else if (t === "rock") {
          r = 88;
          g = 86;
          b = 84;
        }

        if (fog === FOG_EXPLORED) {
          r = Math.floor(r * 0.52);
          g = Math.floor(g * 0.52);
          b = Math.floor(b * 0.52);
        }

        ctx.fillStyle = `rgb(${r},${g},${b})`;
        ctx.fillRect(
          Math.floor(tx * scaleX),
          Math.floor(ty * scaleY),
          Math.ceil(scaleX),
          Math.ceil(scaleY),
        );
      }
    }

    // Resource nodes
    for (const res of world.resources.values()) {
      if (!revealAllFog && world.fog.getState(viewerId, res.tx, res.ty) === FOG_UNEXPLORED) {
        continue;
      }
      ctx.fillStyle = res.resourceType === "flint" ? "#b8c8dc" : "#e24c58";
      ctx.fillRect(
        Math.floor(res.tx * scaleX),
        Math.floor(res.ty * scaleY),
        Math.max(2, Math.ceil(scaleX)),
        Math.max(2, Math.ceil(scaleY)),
      );
    }

    // Buildings
    for (const b of world.buildings.values()) {
      const fog = revealAllFog ? FOG_VISIBLE : world.fog.getState(viewerId, b.tx, b.ty);
      if (fog === FOG_UNEXPLORED) continue;
      if (!revealAllFog && b.owner !== viewerId && fog !== FOG_VISIBLE) continue;

      const faction = world.getFactionForPlayer(b.owner);
      const [cr, cg, cb] = faction.primaryColor;
      ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
      ctx.fillRect(
        Math.floor(b.tx * scaleX),
        Math.floor(b.ty * scaleY),
        Math.max(3, Math.ceil(b.footprintW * scaleX)),
        Math.max(3, Math.ceil(b.footprintH * scaleY)),
      );
    }

    // Units
    for (const u of world.units.values()) {
      const t = subToTile(u.x, u.y);
      if (!revealAllFog && u.owner !== viewerId && world.fog.getState(viewerId, t.tx, t.ty) !== FOG_VISIBLE) {
        continue;
      }
      ctx.fillStyle = u.owner === viewerId ? "#54f070" : "#ff5a5a";
      const px = Math.floor((u.x / SUBTILES_PER_TILE) * scaleX);
      const py = Math.floor((u.y / SUBTILES_PER_TILE) * scaleY);
      ctx.fillRect(px - 1, py - 1, 3, 3);
    }

    // Camera viewport box
    const vx = (camera.x / (world.map.width * TILE_PX)) * canvasW;
    const vy = (camera.y / (world.map.height * TILE_PX)) * canvasH;
    const vw = (camera.viewportW / (world.map.width * TILE_PX)) * canvasW;
    const vh = (camera.playAreaHeight / (world.map.height * TILE_PX)) * canvasH;
    ctx.strokeStyle = "#f4e4b4";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(vx, vy, vw, vh);
  }
}
