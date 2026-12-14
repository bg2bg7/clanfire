import { mkdir } from "node:fs/promises";
import { deflateSync } from "node:zlib";
import { generateAtlasPixels, type AtlasPixelData } from "../src/render/atlas.ts";

// ---------------------------------------------------------------------------
// Minimal pure-TypeScript RGBA PNG encoder (zero external dependencies)
// ---------------------------------------------------------------------------
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]!) & 0xff]! ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length, false);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  const crc = crc32(out.subarray(4, 8 + data.length));
  view.setUint32(8 + data.length, crc, false);
  return out;
}

function encodePNG(width: number, height: number, rgba: Uint8ClampedArray): Uint8Array {
  const stride = width * 4;
  const raw = new Uint8Array((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter type 0 (None)
    raw.set(rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  }
  const compressed = deflateSync(raw, { level: 9 });

  const ihdr = new Uint8Array(13);
  const iv = new DataView(ihdr.buffer);
  iv.setUint32(0, width, false);
  iv.setUint32(4, height, false);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const cIHDR = makeChunk("IHDR", ihdr);
  const cIDAT = makeChunk("IDAT", new Uint8Array(compressed));
  const cIEND = makeChunk("IEND", new Uint8Array(0));

  const out = new Uint8Array(sig.length + cIHDR.length + cIDAT.length + cIEND.length);
  let off = 0;
  for (const part of [sig, cIHDR, cIDAT, cIEND]) {
    out.set(part, off);
    off += part.length;
  }
  return out;
}

// ---------------------------------------------------------------------------
// PixelBuffer drawing primitives (same style as src/render/atlas.ts)
// ---------------------------------------------------------------------------
type RGB = readonly [number, number, number];

class PixelBuffer {
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8ClampedArray;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.rgba = new Uint8ClampedArray(width * height * 4);
  }

  setPx(x: number, y: number, r: number, g: number, b: number, a = 255): void {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || iy < 0 || ix >= this.width || iy >= this.height) return;
    const i = (iy * this.width + ix) * 4;
    if (a >= 255 || this.rgba[i + 3] === 0) {
      this.rgba[i] = r;
      this.rgba[i + 1] = g;
      this.rgba[i + 2] = b;
      this.rgba[i + 3] = a;
      return;
    }
    const alpha = a / 255;
    const inv = 1 - alpha;
    this.rgba[i] = Math.round(r * alpha + this.rgba[i]! * inv);
    this.rgba[i + 1] = Math.round(g * alpha + this.rgba[i + 1]! * inv);
    this.rgba[i + 2] = Math.round(b * alpha + this.rgba[i + 2]! * inv);
    this.rgba[i + 3] = Math.min(255, Math.round(a + this.rgba[i + 3]! * inv));
  }

  fillBox(x0: number, y0: number, w: number, h: number, c: RGB, a = 255): void {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        this.setPx(x0 + dx, y0 + dy, c[0], c[1], c[2], a);
      }
    }
  }

  strokeBox(x0: number, y0: number, w: number, h: number, c: RGB, a = 255): void {
    for (let dx = 0; dx < w; dx++) {
      this.setPx(x0 + dx, y0, c[0], c[1], c[2], a);
      this.setPx(x0 + dx, y0 + h - 1, c[0], c[1], c[2], a);
    }
    for (let dy = 0; dy < h; dy++) {
      this.setPx(x0, y0 + dy, c[0], c[1], c[2], a);
      this.setPx(x0 + w - 1, y0 + dy, c[0], c[1], c[2], a);
    }
  }

  fillCircle(cx: number, cy: number, rad: number, c: RGB, a = 255): void {
    for (let dy = -rad; dy <= rad; dy++) {
      for (let dx = -rad; dx <= rad; dx++) {
        if (dx * dx + dy * dy <= rad * rad) {
          this.setPx(cx + dx, cy + dy, c[0], c[1], c[2], a);
        }
      }
    }
  }

  blitSprite(atlas: AtlasPixelData, key: string, dx: number, dy: number, scale = 1): void {
    const reg = atlas.regions.get(key);
    if (!reg) throw new Error(`Missing atlas sprite: ${key}`);
    for (let sy = 0; sy < reg.h; sy++) {
      for (let sx = 0; sx < reg.w; sx++) {
        const si = ((reg.y + sy) * atlas.width + (reg.x + sx)) * 4;
        const a = atlas.rgba[si + 3]!;
        if (a === 0) continue;
        const r = atlas.rgba[si]!;
        const g = atlas.rgba[si + 1]!;
        const b = atlas.rgba[si + 2]!;
        for (let py = 0; py < scale; py++) {
          for (let px = 0; px < scale; px++) {
            this.setPx(dx + sx * scale + px, dy + sy * scale + py, r, g, b, a);
          }
        }
      }
    }
  }

  upscaleNearest(factor: number): PixelBuffer {
    const out = new PixelBuffer(this.width * factor, this.height * factor);
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const si = (y * this.width + x) * 4;
        const r = this.rgba[si]!;
        const g = this.rgba[si + 1]!;
        const b = this.rgba[si + 2]!;
        const a = this.rgba[si + 3]!;
        for (let py = 0; py < factor; py++) {
          for (let px = 0; px < factor; px++) {
            out.setPx(x * factor + px, y * factor + py, r, g, b, a);
          }
        }
      }
    }
    return out;
  }

  toPNG(): Uint8Array {
    return encodePNG(this.width, this.height, this.rgba);
  }
}

// ---------------------------------------------------------------------------
// Compact 3x5 pixel bitmap font for clean pixel-art labels
// ---------------------------------------------------------------------------
const FONT_3X5: Record<string, string[]> = {
  A: [".#.", "#.#", "###", "#.#", "#.#"],
  B: ["##.", "#.#", "##.", "#.#", "##."],
  C: [".##", "#..", "#..", "#..", ".##"],
  D: ["##.", "#.#", "#.#", "#.#", "##."],
  E: ["###", "#..", "##.", "#..", "###"],
  F: ["###", "#..", "##.", "#..", "#.."],
  G: [".##", "#..", "#.#", "#.#", ".##"],
  H: ["#.#", "#.#", "###", "#.#", "#.#"],
  I: ["###", ".#.", ".#.", ".#.", "###"],
  J: ["..#", "..#", "..#", "#.#", ".#."],
  K: ["#.#", "#.#", "##.", "#.#", "#.#"],
  L: ["#..", "#..", "#..", "#..", "###"],
  M: ["#.#", "###", "###", "#.#", "#.#"],
  N: ["##.", "#.#", "#.#", "#.#", "#.#"],
  O: [".#.", "#.#", "#.#", "#.#", ".#."],
  P: ["##.", "#.#", "##.", "#..", "#.."],
  Q: [".#.", "#.#", "#.#", ".##", "..#"],
  R: ["##.", "#.#", "##.", "#.#", "#.#"],
  S: [".##", "#..", ".#.", "..#", "##."],
  T: ["###", ".#.", ".#.", ".#.", ".#."],
  U: ["#.#", "#.#", "#.#", "#.#", "###"],
  V: ["#.#", "#.#", "#.#", "#.#", ".#."],
  W: ["#.#", "#.#", "###", "###", "#.#"],
  X: ["#.#", "#.#", ".#.", "#.#", "#.#"],
  Y: ["#.#", "#.#", ".#.", ".#.", ".#."],
  Z: ["###", "..#", ".#.", "#..", "###"],
  "-": ["...", "...", "###", "...", "..."],
  " ": ["...", "...", "...", "...", "..."],
  "/": ["..#", "..#", ".#.", "#..", "#.."],
  ":": ["...", ".#.", "...", ".#.", "..."],
  "%": ["#.#", "..#", ".#.", "#..", "#.#"],
  "&": [".#.", "#.#", ".#.", "#.#", ".##"],
  "0": ["###", "#.#", "#.#", "#.#", "###"],
  "1": [".#.", "##.", ".#.", ".#.", "###"],
  "2": ["##.", "..#", ".#.", "#..", "###"],
  "3": ["##.", "..#", ".#.", "..#", "##."],
  "4": ["#.#", "#.#", "###", "..#", "..#"],
  "5": ["###", "#..", "##.", "..#", "##."],
  "6": [".##", "#..", "###", "#.#", "###"],
  "7": ["###", "..#", ".#.", ".#.", ".#."],
  "8": ["###", "#.#", "###", "#.#", "###"],
  "9": ["###", "#.#", "###", "..#", "##."],
};

function drawPixelText(
  buf: PixelBuffer,
  text: string,
  cx: number,
  y: number,
  color: RGB,
  scale = 1,
  shadow?: RGB,
): void {
  const upper = text.toUpperCase();
  const charW = 4 * scale;
  const totalW = upper.length * charW - scale;
  const startX = Math.floor(cx - totalW / 2);

  for (let i = 0; i < upper.length; i++) {
    const glyph = FONT_3X5[upper[i]!] ?? FONT_3X5[" "]!;
    const gx = startX + i * charW;
    for (let row = 0; row < 5; row++) {
      const line = glyph[row]!;
      for (let col = 0; col < 3; col++) {
        if (line[col] !== "#") continue;
        if (shadow) {
          buf.fillBox(gx + col * scale + scale, y + row * scale + scale, scale, scale, shadow);
        }
        buf.fillBox(gx + col * scale, y + row * scale, scale, scale, color);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Carved prehistoric 7x11 block glyphs for the CLANFIRE logo
// ---------------------------------------------------------------------------
const LOGO_FONT: Record<string, string[]> = {
  C: [
    "..#####",
    ".######",
    "###...#",
    "##.....",
    "##.....",
    "##.....",
    "##.....",
    "##.....",
    "###...#",
    ".######",
    "..#####",
  ],
  L: [
    "##.....",
    "##.....",
    "##.....",
    "##.....",
    "##.....",
    "##.....",
    "##.....",
    "##.....",
    "##....#",
    "#######",
    "#######",
  ],
  A: [
    "..###..",
    ".#####.",
    "##...##",
    "##...##",
    "##...##",
    "#######",
    "#######",
    "##...##",
    "##...##",
    "##...##",
    "##...##",
  ],
  N: [
    "##...##",
    "###..##",
    "####.##",
    "#######",
    "##.####",
    "##..###",
    "##...##",
    "##...##",
    "##...##",
    "##...##",
    "##...##",
  ],
  F: [
    "#######",
    "#######",
    "##.....",
    "##.....",
    "######.",
    "######.",
    "##.....",
    "##.....",
    "##.....",
    "##.....",
    "##.....",
  ],
  I: [
    ".#####.",
    ".#####.",
    "...##..",
    "...##..",
    "...##..",
    "...##..",
    "...##..",
    "...##..",
    "...##..",
    ".#####.",
    ".#####.",
  ],
  R: [
    "######.",
    "#######",
    "##...##",
    "##...##",
    "######.",
    "#####..",
    "##.##..",
    "##..##.",
    "##...##",
    "##...##",
    "##...##",
  ],
  E: [
    "#######",
    "#######",
    "##.....",
    "##.....",
    "######.",
    "######.",
    "##.....",
    "##.....",
    "##.....",
    "#######",
    "#######",
  ],
};

function drawCampfire(buf: PixelBuffer, cx: number, cy: number): void {
  // Logs
  buf.fillBox(cx - 6, cy + 3, 13, 3, [96, 62, 34]);
  buf.fillBox(cx - 4, cy + 4, 9, 2, [74, 46, 24]);
  // Stones around hearth
  buf.fillBox(cx - 8, cy + 4, 3, 3, [104, 102, 98]);
  buf.fillBox(cx + 6, cy + 4, 3, 3, [104, 102, 98]);
  buf.fillBox(cx - 2, cy + 5, 5, 2, [120, 116, 110]);
  // Outer red-orange flame
  buf.fillCircle(cx, cy + 1, 5, [216, 74, 32]);
  buf.fillCircle(cx, cy - 2, 4, [238, 114, 36]);
  buf.fillBox(cx - 2, cy - 7, 5, 4, [238, 114, 36]);
  buf.fillBox(cx - 1, cy - 9, 3, 3, [248, 152, 42]);
  // Inner gold-white core
  buf.fillCircle(cx, cy + 1, 3, [252, 186, 56]);
  buf.fillBox(cx - 1, cy - 4, 3, 4, [255, 224, 118]);
  buf.setPx(cx, cy - 11, 255, 214, 88);
  buf.setPx(cx - 3, cy - 8, 248, 138, 42);
  buf.setPx(cx + 3, cy - 6, 248, 138, 42);
}

function generateLogo(atlas: AtlasPixelData): PixelBuffer {
  const w = 236;
  const h = 76;
  const buf = new PixelBuffer(w, h);

  // Dark basalt cave-wall background with subtle procedural stone texture
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const hash = ((x * 73856093) ^ (y * 19349663)) & 31;
      const base = hash === 0 ? 30 : hash === 1 ? 20 : 24;
      // Subtle radial hearth firelight glow from center
      const dx = (x - w / 2) / 1.8;
      const dy = y - h * 0.48;
      const d = Math.sqrt(dx * dx + dy * dy);
      const glow = Math.max(0, 1 - d / 62);
      const r = Math.min(255, Math.round(base + 4 + glow * 44));
      const g = Math.min(255, Math.round(base + glow * 20));
      const b = Math.min(255, Math.round(base - 3 + glow * 6));
      buf.setPx(x, y, r, g, b, 255);
    }
  }

  // Carved stone double frame
  buf.strokeBox(0, 0, w, h, [118, 96, 68]);
  buf.strokeBox(1, 1, w - 2, h - 2, [74, 58, 42]);
  buf.strokeBox(3, 3, w - 6, h - 6, [154, 124, 82]);
  // Corner flint studs
  for (const [sx, sy] of [
    [4, 4],
    [w - 8, 4],
    [4, h - 8],
    [w - 8, h - 8],
  ] as const) {
    buf.fillBox(sx, sy, 4, 4, [186, 152, 98]);
    buf.fillBox(sx + 1, sy + 1, 2, 2, [240, 206, 128]);
  }

  // Ground strip at bottom for clan silhouettes
  buf.fillBox(4, h - 12, w - 8, 8, [54, 44, 32]);
  buf.fillBox(4, h - 13, w - 8, 1, [94, 78, 56]);

  // Left clan motif: Sapiens Fire-Bearer + Spear-Runner + Campfire
  buf.blitSprite(atlas, "sapiens_spear_runner", 8, 34, 1);
  buf.blitSprite(atlas, "sapiens_fire_bearer", 27, 36, 1);
  drawCampfire(buf, 54, 57);

  // Right clan motif: Neanderthal Spearman + Club-Breaker + Campfire
  drawCampfire(buf, w - 55, 57);
  buf.blitSprite(atlas, "neanderthal_spearman", w - 58, 36, 1);
  buf.blitSprite(atlas, "neanderthal_club_breaker", w - 40, 34, 1);

  // Stylized crossed bone/spear accent line above title
  buf.fillBox(62, 10, w - 124, 1, [142, 112, 74]);
  buf.fillBox(w / 2 - 4, 9, 8, 3, [232, 134, 48]);
  buf.fillBox(w / 2 - 2, 8, 4, 5, [252, 204, 88]);

  // Draw bold carved-stone + ember-lit "CLANFIRE" wordmark (scale 2x on logical grid)
  const word = "CLANFIRE";
  const letterW = 7;
  const letterH = 11;
  const scale = 2;
  const gap = 2;
  const totalW = word.length * (letterW * scale + gap) - gap;
  const startX = Math.floor((w - totalW) / 2);
  const startY = 17;

  // Flickering pixel embers rising above "FIRE"
  const emberCols = [126, 134, 144, 152, 162, 170, 178];
  for (let i = 0; i < emberCols.length; i++) {
    const ex = emberCols[i]!;
    const ey = 12 + (i % 3);
    buf.fillBox(ex, ey, 2, 2, [242, 112, 36]);
    buf.setPx(ex, ey - 2, 255, 204, 74);
  }

  for (let idx = 0; idx < word.length; idx++) {
    const ch = word[idx]!;
    const glyph = LOGO_FONT[ch]!;
    const lx = startX + idx * (letterW * scale + gap);
    const isFirePart = idx >= 4; // "FIRE" glows hotter than stone-carved "CLAN"

    for (let gy = 0; gy < letterH; gy++) {
      const row = glyph[gy]!;
      for (let gx = 0; gx < letterW; gx++) {
        if (row[gx] !== "#") continue;
        const px = lx + gx * scale;
        const py = startY + gy * scale;

        // Deep charcoal/obsidian drop shadow
        buf.fillBox(px + 2, py + 2, scale, scale, [12, 9, 8]);
        // Dark outline edge
        buf.fillBox(px + 1, py + 1, scale, scale, [48, 28, 18]);

        // Vertical gradient color (bone/stone for CLAN, ember/gold for FIRE)
        let color: RGB;
        if (!isFirePart) {
          if (gy <= 2) color = [244, 224, 176]; // sunlit bone/ivory bevel
          else if (gy <= 6) color = [212, 176, 124]; // carved sandstone/ochre
          else color = [166, 124, 78]; // shaded stone base
        } else {
          if (gy <= 2) color = [255, 232, 124]; // bright flame tip
          else if (gy <= 5) color = [250, 162, 52]; // golden ember
          else if (gy <= 8) color = [228, 96, 38]; // hot ochre fire
          else color = [176, 52, 28]; // deep coal base
        }
        buf.fillBox(px, py, scale, scale, color);
      }
    }
  }

  // Crisp pixel-art subtitle underneath
  drawPixelText(buf, "PREHISTORIC HOMINID RTS", w / 2, 47, [236, 214, 164], 1, [16, 12, 10]);
  drawPixelText(buf, "100% PROCEDURAL PIXEL ART", w / 2, 56, [172, 152, 120], 1, [14, 11, 9]);

  return buf.upscaleNearest(3);
}

interface ShowcaseItem {
  key: string;
  label: string;
}

function generateShowcase(
  atlas: AtlasPixelData,
  title: string,
  accent: RGB,
  items: ShowcaseItem[],
): PixelBuffer {
  const cardW = 42;
  const cardH = 46;
  const gap = 6;
  const padX = 10;
  const headerH = 18;
  const padBottom = 10;

  const w = padX * 2 + items.length * cardW + (items.length - 1) * gap;
  const h = headerH + cardH + padBottom;
  const buf = new PixelBuffer(w, h);

  // Dark obsidian stone panel
  buf.fillBox(0, 0, w, h, [22, 19, 16]);
  buf.strokeBox(0, 0, w, h, accent);
  buf.strokeBox(1, 1, w - 2, h - 2, [58, 48, 38]);

  // Header strip
  buf.fillBox(2, 2, w - 4, headerH - 4, [32, 27, 22]);
  buf.fillBox(2, headerH - 2, w - 4, 1, [74, 62, 48]);
  drawPixelText(buf, title, w / 2, 6, accent, 1, [14, 11, 9]);

  // Cards with sprites directly from generateAtlasPixels()
  for (let i = 0; i < items.length; i++) {
    const item = items[i]!;
    const cx = padX + i * (cardW + gap);
    const cy = headerH + 2;

    buf.fillBox(cx, cy, cardW, cardH, [34, 30, 26]);
    buf.strokeBox(cx, cy, cardW, cardH, [78, 66, 52]);
    // Grass backdrop behind non-terrain sprites so hominids/buildings pop like in-game
    if (!item.key.startsWith("tile_")) {
      buf.fillBox(cx + 5, cy + 3, 32, 32, [68, 102, 52]);
    }
    buf.blitSprite(atlas, item.key, cx + 5, cy + 3, 1);
    drawPixelText(buf, item.label, cx + cardW / 2, cy + 38, [238, 222, 186], 1, [16, 13, 10]);
  }

  return buf.upscaleNearest(2);
}

function generateSingleIcon(atlas: AtlasPixelData, key: string, scale = 2): PixelBuffer {
  const buf = new PixelBuffer(32, 32);
  if (!key.startsWith("tile_")) {
    buf.fillBox(0, 0, 32, 32, [68, 102, 52]);
  }
  buf.blitSprite(atlas, key, 0, 0, 1);
  buf.strokeBox(0, 0, 32, 32, [96, 80, 58]);
  return buf.upscaleNearest(scale);
}

async function main() {
  await mkdir("docs/assets/icons", { recursive: true });
  const atlas = generateAtlasPixels();

  // 1. Hero CLANFIRE logo
  const logo = generateLogo(atlas);
  await Bun.write("docs/assets/clanfire-logo.png", logo.toPNG());

  // 2. Homo sapiens showcase
  const sapiens = generateShowcase(atlas, "HOMO SAPIENS - THE PAINTED CLANS", [235, 142, 62], [
    { key: "sapiens_forager", label: "FORAGER" },
    { key: "sapiens_spear_runner", label: "SPEAR" },
    { key: "sapiens_atlatl", label: "ATLATL" },
    { key: "sapiens_fire_bearer", label: "FIREBR" },
    { key: "sapiens_hearth", label: "HEARTH" },
    { key: "sapiens_tent", label: "TENT" },
    { key: "sapiens_lodge", label: "LODGE" },
    { key: "sapiens_knapping_pit", label: "KNAP" },
    { key: "sapiens_totem_mound", label: "TOTEM" },
  ]);
  await Bun.write("docs/assets/sapiens-showcase.png", sapiens.toPNG());

  // 3. Homo neanderthalensis showcase
  const neanderthal = generateShowcase(
    atlas,
    "HOMO NEANDERTHALENSIS - THE RIDGE KIN",
    [122, 168, 208],
    [
      { key: "neanderthal_gatherer", label: "GATHER" },
      { key: "neanderthal_club_breaker", label: "CLUB" },
      { key: "neanderthal_spearman", label: "SPEAR" },
      { key: "neanderthal_tracker", label: "TRACKER" },
      { key: "neanderthal_hearth", label: "HEARTH" },
      { key: "neanderthal_lodge", label: "LODGE" },
      { key: "neanderthal_pit", label: "TRIALS" },
      { key: "neanderthal_forge", label: "FORGE" },
      { key: "neanderthal_cairn", label: "CAIRN" },
    ],
  );
  await Bun.write("docs/assets/neanderthal-showcase.png", neanderthal.toPNG());

  // 4. Denisovans showcase
  const denisovan = generateShowcase(
    atlas,
    "DENISOVANS - THE HIGHLAND CRAFTERS",
    [176, 134, 206],
    [
      { key: "denisovan_artisan", label: "ARTISAN" },
      { key: "denisovan_blade_warden", label: "WARDEN" },
      { key: "denisovan_sling_caster", label: "SLING" },
      { key: "denisovan_bone_mystic", label: "MYSTIC" },
      { key: "denisovan_hearth", label: "HEARTH" },
      { key: "denisovan_yurt", label: "SHELTER" },
      { key: "denisovan_hall", label: "HALL" },
      { key: "denisovan_workshop", label: "WORKSHP" },
      { key: "denisovan_spire", label: "SPIRE" },
    ],
  );
  await Bun.write("docs/assets/denisovan-showcase.png", denisovan.toPNG());

  // 5. Resources & Terrain showcase
  const resources = generateShowcase(atlas, "RESOURCES & TERRAIN", [238, 206, 118], [
    { key: "res_food", label: "FOOD" },
    { key: "tile_forest", label: "TIMBER" },
    { key: "tile_cleared", label: "CLEARED" },
    { key: "res_flint", label: "FLINT" },
    { key: "tile_grass", label: "GRASS" },
    { key: "tile_dirt", label: "DIRT" },
    { key: "tile_shallow", label: "FORD" },
    { key: "tile_water", label: "WATER" },
    { key: "tile_rock", label: "ROCK" },
  ]);
  await Bun.write("docs/assets/resources-showcase.png", resources.toPNG());

  // 6. Individual crisp 64x64 icons for inline README tables
  const iconKeys = [
    "res_food",
    "tile_forest",
    "res_flint",
    "sapiens_hearth",
    "sapiens_fire_bearer",
    "neanderthal_hearth",
    "neanderthal_cairn",
    "denisovan_hearth",
    "denisovan_spire",
  ];
  for (const key of iconKeys) {
    const icon = generateSingleIcon(atlas, key, 2);
    await Bun.write(`docs/assets/icons/${key}.png`, icon.toPNG());
  }

  console.log("Generated programmatic pixel-art README assets in docs/assets/");
}

await main();
