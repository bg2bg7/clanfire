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

/**
 * Generates the procedural 32x32 pixel-art sprite atlas as raw RGBA pixels.
 * Pure TypeScript with zero DOM dependencies so it can be shared by both
 * the browser Canvas 2D renderer and offline PNG icon/README generators.
 */
export function generateAtlasPixels(): AtlasPixelData {
  const cell = 32;
  const cols = 8;
  const rows = 6;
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

  // Helper to draw stylized hominid unit sprites
  const drawUnit = (
    key: string,
    tunic: [number, number, number],
    skin: [number, number, number],
    weapon: "club" | "spear" | "atlatl" | "torch" | "basket" | "blade" | "sling" | "staff",
  ) => {
    const [ox, oy] = alloc(key);
    // Ground shadow
    fillCircle(ox, oy, 16, 26, 7, 28, 34, 24);
    // Body
    fillBox(ox, oy, 11, 13, 10, 11, tunic[0], tunic[1], tunic[2]);
    // Head
    fillCircle(ox, oy, 16, 9, 4, skin[0], skin[1], skin[2]);
    // Hair
    fillBox(ox, oy, 12, 4, 8, 3, 46, 32, 22);
    // Weapon/tool
    if (weapon === "spear" || weapon === "atlatl") {
      fillBox(ox, oy, 22, 4, 2, 22, 146, 102, 58);
      fillBox(ox, oy, 21, 2, 4, 4, 198, 208, 218);
    } else if (weapon === "club") {
      fillBox(ox, oy, 21, 8, 4, 14, 124, 84, 44);
      fillBox(ox, oy, 20, 6, 6, 5, 142, 98, 54);
    } else if (weapon === "torch") {
      fillBox(ox, oy, 22, 9, 2, 14, 120, 78, 38);
      fillCircle(ox, oy, 23, 7, 3, 250, 152, 42);
    } else if (weapon === "blade") {
      // Carved bone hilt + dark gleaming obsidian blade
      fillBox(ox, oy, 21, 16, 3, 5, 218, 198, 146);
      fillBox(ox, oy, 22, 6, 3, 10, 56, 48, 72);
      fillBox(ox, oy, 23, 7, 1, 8, 186, 152, 218);
    } else if (weapon === "sling") {
      // Highland leather sling & glowing obsidian stone
      fillBox(ox, oy, 21, 10, 2, 10, 168, 132, 86);
      fillCircle(ox, oy, 24, 8, 3, 74, 58, 96);
      fillBox(ox, oy, 23, 7, 2, 2, 196, 168, 228);
    } else if (weapon === "staff") {
      // Carved bone staff with amethyst/emerald highland crystal
      fillBox(ox, oy, 22, 7, 2, 18, 214, 196, 152);
      fillCircle(ox, oy, 23, 5, 3, 168, 122, 214);
      fillBox(ox, oy, 22, 4, 2, 2, 132, 236, 178);
    } else {
      fillBox(ox, oy, 7, 16, 5, 6, 186, 148, 86);
    }
  };

  // Sapiens units (warm ochre)
  drawUnit("sapiens_forager", [215, 118, 52], [204, 158, 124], "basket");
  drawUnit("sapiens_spear_runner", [225, 104, 42], [204, 158, 124], "spear");
  drawUnit("sapiens_atlatl", [235, 142, 62], [204, 158, 124], "atlatl");
  drawUnit("sapiens_fire_bearer", [198, 72, 48], [204, 158, 124], "torch");

  // Neanderthal units (glacier slate blue)
  drawUnit("neanderthal_gatherer", [92, 138, 178], [192, 148, 122], "basket");
  drawUnit("neanderthal_club_breaker", [72, 122, 168], [192, 148, 122], "club");
  drawUnit("neanderthal_spearman", [64, 108, 156], [192, 148, 122], "spear");
  drawUnit("neanderthal_tracker", [112, 156, 192], [192, 148, 122], "atlatl");

  // Denisovan units (highland amethyst & carved bone)
  drawUnit("denisovan_artisan", [148, 108, 172], [198, 156, 126], "basket");
  drawUnit("denisovan_blade_warden", [126, 86, 156], [198, 156, 126], "blade");
  drawUnit("denisovan_sling_caster", [164, 118, 188], [198, 156, 126], "sling");
  drawUnit("denisovan_bone_mystic", [112, 74, 146], [198, 156, 126], "staff");

  // Helper for stylized prehistoric buildings
  const drawBuilding = (
    key: string,
    roof: [number, number, number],
    wall: [number, number, number],
    hasFire: boolean,
  ) => {
    const [ox, oy] = alloc(key);
    fillBox(ox, oy, 3, 10, 26, 19, wall[0], wall[1], wall[2]);
    fillBox(ox, oy, 2, 5, 28, 9, roof[0], roof[1], roof[2]);
    fillBox(ox, oy, 6, 2, 20, 5, roof[0], roof[1], roof[2]);
    // Doorway
    fillBox(ox, oy, 13, 19, 6, 10, 36, 26, 18);
    if (hasFire) {
      fillCircle(ox, oy, 16, 13, 3, 252, 146, 38);
    }
  };

  drawBuilding("sapiens_hearth", [196, 104, 46], [156, 118, 78], true);
  drawBuilding("sapiens_tent", [214, 154, 96], [178, 128, 78], false);
  drawBuilding("sapiens_lodge", [176, 92, 44], [134, 96, 62], false);
  drawBuilding("sapiens_knapping_pit", [122, 112, 104], [92, 86, 82], false);
  drawBuilding("sapiens_totem_mound", [188, 86, 56], [138, 114, 88], true);

  drawBuilding("neanderthal_hearth", [82, 118, 154], [118, 118, 124], true);
  drawBuilding("neanderthal_lodge", [104, 136, 166], [168, 158, 142], false);
  drawBuilding("neanderthal_pit", [72, 104, 138], [108, 104, 102], false);
  drawBuilding("neanderthal_forge", [96, 106, 118], [84, 84, 92], true);
  drawBuilding("neanderthal_cairn", [112, 132, 152], [128, 128, 132], false);

  drawBuilding("denisovan_hearth", [148, 104, 174], [186, 170, 136], true);
  drawBuilding("denisovan_yurt", [166, 126, 188], [198, 182, 144], false);
  drawBuilding("denisovan_hall", [124, 86, 154], [148, 138, 126], false);
  drawBuilding("denisovan_workshop", [112, 92, 132], [102, 96, 108], true);

  // Denisovan Obsidian Spire (stepped highland watchtower with glowing obsidian crest)
  {
    const [ox, oy] = alloc("denisovan_spire");
    fillBox(ox, oy, 5, 22, 22, 7, 134, 124, 116);
    fillBox(ox, oy, 8, 15, 16, 8, 148, 108, 172);
    fillBox(ox, oy, 11, 8, 10, 8, 92, 74, 114);
    fillBox(ox, oy, 13, 2, 6, 7, 56, 46, 76);
    fillCircle(ox, oy, 16, 6, 3, 186, 142, 226);
    fillBox(ox, oy, 15, 5, 2, 2, 138, 240, 184);
    fillBox(ox, oy, 14, 23, 4, 6, 36, 26, 18);
  }

  // Flint Quarry / Camp extractors built directly on Flint outcrops
  const drawQuarry = (key: string, accent: [number, number, number]) => {
    const [ox, oy] = alloc(key);
    // Underlying flint rock base
    fillBox(ox, oy, 5, 16, 22, 12, 72, 76, 84);
    fillBox(ox, oy, 9, 11, 14, 9, 118, 126, 140);
    fillBox(ox, oy, 13, 13, 5, 5, 174, 188, 204);
    // Timber/bone A-frame & banner canopy over the outcrop
    fillBox(ox, oy, 4, 8, 3, 20, 122, 84, 46);
    fillBox(ox, oy, 25, 8, 3, 20, 122, 84, 46);
    fillBox(ox, oy, 3, 5, 26, 5, accent[0], accent[1], accent[2]);
    fillBox(ox, oy, 6, 3, 20, 3, accent[0], accent[1], accent[2]);
  };
  drawQuarry("sapiens_quarry", [215, 118, 52]);
  drawQuarry("neanderthal_quarry", [92, 138, 178]);
  drawQuarry("denisovan_quarry", [148, 108, 172]);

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

  constructor() {
    const data = generateAtlasPixels();
    this.width = data.width;
    this.height = data.height;
    this.regions = data.regions;

    const canvas = document.createElement("canvas");
    canvas.width = this.width;
    canvas.height = this.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Failed to initialize 2D context for SpriteAtlas");
    const img = new ImageData(data.rgba, this.width, this.height);
    ctx.putImageData(img, 0, 0);
    this.canvas = canvas;
  }

  getRegion(key: string): SpriteRegion | undefined {
    return this.regions.get(key);
  }
}
