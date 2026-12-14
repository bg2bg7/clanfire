import { BUILDING_SPRITES, paintBuildingSprite } from "./buildingSprites.ts";
import {
  paintUnitSprite,
  UNIT_ANIM_FRAMES,
  UNIT_SPRITES,
  unitFrameSpriteKey,
  type RGB,
} from "./unitSprites.ts";

export interface SpriteRegion {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface AtlasPixelData {
  width: number;
  height: number;
  rgba: Uint8ClampedArray<ArrayBuffer>;
  regions: Map<string, SpriteRegion>;
}

export interface GenerateAtlasOptions {
  /** Optional team-color RGB override applied to all units and buildings (for mirror matches / campaign colors). */
  teamColor?: RGB;
}

/**
 * Generates the procedural 32x32 pixel-art sprite atlas as raw RGBA pixels.
 * Pure TypeScript with zero DOM dependencies so it can be shared by both
 * the browser Canvas 2D renderer and offline PNG icon/README generators.
 */
export function generateAtlasPixels(opts: GenerateAtlasOptions = {}): AtlasPixelData {
  const cell = 32;
  const cols = 10;
  const rows = 8;
  const width = cols * cell;
  const height = rows * cell;
  const rgba = new Uint8ClampedArray(width * height * 4);
  const regions = new Map<string, SpriteRegion>();

  const setPx = (x: number, y: number, r: number, g: number, b: number, a = 255) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const i = (y * width + x) * 4;
    rgba[i] = r;
    rgba[i + 1] = g;
    rgba[i + 2] = b;
    rgba[i + 3] = a;
  };

  const fillCircle = (
    ox: number,
    oy: number,
    cx: number,
    cy: number,
    rad: number,
    r: number,
    g: number,
    b: number,
  ) => {
    for (let dy = -rad; dy <= rad; dy++) {
      for (let dx = -rad; dx <= rad; dx++) {
        if (dx * dx + dy * dy <= rad * rad) {
          setPx(ox + cx + dx, oy + cy + dy, r, g, b, 255);
        }
      }
    }
  };

  const fillBox = (
    ox: number,
    oy: number,
    x0: number,
    y0: number,
    w: number,
    h: number,
    r: number,
    g: number,
    b: number,
  ) => {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        setPx(ox + x0 + dx, oy + y0 + dy, r, g, b, 255);
      }
    }
  };

  let slot = 0;
  const alloc = (key: string): [number, number] => {
    const col = slot % cols;
    const row = Math.floor(slot / cols);
    slot++;
    const ox = col * cell;
    const oy = row * cell;
    regions.set(key, { x: ox, y: oy, w: cell, h: cell });
    return [ox, oy];
  };

  // Terrain tiles
  const paintTerrain = (
    key: string,
    base: [number, number, number],
    speck: [number, number, number],
  ) => {
    const [ox, oy] = alloc(key);
    for (let y = 0; y < cell; y++) {
      for (let x = 0; x < cell; x++) {
        const hash = ((x * 73856093) ^ (y * 19349663)) & 15;
        const c = hash === 0 ? speck : base;
        setPx(ox + x, oy + y, c[0], c[1], c[2], 255);
      }
    }
  };

  paintTerrain("tile_grass", [76, 114, 58], [92, 134, 68]);
  paintTerrain("tile_dirt", [132, 102, 68], [148, 118, 82]);
  paintTerrain("tile_cleared", [112, 108, 66], [96, 90, 56]);
  paintTerrain("tile_water", [42, 86, 138], [58, 108, 162]);
  paintTerrain("tile_shallow", [74, 128, 154], [98, 152, 174]);
  paintTerrain("tile_rock", [96, 94, 92], [122, 120, 116]);

  // Forest tile (dense old-growth canopy over grass — permanent barrier)
  {
    const [ox, oy] = alloc("tile_forest");
    fillBox(ox, oy, 0, 0, 32, 32, 48, 82, 40);
    fillBox(ox, oy, 13, 20, 6, 10, 86, 56, 32);
    fillCircle(ox, oy, 16, 14, 12, 26, 66, 30);
    fillCircle(ox, oy, 12, 10, 7, 38, 88, 38);
    fillCircle(ox, oy, 20, 12, 6, 34, 78, 34);
  }

  // Brush tile (thin clearable saplings & scrub — chops into cleared ground)
  {
    const [ox, oy] = alloc("tile_brush");
    fillBox(ox, oy, 0, 0, 32, 32, 76, 114, 58);
    fillBox(ox, oy, 8, 20, 3, 7, 108, 76, 44);
    fillBox(ox, oy, 21, 18, 3, 7, 108, 76, 44);
    fillCircle(ox, oy, 10, 16, 6, 68, 124, 52);
    fillCircle(ox, oy, 22, 14, 5, 82, 136, 58);
    fillCircle(ox, oy, 16, 22, 4, 62, 112, 48);
  }

  // Resource nodes
  {
    const [ox, oy] = alloc("res_food");
    fillCircle(ox, oy, 16, 17, 10, 46, 106, 44);
    fillCircle(ox, oy, 12, 14, 3, 208, 54, 64);
    fillCircle(ox, oy, 19, 13, 3, 224, 68, 76);
    fillCircle(ox, oy, 16, 20, 3, 196, 46, 58);
  }
  {
    const [ox, oy] = alloc("res_flint");
    fillBox(ox, oy, 6, 14, 20, 12, 72, 76, 84);
    fillBox(ox, oy, 10, 8, 12, 10, 112, 120, 132);
    fillBox(ox, oy, 13, 10, 5, 5, 168, 182, 198);
  }

  // Palette-indexed 32x32 pixel-art unit sprites (4 animation frames per unit + team-color ramps)
  for (const spec of UNIT_SPRITES) {
    for (const frame of UNIT_ANIM_FRAMES) {
      const [ox, oy] = alloc(unitFrameSpriteKey(spec.key, frame));
      paintUnitSprite(rgba, width, height, ox, oy, spec, opts.teamColor, frame);
    }
  }

  // Palette-indexed 32x32 pixel-art building sprites (distinct faction & role architecture + team-color ramps)
  for (const spec of BUILDING_SPRITES) {
    const [ox, oy] = alloc(spec.key);
    paintBuildingSprite(rgba, width, height, ox, oy, spec, opts.teamColor);
  }

  return { width, height, rgba, regions };
}

/**
 * Procedural 32x32 pixel-art sprite atlas backed by an offscreen HTMLCanvasElement.
 * Uses the exact same SpriteRegion map interface as an external PNG sprite sheet,
 * so real pixel-art atlases can be dropped in later with zero renderer changes.
 */
export class SpriteAtlas {
  readonly canvas: HTMLCanvasElement;
  readonly width: number;
  readonly height: number;
  readonly regions: Map<string, SpriteRegion>;
  private readonly teamColorCanvases = new Map<string, HTMLCanvasElement>();

  constructor() {
    const data = generateAtlasPixels();
    this.width = data.width;
    this.height = data.height;
    this.regions = data.regions;
    this.canvas = this.bakeCanvas(data);
  }

  private bakeCanvas(data: AtlasPixelData): HTMLCanvasElement {
    const canvas = document.createElement("canvas");
    canvas.width = data.width;
    canvas.height = data.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Failed to initialize 2D context for SpriteAtlas");
    const img = new ImageData(data.rgba, data.width, data.height);
    ctx.putImageData(img, 0, 0);
    return canvas;
  }

  /**
   * Returns a cached offscreen atlas baked with the given team color ramp
   * (used for mirror matches or custom campaign player colors), or the default
   * faction-colored atlas when teamColor is omitted.
   */
  getCanvasForColor(teamColor?: RGB): HTMLCanvasElement {
    if (!teamColor) return this.canvas;
    const key = `${teamColor[0]},${teamColor[1]},${teamColor[2]}`;
    let cached = this.teamColorCanvases.get(key);
    if (!cached) {
      cached = this.bakeCanvas(generateAtlasPixels({ teamColor }));
      this.teamColorCanvases.set(key, cached);
    }
    return cached;
  }

  getRegion(key: string): SpriteRegion | undefined {
    return this.regions.get(key);
  }
}
