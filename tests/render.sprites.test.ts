import { describe, expect, test } from "bun:test";
import { generateAtlasPixels } from "../src/render/atlas.ts";
import { BUILDING_SPRITES } from "../src/render/buildingSprites.ts";
import {
  generateUnitAnimGrid,
  UNIT_ANIM_FRAMES,
  UNIT_SPRITES,
  unitFrameSpriteKey,
} from "../src/render/unitSprites.ts";

describe("Unit & Building Sprites, Animation Cycles, and Team-Color Atlas", () => {
  test("all 12 unit sprite grids and all 4 animation frames are strictly 32x32 and baked in atlas", () => {
    const atlas = generateAtlasPixels();
    expect(UNIT_SPRITES.length).toBe(12);
    for (const spec of UNIT_SPRITES) {
      expect(spec.grid.length).toBe(32);
      for (let y = 0; y < spec.grid.length; y++) {
        expect(spec.grid[y]!.length).toBe(32);
      }

      const idleJoined = spec.grid.join("\n");
      for (const frame of UNIT_ANIM_FRAMES) {
        const key = unitFrameSpriteKey(spec.key, frame);
        expect(atlas.regions.has(key)).toBe(true);
        const animGrid = generateUnitAnimGrid(spec.grid, frame);
        expect(animGrid.length).toBe(32);
        for (const row of animGrid) {
          expect(row.length).toBe(32);
        }
        if (frame !== "idle") {
          expect(animGrid.join("\n")).not.toBe(idleJoined);
        }
      }
    }
  });

  test("all 12 unit sprites have distinct silhouettes even without color", () => {
    const silhouettes = new Set<string>();
    for (const spec of UNIT_SPRITES) {
      // Collapse every opaque body/weapon pixel to '#' and transparent/shadow to '.'
      const mask = spec.grid
        .map((row) =>
          row
            .split("")
            .map((ch) => (ch === "." || ch === "z" ? "." : "#"))
            .join(""),
        )
        .join("\n");
      silhouettes.add(mask);
    }
    expect(silhouettes.size).toBe(UNIT_SPRITES.length);
  });

  test("all 18 building sprite grids are strictly 32x32 and baked in atlas", () => {
    const atlas = generateAtlasPixels();
    expect(BUILDING_SPRITES.length).toBe(18);
    const silhouettes = new Set<string>();
    for (const spec of BUILDING_SPRITES) {
      expect(atlas.regions.has(spec.key)).toBe(true);
      expect(spec.grid.length).toBe(32);
      for (let y = 0; y < spec.grid.length; y++) {
        expect(spec.grid[y]!.length).toBe(32);
      }
      const mask = spec.grid
        .map((row) =>
          row
            .split("")
            .map((ch) => (ch === "." || ch === "z" ? "." : "#"))
            .join(""),
        )
        .join("\n");
      silhouettes.add(mask);
    }
    expect(silhouettes.size).toBeGreaterThanOrEqual(16);
  });

  test("teamColor override re-tints team pixels on both units and buildings while preserving outlines", () => {
    const baseAtlas = generateAtlasPixels();
    const crimsonAtlas = generateAtlasPixels({ teamColor: [214, 64, 72] });

    const allKeys = [
      ...UNIT_SPRITES.map((s) => s.key),
      ...BUILDING_SPRITES.map((s) => s.key),
    ];

    for (const key of allKeys) {
      const reg = baseAtlas.regions.get(key);
      expect(reg).toBeDefined();
      if (!reg) continue;

      let changedPixels = 0;
      let preservedOutlinePixels = 0;
      for (let y = 0; y < reg.h; y++) {
        for (let x = 0; x < reg.w; x++) {
          const idx = ((reg.y + y) * baseAtlas.width + (reg.x + x)) * 4;
          const r1 = baseAtlas.rgba[idx]!;
          const g1 = baseAtlas.rgba[idx + 1]!;
          const b1 = baseAtlas.rgba[idx + 2]!;
          const a1 = baseAtlas.rgba[idx + 3]!;

          const r2 = crimsonAtlas.rgba[idx]!;
          const g2 = crimsonAtlas.rgba[idx + 1]!;
          const b2 = crimsonAtlas.rgba[idx + 2]!;
          const a2 = crimsonAtlas.rgba[idx + 3]!;

          expect(a2).toBe(a1);
          if (r1 !== r2 || g1 !== g2 || b1 !== b2) {
            changedPixels++;
          } else if (r1 === 28 && g1 === 22 && b1 === 20 && a1 === 255) {
            preservedOutlinePixels++;
          }
        }
      }
      expect(changedPixels).toBeGreaterThan(10);
      expect(preservedOutlinePixels).toBeGreaterThan(20);
    }
  });
});
