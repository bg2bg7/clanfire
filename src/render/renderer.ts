import type { World } from "../sim/world.ts";
import type { InputController } from "../input/controller.ts";
import { FOG_EXPLORED, FOG_UNEXPLORED, FOG_VISIBLE } from "../sim/fog.ts";
import { subToTile, type PlayerId } from "../sim/types.ts";
import { Camera, TILE_PX } from "./camera.ts";
import type { SpriteAtlas } from "./atlas.ts";

export interface WorldRenderOptions {
  revealAllFog: boolean;
}

export class WorldRenderer {
  private readonly atlas: SpriteAtlas;

  constructor(atlas: SpriteAtlas) {
    this.atlas = atlas;
  }

  render(
    ctx: CanvasRenderingContext2D,
    world: World,
    camera: Camera,
    input: InputController,
    viewerId: PlayerId,
    opts: WorldRenderOptions = { revealAllFog: false },
  ): void {
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = "#101216";
    ctx.fillRect(0, 0, camera.viewportW, camera.viewportH);

    const revealAll = opts.revealAllFog;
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
        const fogState = revealAll ? FOG_VISIBLE : world.fog.getState(viewerId, tx, ty);
        const sx = Math.floor(tx * TILE_PX - camera.x);
        const sy = Math.floor(ty * TILE_PX - camera.y);

        if (fogState === FOG_UNEXPLORED) {
          ctx.fillStyle = "#0c0e12";
          ctx.fillRect(sx, sy, TILE_PX, TILE_PX);
          continue;
        }

        const terrain = world.map.getTerrain(tx, ty);
        const region = this.atlas.getRegion(`tile_${terrain}`);
        if (region) {
          ctx.drawImage(
            this.atlas.canvas,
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
      if (!revealAll && world.fog.getState(viewerId, r.tx, r.ty) === FOG_UNEXPLORED) continue;
      const key = r.resourceType === "flint" ? "res_flint" : "res_food";
      const region = this.atlas.getRegion(key);
      if (!region) continue;
      const sx = Math.floor(r.tx * TILE_PX - camera.x);
      const sy = Math.floor(r.ty * TILE_PX - camera.y);
      ctx.drawImage(
        this.atlas.canvas,
        region.x,
        region.y,
        region.w,
        region.h,
        sx,
        sy,
        TILE_PX,
        TILE_PX,
      );
      if (r.efficiencyPermille < 1000) {
        const effRatio = Math.max(0.25, Math.min(1, r.efficiencyPermille / 1000));
        ctx.fillStyle = "rgba(16, 16, 20, 0.8)";
        ctx.fillRect(sx + 4, sy + TILE_PX - 5, TILE_PX - 8, 3);
        ctx.fillStyle = effRatio <= 0.3 ? "#a66444" : effRatio < 0.65 ? "#e6b84c" : "#64d868";
        ctx.fillRect(sx + 4, sy + TILE_PX - 5, Math.max(2, (TILE_PX - 8) * effRatio), 3);
      }
    }

    // 3. Buildings
    for (const b of world.buildings.values()) {
      const fogState = revealAll ? FOG_VISIBLE : world.fog.getState(viewerId, b.tx, b.ty);
      if (fogState === FOG_UNEXPLORED) continue;
      if (!revealAll && b.owner !== viewerId && fogState !== FOG_VISIBLE) continue;

      const sx = Math.floor(b.tx * TILE_PX - camera.x);
      const sy = Math.floor(b.ty * TILE_PX - camera.y);
      const wPx = b.footprintW * TILE_PX;
      const hPx = b.footprintH * TILE_PX;

      const def = world.getBuildingDef(b);
      const region = this.atlas.getRegion(def.spriteKey);
      if (region) {
        if (!b.complete) ctx.globalAlpha = 0.65;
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

      if (input.selection.has(b.id)) {
        ctx.strokeStyle = "#54f070";
        ctx.lineWidth = 2;
        ctx.strokeRect(sx - 1, sy - 1, wPx + 2, hPx + 2);

        // Rally line
        const rallyScreen = camera.worldSubToScreen(b.rallyX, b.rallyY);
        ctx.strokeStyle = "rgba(240, 212, 74, 0.85)";
        ctx.lineWidth = 1.5;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(sx + wPx / 2, sy + hPx / 2);
        ctx.lineTo(rallyScreen.x, rallyScreen.y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = "#f0d44a";
        ctx.fillRect(rallyScreen.x - 3, rallyScreen.y - 3, 6, 6);
      }

      // HP bar
      if (b.hp < b.maxHp || !b.complete || input.selection.has(b.id)) {
        this.drawHealthBar(ctx, sx + 4, sy - 8, wPx - 8, 4, b.hp, b.maxHp);
      }
      if (!b.complete) {
        const progRatio = Math.max(0, Math.min(1, b.buildProgress / Math.max(1, b.buildTotal)));
        ctx.fillStyle = "rgba(18, 18, 22, 0.85)";
        ctx.fillRect(sx + 4, sy + hPx + 2, wPx - 8, 4);
        ctx.fillStyle = "#f0c850";
        ctx.fillRect(sx + 4, sy + hPx + 2, Math.max(1, (wPx - 8) * progRatio), 4);
      }
    }

    // 4. Units (Y-sorted for oblique depth)
    const visibleUnits = Array.from(world.units.values())
      .filter((u) => {
        if (revealAll || u.owner === viewerId) return true;
        const t = subToTile(u.x, u.y);
        return world.fog.getState(viewerId, t.tx, t.ty) === FOG_VISIBLE;
      })
      .sort((a, b) => a.y - b.y);

    for (const u of visibleUnits) {
      const pos = camera.worldSubToScreen(u.x, u.y);
      if (
        pos.x < -TILE_PX ||
        pos.x > camera.viewportW + TILE_PX ||
        pos.y < -TILE_PX ||
        pos.y > camera.playAreaHeight + TILE_PX
      ) {
        continue;
      }

      const selected = input.selection.has(u.id);
      if (selected) {
        ctx.strokeStyle = "#54f070";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(pos.x - 14, pos.y - 14, 28, 28);

        // Draw queued order lines
        let prevX = pos.x;
        let prevY = pos.y;
        ctx.strokeStyle = "rgba(120, 224, 255, 0.65)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (const o of u.orders) {
          if (o.kind === "move" || o.kind === "attackMove" || o.kind === "patrol") {
            const wp = camera.worldSubToScreen(o.x, o.y);
            ctx.moveTo(prevX, prevY);
            ctx.lineTo(wp.x, wp.y);
            prevX = wp.x;
            prevY = wp.y;
          }
        }
        ctx.stroke();
      }

      // Status effect rings
      if (u.warChantTicks > 0) {
        ctx.strokeStyle = "rgba(255, 200, 64, 0.9)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y + 4, 15, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (u.ambushLungeTicks > 0) {
        ctx.strokeStyle = "rgba(255, 96, 64, 0.9)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y + 4, 15, 0, Math.PI * 2);
        ctx.stroke();
      }
      if (u.snaredTicks > 0) {
        ctx.strokeStyle = "rgba(196, 150, 88, 0.95)";
        ctx.lineWidth = 2;
        ctx.strokeRect(pos.x - 12, pos.y + 4, 24, 10);
      }

      const def = world.getUnitDef(u);
      const region = this.atlas.getRegion(def.spriteKey);
      if (region) {
        ctx.drawImage(
          this.atlas.canvas,
          region.x,
          region.y,
          region.w,
          region.h,
          Math.floor(pos.x - 16),
          Math.floor(pos.y - 16),
          TILE_PX,
          TILE_PX,
        );
      }

      // Carrying resource pip
      if (u.carryingAmount > 0 && u.carryingType) {
        ctx.fillStyle =
          u.carryingType === "food"
            ? "#e04854"
            : u.carryingType === "timber"
              ? "#a6743c"
              : "#b4c4d8";
        ctx.fillRect(pos.x + 7, pos.y + 3, 5, 5);
      }

      if (u.hp < u.maxHp || selected) {
        this.drawHealthBar(ctx, pos.x - 12, pos.y - 20, 24, 3, u.hp, u.maxHp);
      }
    }

    // 5. Projectiles & active effects
    ctx.fillStyle = "#f8e092";
    for (const p of world.projectiles.values()) {
      if (!revealAll) {
        const t = subToTile(p.x, p.y);
        if (world.fog.getState(viewerId, t.tx, t.ty) !== FOG_VISIBLE) continue;
      }
      const pos = camera.worldSubToScreen(p.x, p.y);
      ctx.fillRect(pos.x - 2, pos.y - 2, 5, 5);
    }

    for (const e of world.effects.values()) {
      if (!revealAll && e.kind === "snareTrap" && e.owner !== viewerId) continue;
      const pos = camera.worldSubToScreen(e.x, e.y);
      if (e.kind === "torchFlare") {
        ctx.strokeStyle = "rgba(255, 168, 52, 0.85)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, 14, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = "rgba(255, 186, 72, 0.25)";
        ctx.fill();
      } else if (e.kind === "highlandMend") {
        const rPx = Math.max(12, (e.radiusSubTiles / 1000) * TILE_PX * 0.55);
        ctx.strokeStyle = "rgba(116, 232, 164, 0.88)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, rPx, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = "rgba(148, 108, 172, 0.22)";
        ctx.fill();
      } else if (e.kind === "obsidianVolley") {
        const rPx = Math.max(14, (e.radiusSubTiles / 1000) * TILE_PX);
        ctx.strokeStyle = "rgba(186, 134, 224, 0.92)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, rPx, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = "rgba(148, 108, 172, 0.30)";
        ctx.fill();
      } else {
        ctx.strokeStyle = "rgba(180, 140, 86, 0.9)";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(pos.x - 8, pos.y - 8, 16, 16);
      }
    }

    // 6. Explored Fog of War dimming overlay
    if (!revealAll) {
      ctx.fillStyle = "rgba(10, 12, 18, 0.5)";
      for (let ty = minTy; ty <= maxTy; ty++) {
        for (let tx = minTx; tx <= maxTx; tx++) {
          if (world.fog.getState(viewerId, tx, ty) === FOG_EXPLORED) {
            const sx = Math.floor(tx * TILE_PX - camera.x);
            const sy = Math.floor(ty * TILE_PX - camera.y);
            ctx.fillRect(sx, sy, TILE_PX, TILE_PX);
          }
        }
      }
    }

    // 7. Build placement ghost at cursor
    if (input.buildPlacement.buildingDefId && !input.cursor.overMinimap) {
      const faction = world.getFactionForPlayer(viewerId);
      const bDef = faction.buildings[input.buildPlacement.buildingDefId];
      if (bDef) {
        const tile = subToTile(input.cursor.worldX, input.cursor.worldY);
        const valid = world.canPlaceBuildingDef(bDef, tile.tx, tile.ty);
        const sx = Math.floor(tile.tx * TILE_PX - camera.x);
        const sy = Math.floor(tile.ty * TILE_PX - camera.y);
        ctx.fillStyle = valid ? "rgba(64, 224, 72, 0.35)" : "rgba(230, 64, 72, 0.38)";
        ctx.fillRect(sx, sy, bDef.footprintW * TILE_PX, bDef.footprintH * TILE_PX);
        ctx.strokeStyle = valid ? "#6eff6e" : "#ff606e";
        ctx.lineWidth = 2;
        ctx.strokeRect(sx, sy, bDef.footprintW * TILE_PX, bDef.footprintH * TILE_PX);
      }
    }

    // 8. Click-free Space-hold or mouse drag selection box
    if (input.dragBox.active) {
      const bx = Math.min(input.dragBox.startScreenX, input.dragBox.endScreenX);
      const by = Math.min(input.dragBox.startScreenY, input.dragBox.endScreenY);
      const bw = Math.abs(input.dragBox.endScreenX - input.dragBox.startScreenX);
      const bh = Math.abs(input.dragBox.endScreenY - input.dragBox.startScreenY);
      ctx.fillStyle = "rgba(84, 240, 112, 0.16)";
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = "rgba(84, 240, 112, 0.9)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(bx, by, bw, bh);
    }

    // 9. Cursor targeting reticle (highlights where hotkeys will strike)
    if (!input.cursor.overMinimap && input.cursor.screenX > 0 && input.cursor.screenY > 0) {
      const cx = input.cursor.screenX;
      const cy = input.cursor.screenY;
      ctx.strokeStyle = "rgba(244, 224, 128, 0.85)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cx - 8, cy);
      ctx.lineTo(cx - 3, cy);
      ctx.moveTo(cx + 3, cy);
      ctx.lineTo(cx + 8, cy);
      ctx.moveTo(cx, cy - 8);
      ctx.lineTo(cx, cy - 3);
      ctx.moveTo(cx, cy + 3);
      ctx.lineTo(cx, cy + 8);
      ctx.stroke();
    }
  }

  private drawHealthBar(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    hp: number,
    maxHp: number,
  ): void {
    const ratio = Math.max(0, Math.min(1, hp / Math.max(1, maxHp)));
    ctx.fillStyle = "rgba(18, 18, 22, 0.86)";
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = ratio < 0.4 ? "#e24044" : ratio < 0.7 ? "#ecc444" : "#48dc44";
    ctx.fillRect(x, y, Math.max(1, w * ratio), h);
  }
}
