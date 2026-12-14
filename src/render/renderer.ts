import type { SDL3Library, SDLPointer } from "../platform/sdl3/bindings.ts";
import type { World } from "../sim/world.ts";
import type { InputController } from "../input/controller.ts";
import { FOG_EXPLORED, FOG_UNEXPLORED, FOG_VISIBLE } from "../sim/fog.ts";
import { SUBTILES_PER_TILE, subToTile, type PlayerId } from "../sim/types.ts";
import { Camera, TILE_PX } from "./camera.ts";
import type { SpriteAtlas } from "./atlas.ts";

export class WorldRenderer {
  private readonly sdl: SDL3Library;
  private readonly renderer: SDLPointer;
  private readonly atlas: SpriteAtlas;

  constructor(sdl: SDL3Library, renderer: SDLPointer, atlas: SpriteAtlas) {
    this.sdl = sdl;
    this.renderer = renderer;
    this.atlas = atlas;
  }

  render(world: World, camera: Camera, input: InputController, viewerId: PlayerId): void {
    const sdl = this.sdl;
    const ren = this.renderer;

    const minTx = Math.max(0, Math.floor(camera.x / TILE_PX));
    const maxTx = Math.min(
      world.map.width - 1,
      Math.ceil((camera.x + camera.viewportW) / TILE_PX),
    );
    const minTy = Math.max(0, Math.floor(camera.y / TILE_PX));
    const maxTy = Math.min(
      world.map.height - 1,
      Math.ceil((camera.y + camera.playAreaHeight) / TILE_PX),
    );

    // 1. Terrain tiles
    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        const fogState = world.fog.getState(viewerId, tx, ty);
        const sx = tx * TILE_PX - camera.x;
        const sy = ty * TILE_PX - camera.y + camera.playAreaTop;

        if (fogState === FOG_UNEXPLORED) {
          sdl.setDrawColor(ren, 12, 14, 18, 255);
          sdl.fillRect(ren, sx, sy, TILE_PX, TILE_PX);
          continue;
        }

        const terrain = world.map.getTerrain(tx, ty);
        const region = this.atlas.getRegion(`tile_${terrain}`);
        if (region) {
          sdl.blitTexture(
            ren,
            this.atlas.texture,
            region.x,
            region.y,
            region.w,
            region.h,
            sx,
            sy,
            TILE_PX,
            TILE_PX,
          );
        }
      }
    }

    // 2. Resource nodes (visible or explored)
    for (const r of world.resources.values()) {
      if (r.tx < minTx || r.tx > maxTx || r.ty < minTy || r.ty > maxTy) continue;
      if (world.fog.getState(viewerId, r.tx, r.ty) === FOG_UNEXPLORED) continue;
      const key = r.resourceType === "flint" ? "res_flint" : "res_food";
      const region = this.atlas.getRegion(key);
      if (!region) continue;
      const sx = r.tx * TILE_PX - camera.x;
      const sy = r.ty * TILE_PX - camera.y + camera.playAreaTop;
      sdl.blitTexture(
        ren,
        this.atlas.texture,
        region.x,
        region.y,
        region.w,
        region.h,
        sx,
        sy,
        TILE_PX,
        TILE_PX,
      );
    }

    // 3. Buildings
    for (const b of world.buildings.values()) {
      const fogState = world.fog.getState(viewerId, b.tx, b.ty);
      if (fogState === FOG_UNEXPLORED) continue;
      if (b.owner !== viewerId && fogState !== FOG_VISIBLE) continue;

      const sx = b.tx * TILE_PX - camera.x;
      const sy = b.ty * TILE_PX - camera.y + camera.playAreaTop;
      const wPx = b.footprintW * TILE_PX;
      const hPx = b.footprintH * TILE_PX;

      const def = world.getBuildingDef(b);
      const region = this.atlas.getRegion(def.spriteKey);
      if (region) {
        sdl.blitTexture(
          ren,
          this.atlas.texture,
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

      if (input.selection.has(b.id)) {
        sdl.setDrawColor(ren, 84, 240, 112, 255);
        sdl.drawRect(ren, sx - 1, sy - 1, wPx + 2, hPx + 2);
        // Rally line
        const rallyScreen = camera.worldSubToScreen(b.rallyX, b.rallyY);
        sdl.setDrawColor(ren, 240, 212, 74, 200);
        sdl.drawLine(ren, sx + wPx / 2, sy + hPx / 2, rallyScreen.x, rallyScreen.y);
      }

      // HP bar
      if (b.hp < b.maxHp || !b.complete || input.selection.has(b.id)) {
        this.drawHealthBar(sx + 4, sy - 7, wPx - 8, 4, b.hp, b.maxHp);
      }
    }

    // 4. Units (Y-sorted for oblique depth)
    const visibleUnits = Array.from(world.units.values())
      .filter((u) => {
        const t = subToTile(u.x, u.y);
        if (u.owner === viewerId) return true;
        return world.fog.getState(viewerId, t.tx, t.ty) === FOG_VISIBLE;
      })
      .sort((a, b) => a.y - b.y);

    for (const u of visibleUnits) {
      const pos = camera.worldSubToScreen(u.x, u.y);
      if (
        pos.x < -TILE_PX ||
        pos.x > camera.viewportW + TILE_PX ||
        pos.y < camera.playAreaTop - TILE_PX ||
        pos.y > camera.playAreaTop + camera.playAreaHeight + TILE_PX
      ) {
        continue;
      }

      const selected = input.selection.has(u.id);
      if (selected) {
        sdl.setDrawColor(ren, 84, 240, 112, 255);
        sdl.drawRect(ren, pos.x - 14, pos.y - 14, 28, 28);
        // Draw queued order lines
        let prevX = pos.x;
        let prevY = pos.y;
        sdl.setDrawColor(ren, 120, 224, 255, 160);
        for (const o of u.orders) {
          if (o.kind === "move" || o.kind === "attackMove" || o.kind === "patrol") {
            const wp = camera.worldSubToScreen(o.x, o.y);
            sdl.drawLine(ren, prevX, prevY, wp.x, wp.y);
            prevX = wp.x;
            prevY = wp.y;
          }
        }
      }

      const def = world.getUnitDef(u);
      const region = this.atlas.getRegion(def.spriteKey);
      if (region) {
        sdl.blitTexture(
          ren,
          this.atlas.texture,
          region.x,
          region.y,
          region.w,
          region.h,
          pos.x - 16,
          pos.y - 16,
          TILE_PX,
          TILE_PX,
        );
      }

      if (u.hp < u.maxHp || selected) {
        this.drawHealthBar(pos.x - 12, pos.y - 20, 24, 3, u.hp, u.maxHp);
      }
    }

    // 5. Projectiles & active effects
    sdl.setDrawColor(ren, 248, 224, 146, 255);
    for (const p of world.projectiles.values()) {
      const pos = camera.worldSubToScreen(p.x, p.y);
      sdl.fillRect(ren, pos.x - 2, pos.y - 2, 5, 5);
    }

    for (const e of world.effects.values()) {
      if (e.kind === "snareTrap" && e.owner !== viewerId) continue;
      const pos = camera.worldSubToScreen(e.x, e.y);
      if (e.kind === "torchFlare") {
        sdl.setDrawColor(ren, 255, 168, 52, 180);
        sdl.drawRect(ren, pos.x - 12, pos.y - 12, 24, 24);
      } else {
        sdl.setDrawColor(ren, 180, 140, 86, 200);
        sdl.drawRect(ren, pos.x - 8, pos.y - 8, 16, 16);
      }
    }

    // 6. Explored Fog of War dimming overlay
    sdl.setDrawColor(ren, 10, 12, 18, 125);
    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        if (world.fog.getState(viewerId, tx, ty) === FOG_EXPLORED) {
          const sx = tx * TILE_PX - camera.x;
          const sy = ty * TILE_PX - camera.y + camera.playAreaTop;
          sdl.fillRect(ren, sx, sy, TILE_PX, TILE_PX);
        }
      }
    }

    // 7. Build placement ghost at cursor
    if (input.buildPlacement.buildingDefId && !input.cursor.overMinimap) {
      const faction = world.getFactionForPlayer(viewerId);
      const bDef = faction.buildings[input.buildPlacement.buildingDefId];
      if (bDef) {
        const tile = subToTile(input.cursor.worldX, input.cursor.worldY);
        const valid = world.map.canPlaceBuilding(
          tile.tx,
          tile.ty,
          bDef.footprintW,
          bDef.footprintH,
        );
        const sx = tile.tx * TILE_PX - camera.x;
        const sy = tile.ty * TILE_PX - camera.y + camera.playAreaTop;
        sdl.setDrawColor(ren, valid ? 64 : 230, valid ? 224 : 64, 72, 110);
        sdl.fillRect(ren, sx, sy, bDef.footprintW * TILE_PX, bDef.footprintH * TILE_PX);
        sdl.setDrawColor(ren, valid ? 110 : 255, valid ? 255 : 96, 110, 255);
        sdl.drawRect(ren, sx, sy, bDef.footprintW * TILE_PX, bDef.footprintH * TILE_PX);
      }
    }

    // 8. Click-free Space-hold or mouse drag selection box
    if (input.dragBox.active) {
      const bx = Math.min(input.dragBox.startScreenX, input.dragBox.endScreenX);
      const by = Math.min(input.dragBox.startScreenY, input.dragBox.endScreenY);
      const bw = Math.abs(input.dragBox.endScreenX - input.dragBox.startScreenX);
      const bh = Math.abs(input.dragBox.endScreenY - input.dragBox.startScreenY);
      sdl.setDrawColor(ren, 84, 240, 112, 40);
      sdl.fillRect(ren, bx, by, bw, bh);
      sdl.setDrawColor(ren, 84, 240, 112, 230);
      sdl.drawRect(ren, bx, by, bw, bh);
    }

    // 9. Cursor targeting reticle (highlights where hotkeys will strike!)
    if (!input.cursor.overMinimap && input.cursor.screenY >= camera.playAreaTop) {
      const cx = input.cursor.screenX;
      const cy = input.cursor.screenY;
      sdl.setDrawColor(ren, 244, 224, 128, 220);
      sdl.drawLine(ren, cx - 8, cy, cx - 3, cy);
      sdl.drawLine(ren, cx + 3, cy, cx + 8, cy);
      sdl.drawLine(ren, cx, cy - 8, cx, cy - 3);
      sdl.drawLine(ren, cx, cy + 3, cx, cy + 8);
    }
  }

  private drawHealthBar(
    x: number,
    y: number,
    w: number,
    h: number,
    hp: number,
    maxHp: number,
  ): void {
    const ratio = Math.max(0, Math.min(1, hp / Math.max(1, maxHp)));
    this.sdl.setDrawColor(this.renderer, 18, 18, 22, 220);
    this.sdl.fillRect(this.renderer, x, y, w, h);
    const r = ratio < 0.4 ? 226 : ratio < 0.7 ? 236 : 72;
    const g = ratio < 0.4 ? 64 : ratio < 0.7 ? 196 : 220;
    this.sdl.setDrawColor(this.renderer, r, g, 68, 255);
    this.sdl.fillRect(this.renderer, x, y, Math.max(1, w * ratio), h);
  }
}
