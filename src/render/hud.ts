import type { SDL3Library, SDLPointer } from "../platform/sdl3/bindings.ts";
import type { World } from "../sim/world.ts";
import type { InputController } from "../input/controller.ts";
import { FOG_EXPLORED, FOG_UNEXPLORED, FOG_VISIBLE } from "../sim/fog.ts";
import { SUBTILES_PER_TILE, subToTile, type PlayerId } from "../sim/types.ts";
import { BOTTOM_HUD_H, Camera, TILE_PX, TOP_BAR_H } from "./camera.ts";
import { drawText } from "./font.ts";

export class HudRenderer {
  private readonly sdl: SDL3Library;
  private readonly renderer: SDLPointer;

  constructor(sdl: SDL3Library, renderer: SDLPointer) {
    this.sdl = sdl;
    this.renderer = renderer;
  }

  render(world: World, camera: Camera, input: InputController, viewerId: PlayerId): void {
    const sdl = this.sdl;
    const ren = this.renderer;
    const player = world.players.get(viewerId);
    if (!player) return;
    const faction = world.getFactionForPlayer(viewerId);

    // Top resource bar
    sdl.setDrawColor(ren, 24, 22, 20, 245);
    sdl.fillRect(ren, 0, 0, camera.viewportW, TOP_BAR_H);
    sdl.setDrawColor(ren, 92, 78, 58, 255);
    sdl.drawLine(ren, 0, TOP_BAR_H - 1, camera.viewportW, TOP_BAR_H - 1);

    drawText(
      sdl,
      ren,
      `FOOD:${player.resources.food}  TIMBER:${player.resources.timber}  FLINT:${player.resources.flint}  SUPPLY:${player.supplyUsed}/${player.supplyCap}`,
      14,
      10,
      2,
      244,
      224,
      172,
    );
    drawText(
      sdl,
      ren,
      `${faction.name}  TICK:${world.tick}`,
      Math.max(540, camera.viewportW - 360),
      10,
      2,
      200,
      188,
      158,
    );

    // Bottom HUD panel
    const hudY = camera.viewportH - BOTTOM_HUD_H;
    sdl.setDrawColor(ren, 26, 24, 22, 248);
    sdl.fillRect(ren, 0, hudY, camera.viewportW, BOTTOM_HUD_H);
    sdl.setDrawColor(ren, 108, 92, 68, 255);
    sdl.drawLine(ren, 0, hudY, camera.viewportW, hudY);

    // Minimap
    this.renderMinimap(world, camera, viewerId);

    // Selection & Hotkey summary
    const infoX = camera.minimapRect.x + camera.minimapRect.w + 20;
    const selUnits = input.selection.getSelectedUnits(world);
    const selBuildings = input.selection.getSelectedBuildings(world);
    const activeSub = input.selection.getActiveSubgroup(world);

    if (selUnits.length > 0) {
      drawText(
        sdl,
        ren,
        `SELECTED UNITS: ${selUnits.length}  ACTIVE: ${activeSub ?? "-"}`,
        infoX,
        hudY + 14,
        2,
        244,
        232,
        196,
      );
      drawText(
        sdl,
        ren,
        "[SPACE] SELECT/BOX  [E] SMART  [Q] MOVE  [A] ATK  [P] PATROL  [S] STOP",
        infoX,
        hudY + 42,
        1.5,
        186,
        198,
        172,
      );
      const hasWorker = selUnits.some((u) => world.getUnitDef(u).isWorker);
      if (hasWorker) {
        const buildHint = input.buildPlacement.menuOpen
          ? "BUILD: [H] HEARTH  [T] HOUSING  [B] BARRACKS  [K] FORGE  [M] SPECIAL"
          : input.buildPlacement.buildingDefId
            ? `PLACING ${input.buildPlacement.buildingDefId} - PRESS KEY OR ENTER AT CURSOR`
            : "[B] BUILD MENU   [SHIFT] QUEUE ORDERS   [.] IDLE WORKER";
        drawText(sdl, ren, buildHint, infoX, hudY + 68, 1.5, 242, 206, 118);
      } else {
        drawText(
          sdl,
          ren,
          "[D/F] ABILITIES AT CURSOR   [TAB] SUBGROUP   [0-9] CONTROL GROUPS",
          infoX,
          hudY + 68,
          1.5,
          172,
          208,
          236,
        );
      }
    } else if (selBuildings.length > 0) {
      const b = selBuildings[0]!;
      const bDef = world.getBuildingDef(b);
      drawText(
        sdl,
        ren,
        `${bDef.name} HP:${b.hp}/${b.maxHp}  QUEUE:${b.queue.length}`,
        infoX,
        hudY + 14,
        2,
        244,
        232,
        196,
      );
      const gridKeys = ["Z", "X", "C", "V"];
      const items = [...bDef.trains, ...bDef.researches];
      const line = items
        .slice(0, 4)
        .map((id, i) => `[${gridKeys[i]}] ${id.replace(`${player.faction}_`, "")}`)
        .join("  ");
      drawText(sdl, ren, line || "NO PRODUCTION", infoX, hudY + 44, 1.5, 242, 206, 118);
      drawText(
        sdl,
        ren,
        "[R] SET RALLY AT CURSOR (RESOURCE = AUTO-GATHER)",
        infoX,
        hudY + 72,
        1.5,
        186,
        198,
        172,
      );
    } else {
      drawText(
        sdl,
        ren,
        "CLICK-OPTIONAL CONTROLS: AIM CURSOR + PRESS SPACE TO SELECT / HOLD SPACE TO BOX",
        infoX,
        hudY + 18,
        1.5,
        214,
        204,
        182,
      );
      drawText(
        sdl,
        ren,
        "[.] IDLE WORKER   [,] ALL COMBAT   [ARROWS] PAN CAMERA",
        infoX,
        hudY + 48,
        1.5,
        172,
        196,
        182,
      );
    }

    // Victory / Defeat banner
    if (world.winner !== null) {
      const won = world.winner === viewerId;
      sdl.setDrawColor(ren, 16, 16, 20, 210);
      sdl.fillRect(ren, camera.viewportW / 2 - 180, camera.viewportH / 2 - 40, 360, 80);
      sdl.setDrawColor(ren, won ? 100 : 220, won ? 230 : 80, 90, 255);
      sdl.drawRect(ren, camera.viewportW / 2 - 180, camera.viewportH / 2 - 40, 360, 80);
      drawText(
        sdl,
        ren,
        won ? "VICTORY - CLAN TRIUMPHANT" : "DEFEAT - HEARTH FALLEN",
        camera.viewportW / 2 - 150,
        camera.viewportH / 2 - 10,
        2,
        won ? 140 : 240,
        won ? 245 : 110,
        110,
      );
    }
  }

  private renderMinimap(world: World, camera: Camera, viewerId: PlayerId): void {
    const sdl = this.sdl;
    const ren = this.renderer;
    const mm = camera.minimapRect;

    sdl.setDrawColor(ren, 12, 14, 16, 255);
    sdl.fillRect(ren, mm.x, mm.y, mm.w, mm.h);

    const scaleX = mm.w / world.map.width;
    const scaleY = mm.h / world.map.height;

    // Sample every tile onto minimap
    for (let ty = 0; ty < world.map.height; ty += 2) {
      for (let tx = 0; tx < world.map.width; tx += 2) {
        const fog = world.fog.getState(viewerId, tx, ty);
        if (fog === FOG_UNEXPLORED) continue;
        const t = world.map.getTerrain(tx, ty);
        let r = 68, g = 104, b = 52;
        if (t === "water") { r = 38; g = 78; b = 128; }
        else if (t === "shallow") { r = 68; g = 118; b = 142; }
        else if (t === "forest") { r = 30; g = 72; b = 34; }
        else if (t === "rock") { r = 92; g = 90; b = 88; }
        else if (t === "dirt") { r = 118; g = 92; b = 62; }
        if (fog === FOG_EXPLORED) {
          r >>= 1; g >>= 1; b >>= 1;
        }
        sdl.setDrawColor(ren, r, g, b, 255);
        sdl.fillRect(ren, mm.x + tx * scaleX, mm.y + ty * scaleY, scaleX * 2 + 0.5, scaleY * 2 + 0.5);
      }
    }

    // Units & buildings dots
    for (const b of world.buildings.values()) {
      if (b.owner !== viewerId && world.fog.getState(viewerId, b.tx, b.ty) !== FOG_VISIBLE) {
        continue;
      }
      const c = b.owner === viewerId ? [88, 240, 112] : [238, 76, 76];
      sdl.setDrawColor(ren, c[0]!, c[1]!, c[2]!, 255);
      sdl.fillRect(
        ren,
        mm.x + b.tx * scaleX,
        mm.y + b.ty * scaleY,
        Math.max(3, b.footprintW * scaleX),
        Math.max(3, b.footprintH * scaleY),
      );
    }

    for (const u of world.units.values()) {
      const t = subToTile(u.x, u.y);
      if (u.owner !== viewerId && world.fog.getState(viewerId, t.tx, t.ty) !== FOG_VISIBLE) {
        continue;
      }
      const c = u.owner === viewerId ? [124, 255, 148] : [255, 92, 92];
      sdl.setDrawColor(ren, c[0]!, c[1]!, c[2]!, 255);
      sdl.fillRect(ren, mm.x + t.tx * scaleX, mm.y + t.ty * scaleY, 2.5, 2.5);
    }

    // Camera viewport rectangle on minimap
    const vx = mm.x + (camera.x / (world.map.width * TILE_PX)) * mm.w;
    const vy = mm.y + (camera.y / (world.map.height * TILE_PX)) * mm.h;
    const vw = (camera.viewportW / (world.map.width * TILE_PX)) * mm.w;
    const vh = (camera.playAreaHeight / (world.map.height * TILE_PX)) * mm.h;
    sdl.setDrawColor(ren, 244, 244, 244, 220);
    sdl.drawRect(ren, vx, vy, vw, vh);

    sdl.setDrawColor(ren, 138, 122, 92, 255);
    sdl.drawRect(ren, mm.x, mm.y, mm.w, mm.h);
  }
}
