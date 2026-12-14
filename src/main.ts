import { ptr } from "bun:ffi";
import type { FactionId } from "./data/schema.ts";
import { createRiverValleyMap } from "./data/maps/river_valley.ts";
import { World } from "./sim/world.ts";
import { SkirmishAI } from "./sim/ai.ts";
import { TICK_MS, type SimCommand } from "./sim/types.ts";
import { loadKeybinds } from "./input/keybinds.ts";
import { InputController } from "./input/controller.ts";
import {
  SDL_BLENDMODE_BLEND,
  SDL_INIT_VIDEO,
  SDL_WINDOW_RESIZABLE,
  loadSDL3,
} from "./platform/sdl3/bindings.ts";
import { decodeSDLEvent } from "./platform/sdl3/events.ts";
import { Camera } from "./render/camera.ts";
import { SpriteAtlas } from "./render/atlas.ts";
import { WorldRenderer } from "./render/renderer.ts";
import { HudRenderer } from "./render/hud.ts";

function parseArgs(argv: string[]) {
  let faction: FactionId = "sapiens";
  let seed = 42;
  let smokeTest = false;
  let headlessTicks = 0;

  for (const arg of argv) {
    if (arg.startsWith("--faction=")) {
      const f = arg.slice("--faction=".length);
      if (f === "sapiens" || f === "neanderthal") faction = f;
    } else if (arg.startsWith("--seed=")) {
      const s = Number(arg.slice("--seed=".length));
      if (!Number.isNaN(s)) seed = s;
    } else if (arg === "--smoke-test") {
      smokeTest = true;
    } else if (arg.startsWith("--headless-ticks=")) {
      headlessTicks = Number(arg.slice("--headless-ticks=".length)) || 0;
    }
  }
  return { faction, seed, smokeTest, headlessTicks };
}

async function main() {
  const args = parseArgs(Bun.argv.slice(2));
  const aiFaction: FactionId = args.faction === "sapiens" ? "neanderthal" : "sapiens";
  const map = createRiverValleyMap();

  const world = new World({
    seed: args.seed,
    map,
    players: [
      { id: 0, faction: args.faction, isAI: false },
      { id: 1, faction: aiFaction, isAI: true },
    ],
  });
  const ai = new SkirmishAI(1);

  // Optional pure-headless benchmark/runner mode (zero SDL3 required)
  if (args.headlessTicks > 0) {
    const ai0 = new SkirmishAI(0);
    for (let i = 0; i < args.headlessTicks; i++) {
      const cmds = [...ai0.think(world), ...ai.think(world)];
      world.step(cmds);
    }
    console.log(
      `Headless run complete: ticks=${world.tick}, units=${world.units.size}, buildings=${world.buildings.size}, hash=0x${world.computeStateHash().toString(16)}`,
    );
    return;
  }

  const keybinds = await loadKeybinds("config/keybinds.json");
  const input = new InputController(0, keybinds);
  if (args.smokeTest && !process.env.SDL_VIDEODRIVER) {
    process.env.SDL_VIDEODRIVER = "dummy";
  }
  const sdl = loadSDL3();

  if (!sdl.raw.SDL_Init(SDL_INIT_VIDEO)) {
    throw new Error(`SDL_Init failed: ${sdl.raw.SDL_GetError()}`);
  }

  const initW = 1280;
  const initH = 768;
  const titleBuf = Buffer.from("Clanfire — Prehistoric Hominid RTS\0");
  const window = sdl.raw.SDL_CreateWindow(
    ptr(titleBuf),
    initW,
    initH,
    SDL_WINDOW_RESIZABLE,
  );
  if (!window) {
    sdl.raw.SDL_Quit();
    throw new Error(`SDL_CreateWindow failed: ${sdl.raw.SDL_GetError()}`);
  }

  const renderer = sdl.raw.SDL_CreateRenderer(window, null);
  if (!renderer) {
    sdl.raw.SDL_DestroyWindow(window);
    sdl.raw.SDL_Quit();
    throw new Error(`SDL_CreateRenderer failed: ${sdl.raw.SDL_GetError()}`);
  }
  sdl.raw.SDL_SetRenderDrawBlendMode(renderer, SDL_BLENDMODE_BLEND);

  const atlas = new SpriteAtlas(sdl, renderer);
  const worldRenderer = new WorldRenderer(sdl, renderer, atlas);
  const hudRenderer = new HudRenderer(sdl, renderer);
  const camera = new Camera(initW, initH, map.width, map.height);

  // Center camera on Player 0's starting Hearth
  const p0Hearth = Array.from(world.buildings.values()).find((b) => b.owner === 0);
  if (p0Hearth) {
    const c = world.getBuildingCenterSub(p0Hearth);
    camera.centerOnWorldSub(c.x, c.y);
  }

  const eventBuf = new Uint8Array(128);
  const eventPtr = ptr(eventBuf);
  const heldKeys = new Set<string>();

  let running = true;
  let lastMs = performance.now();
  let accumulator = 0;
  let framesRendered = 0;

  try {
    while (running) {
      const nowMs = performance.now();
      const dtMs = Math.min(100, nowMs - lastMs);
      lastMs = nowMs;
      accumulator += dtMs;

      const frameCmds: SimCommand[] = [];

      while (sdl.raw.SDL_PollEvent(eventPtr)) {
        const ev = decodeSDLEvent(eventBuf);
        if (ev.type === "quit") {
          running = false;
        } else if (ev.type === "resize") {
          camera.resize(ev.width, ev.height);
        } else if (ev.type === "mouseMotion") {
          const mapped = camera.screenToWorldSub(ev.x, ev.y);
          input.updateCursor(
            {
              worldX: mapped.worldX,
              worldY: mapped.worldY,
              screenX: ev.x,
              screenY: ev.y,
              overMinimap: mapped.overMinimap,
            },
            nowMs,
          );
        } else if (ev.type === "keyDown" && !ev.repeat) {
          heldKeys.add(ev.code);
          frameCmds.push(...input.onKeyDown(ev.code, ev.mods, world, nowMs));
        } else if (ev.type === "keyUp") {
          heldKeys.delete(ev.code);
          frameCmds.push(...input.onKeyUp(ev.code, ev.mods, world, nowMs));
        } else if (ev.type === "mouseDown") {
          const mapped = camera.screenToWorldSub(ev.x, ev.y);
          input.updateCursor(
            {
              worldX: mapped.worldX,
              worldY: mapped.worldY,
              screenX: ev.x,
              screenY: ev.y,
              overMinimap: mapped.overMinimap,
            },
            nowMs,
          );
          const mods = { shift: false, ctrl: false, alt: false };
          frameCmds.push(...input.onMouseDown(ev.button, mods, world, nowMs));
        } else if (ev.type === "mouseUp") {
          const mods = { shift: false, ctrl: false, alt: false };
          frameCmds.push(...input.onMouseUp(ev.button, mods, world, nowMs));
        }
      }

      // Keyboard camera pan
      const panSpeed = 12;
      if (heldKeys.has(keybinds.camera.panLeft)) camera.pan(-panSpeed, 0);
      if (heldKeys.has(keybinds.camera.panRight)) camera.pan(panSpeed, 0);
      if (heldKeys.has(keybinds.camera.panUp)) camera.pan(0, -panSpeed);
      if (heldKeys.has(keybinds.camera.panDown)) camera.pan(0, panSpeed);

      if (input.pendingCameraFocus) {
        camera.centerOnWorldSub(
          input.pendingCameraFocus.worldX,
          input.pendingCameraFocus.worldY,
        );
        input.pendingCameraFocus = null;
      }

      // Fixed 20 Hz simulation steps
      while (accumulator >= TICK_MS) {
        const aiCmds = ai.think(world);
        world.step([...frameCmds.splice(0), ...aiCmds]);
        accumulator -= TICK_MS;
      }
      if (frameCmds.length > 0) {
        for (const c of frameCmds) world.enqueueCommand(c);
      }

      // Render frame
      sdl.setDrawColor(renderer, 16, 18, 22, 255);
      sdl.raw.SDL_RenderClear(renderer);
      worldRenderer.render(world, camera, input, 0);
      hudRenderer.render(world, camera, input, 0);
      sdl.raw.SDL_RenderPresent(renderer);

      framesRendered++;
      if (args.smokeTest && framesRendered >= 5) {
        console.log(
          `SDL3 smoke test passed (${sdl.libPath}): rendered ${framesRendered} frames, tick=${world.tick}`,
        );
        break;
      }

      sdl.raw.SDL_Delay(8);
    }
  } finally {
    sdl.raw.SDL_DestroyTexture(atlas.texture as import("bun:ffi").Pointer);
    sdl.raw.SDL_DestroyRenderer(renderer);
    sdl.raw.SDL_DestroyWindow(window);
    sdl.raw.SDL_Quit();
    sdl.close();
  }
}

await main();
