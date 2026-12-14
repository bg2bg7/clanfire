import type { World } from "../sim/world.ts";
import type { InputController } from "../input/controller.ts";
import { FOG_EXPLORED, FOG_UNEXPLORED, FOG_VISIBLE } from "../sim/fog.ts";
import {
  subToTile,
  type BuildingEntity,
  type PlayerId,
  type UnitEntity,
} from "../sim/types.ts";
import { Camera, TILE_PX } from "./camera.ts";
import type { SpriteAtlas } from "./atlas.ts";
import {
  unitFrameSpriteKey,
  type RGB,
  type UnitAnimFrame,
} from "./unitSprites.ts";

/** High-contrast fallback team colors used when multiple players share a faction. */
const MIRROR_TEAM_COLORS: readonly RGB[] = [
  [214, 64, 72],   // Crimson
  [68, 178, 112],  // Emerald
  [226, 184, 52],  // Sun Gold
  [64, 176, 196],  // Glacier Teal
  [208, 98, 168],  // Highland Rose
];

export interface WorldRenderOptions {
  revealAllFog: boolean;
}

export class WorldRenderer {
  private readonly atlas: SpriteAtlas;

  constructor(atlas: SpriteAtlas) {
    this.atlas = atlas;
  }

  /**
   * Resolves a per-player team-color override when multiple players share the
   * same faction (mirror matches). Returns undefined when the player can keep
   * their faction's signature default color.
   */
  private resolvePlayerTeamColor(world: World, playerId: PlayerId): RGB | undefined {
    const player = world.players.get(playerId);
    if (!player) return undefined;
    let sameFactionRank = 0;
    for (const other of world.players.values()) {
      if (other.faction === player.faction && other.id < player.id) {
        sameFactionRank++;
      }
    }
    if (sameFactionRank === 0) return undefined;
    return MIRROR_TEAM_COLORS[(sameFactionRank - 1) % MIRROR_TEAM_COLORS.length];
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
        const buildingCanvas = this.atlas.getCanvasForColor(
          this.resolvePlayerTeamColor(world, b.owner),
        );
        if (!b.complete) ctx.globalAlpha = 0.65;
        ctx.drawImage(
          buildingCanvas,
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

      // Brood War-style animated production / research visual indicators
      if (b.complete && b.queue.length > 0) {
        this.drawBuildingActivityIndicator(ctx, world, b, sx, sy, wPx, hPx);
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
      const animFrame = this.resolveUnitAnimFrame(world, u);
      const region =
        this.atlas.getRegion(unitFrameSpriteKey(def.spriteKey, animFrame)) ??
        this.atlas.getRegion(def.spriteKey);
      if (region) {
        const unitCanvas = this.atlas.getCanvasForColor(
          this.resolvePlayerTeamColor(world, u.owner),
        );
        const dx = Math.floor(pos.x - 16);
        const dy = Math.floor(pos.y - 16);
        const facingLeft = u.facing === 3 || u.facing === 4 || u.facing === 5;
        if (facingLeft) {
          ctx.save();
          ctx.translate(dx + TILE_PX, dy);
          ctx.scale(-1, 1);
          ctx.drawImage(
            unitCanvas,
            region.x,
            region.y,
            region.w,
            region.h,
            0,
            0,
            TILE_PX,
            TILE_PX,
          );
          ctx.restore();
        } else {
          ctx.drawImage(
            unitCanvas,
            region.x,
            region.y,
            region.w,
            region.h,
            dx,
            dy,
            TILE_PX,
            TILE_PX,
          );
        }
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

  /**
   * Picks the current pre-baked animation frame for a unit based on combat
   * cooldown, worker task state, and movement pathing (zero simulation impact).
   */
  private resolveUnitAnimFrame(world: World, u: UnitEntity): UnitAnimFrame {
    const def = world.getUnitDef(u);
    const activeOrder = u.orders[0];

    // 1. Attack swing / cast recoil window right after striking
    if (u.attackCooldown > 0) {
      const stats = world.getEffectiveUnitStats(u);
      if (u.attackCooldown >= Math.max(1, stats.attackCooldownTicks - 5)) {
        return "act";
      }
    }

    // 2. Active gathering / building / repairing rhythm when stationary at target
    if (
      u.path.length === 0 &&
      activeOrder &&
      (activeOrder.kind === "gather" ||
        activeOrder.kind === "gatherForest" ||
        activeOrder.kind === "build" ||
        activeOrder.kind === "repair")
    ) {
      const workPhase = Math.floor((world.tick + u.id * 5) / 5) % 4;
      return workPhase === 1 ? "act" : workPhase === 2 ? "w1" : "idle";
    }

    // 3. Walking / marching 4-step cycle (idle -> w1 -> idle -> w2)
    const isMoving =
      u.path.length > 0 ||
      (activeOrder !== undefined &&
        (activeOrder.kind === "move" ||
          activeOrder.kind === "attackMove" ||
          activeOrder.kind === "patrol" ||
          activeOrder.kind === "returnResource"));
    if (isMoving) {
      const walkStep = Math.floor((world.tick + u.id * 3) / 4) % 4;
      if (walkStep === 1) return "w1";
      if (walkStep === 3) return "w2";
      return "idle";
    }

    // 4. Subtle flame/crystal shimmer for idle specialists (Fire Bearer, Bone Mystic)
    if (def.spriteKey === "sapiens_fire_bearer" || def.spriteKey === "denisovan_bone_mystic") {
      return Math.floor((world.tick + u.id * 7) / 10) % 2 === 1 ? "w2" : "idle";
    }

    return "idle";
  }

  /**
   * Renders Brood War-inspired visual activity cues on buildings that are
   * currently training a unit (warm hearth glow, rising embers, amber bar) or
   * researching a tech (cool cyan/emerald orbiting rune sparks & cyan bar).
   */
  private drawBuildingActivityIndicator(
    ctx: CanvasRenderingContext2D,
    world: World,
    b: BuildingEntity,
    sx: number,
    sy: number,
    wPx: number,
    hPx: number,
  ): void {
    const active = b.queue[0];
    if (!active) return;

    const tick = world.tick;
    const cx = sx + wPx / 2;
    const progRatio = Math.max(
      0,
      Math.min(1, 1 - active.remainingTicks / Math.max(1, active.totalTicks)),
    );

    if (active.kind === "unit") {
      // Check if held at 1 tick due to supply cap
      const player = world.players.get(b.owner);
      const unitDef = world.getFactionForPlayer(b.owner).units[active.defId];
      const supplyBlocked =
        active.remainingTicks <= 1 &&
        player !== undefined &&
        unitDef !== undefined &&
        player.supplyUsed + unitDef.supplyCost > player.supplyCap;

      // 1. Warm flickering hearth/doorway work glow
      const pulse = 0.22 + 0.14 * Math.sin((tick + b.id * 5) * 0.35);
      ctx.fillStyle = supplyBlocked
        ? `rgba(235, 76, 54, ${pulse.toFixed(2)})`
        : `rgba(255, 168, 48, ${pulse.toFixed(2)})`;
      ctx.fillRect(
        Math.floor(cx - wPx * 0.16),
        Math.floor(sy + hPx * 0.44),
        Math.floor(wPx * 0.32),
        Math.floor(hPx * 0.34),
      );

      // 2. Rising pixel embers / workshop sparks drifting up from roof
      for (let i = 0; i < 3; i++) {
        const life = (tick + b.id * 7 + i * 9) % 27;
        const frac = life / 27;
        const ex = Math.floor(
          cx + Math.sin(life * 0.32 + i * 2.1) * (wPx * 0.14) + (i - 1) * 5,
        );
        const ey = Math.floor(sy + hPx * 0.22 - frac * 14);
        const alpha = (1 - frac) * 0.92;
        ctx.fillStyle =
          i === 0
            ? `rgba(255, 238, 140, ${alpha.toFixed(2)})`
            : `rgba(255, 146, 42, ${alpha.toFixed(2)})`;
        ctx.fillRect(ex, ey, 2, 2);
      }

      // 3. Compact warm-amber production progress bar + queue pips
      ctx.fillStyle = "rgba(18, 18, 22, 0.85)";
      ctx.fillRect(sx + 4, sy + hPx + 2, wPx - 8, 3);
      ctx.fillStyle = supplyBlocked ? "#e85044" : "#f4b842";
      ctx.fillRect(sx + 4, sy + hPx + 2, Math.max(2, (wPx - 8) * progRatio), 3);

      // Queue depth pips (up to 5 tiny squares)
      const qCount = Math.min(5, b.queue.length);
      for (let i = 0; i < qCount; i++) {
        ctx.fillStyle = i === 0 ? "#ffe078" : "#c89038";
        ctx.fillRect(sx + 5 + i * 5, sy + hPx - 5, 3, 3);
      }

      // Supply-blocked pulsing warning badge
      if (supplyBlocked && Math.floor(tick / 6) % 2 === 0) {
        ctx.fillStyle = "#e8483c";
        ctx.fillRect(sx + wPx - 10, sy + 2, 8, 8);
        ctx.fillStyle = "#fff2d0";
        ctx.fillRect(sx + wPx - 7, sy + 3, 2, 3);
        ctx.fillRect(sx + wPx - 7, sy + 7, 2, 1);
      }
    } else {
      // active.kind === "tech" — distinct cool cyan/emerald Brood War research visuals
      const angle = (tick + b.id * 9) * 0.18;
      const rx = wPx * 0.28;
      const ry = hPx * 0.14;
      const crestY = sy + hPx * 0.26;

      // 1. Pulsing arcane/craft glow ring around the building crest
      const pulse = 0.28 + 0.18 * Math.sin((tick + b.id * 3) * 0.25);
      ctx.strokeStyle = `rgba(92, 240, 220, ${pulse.toFixed(2)})`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(cx, crestY, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();

      // 2. Orbiting pixel rune sparks (2 opposing nodes)
      for (let i = 0; i < 2; i++) {
        const a = angle + i * Math.PI;
        const ox = Math.floor(cx + Math.cos(a) * rx) - 1;
        const oy = Math.floor(crestY + Math.sin(a) * ry) - 1;
        ctx.fillStyle = i === 0 ? "#a8fff4" : "#56e8d4";
        ctx.fillRect(ox, oy, 3, 3);
      }

      // 3. Rising cyan-emerald research motes
      for (let i = 0; i < 3; i++) {
        const life = (tick + b.id * 11 + i * 10) % 30;
        const frac = life / 30;
        const mx = Math.floor(cx + (i - 1) * (wPx * 0.16));
        const my = Math.floor(crestY - frac * 15);
        const alpha = (1 - frac) * 0.9;
        ctx.fillStyle = `rgba(116, 248, 224, ${alpha.toFixed(2)})`;
        ctx.fillRect(mx, my, 2, 2);
      }

      // 4. Compact bright cyan research progress bar
      ctx.fillStyle = "rgba(18, 18, 22, 0.85)";
      ctx.fillRect(sx + 4, sy + hPx + 2, wPx - 8, 3);
      ctx.fillStyle = "#4ee8d8";
      ctx.fillRect(sx + 4, sy + hPx + 2, Math.max(2, (wPx - 8) * progRatio), 3);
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
