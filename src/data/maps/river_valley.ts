import type { MapDef, MapResourceSpawn, TerrainType } from "../schema.ts";

/**
 * Generates the symmetric 64x64 "River Valley" prehistoric skirmish map.
 * - Permanent deep "forest" ridges act like natural barriers alongside the river.
 * - Clearable thin "brush" bands open flanking paths when chopped.
 * - StarCraft-style bases: 6-7 Food patch crescents + 1-2 Flint outcrops per base.
 * Purely deterministic — no Math.random().
 */
export function createRiverValleyMap(): MapDef {
  const width = 64;
  const height = 64;
  const terrain: TerrainType[] = new Array<TerrainType>(width * height).fill("grass");
  const resources: MapResourceSpawn[] = [];

  const setTile = (x: number, y: number, t: TerrainType) => {
    if (x >= 0 && y >= 0 && x < width && y < height) {
      terrain[y * width + x] = t;
    }
  };

  // Diagonal river running from top-right to bottom-left with 3 shallow fords
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const diag = x + y - 63;
      if (Math.abs(diag) <= 2) {
        const isFord =
          (x >= 14 && x <= 18) ||
          (x >= 29 && x <= 34) ||
          (x >= 45 && x <= 49);
        setTile(x, y, isFord ? "shallow" : "water");
      }
    }
  }

  // Rocky ridge edges along corners for tactical chokepoints
  const rockPatches: Array<[number, number, number, number]> = [
    [0, 0, 3, 3],
    [61, 61, 3, 3],
    [22, 18, 3, 2],
    [39, 44, 3, 2],
  ];
  for (const [rx, ry, rw, rh] of rockPatches) {
    for (let dy = 0; dy < rh; dy++) {
      for (let dx = 0; dx < rw; dx++) {
        setTile(rx + dx, ry + dy, "rock");
      }
    }
  }

  const paintRect = (x0: number, y0: number, w: number, h: number, t: TerrainType) => {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        const tx = x0 + dx;
        const ty = y0 + dy;
        const idx = ty * width + tx;
        if (terrain[idx] === "grass") {
          setTile(tx, ty, t);
        }
      }
    }
  };

  // Permanent deep forest barriers (acting like rivers/ridges, harvestable for timber)
  // Player 0 side
  paintRect(2, 16, 8, 5, "forest");
  paintRect(16, 2, 6, 6, "forest");
  paintRect(15, 19, 5, 5, "forest");
  paintRect(2, 34, 6, 6, "forest");

  // Player 1 mirrored deep forests
  paintRect(54, 43, 8, 5, "forest");
  paintRect(42, 56, 6, 6, "forest");
  paintRect(44, 40, 5, 5, "forest");
  paintRect(56, 24, 6, 6, "forest");

  // Clearable thin "brush" bands (choppable flank routes & shortcuts!)
  // Player 0 brush edges & flank path
  paintRect(10, 16, 2, 4, "brush");
  paintRect(16, 8, 2, 3, "brush");
  paintRect(8, 34, 2, 4, "brush");
  // Player 1 mirrored brush edges
  paintRect(52, 44, 2, 4, "brush");
  paintRect(46, 53, 2, 3, "brush");
  paintRect(54, 26, 2, 4, "brush");

  // Dirt clearings around both starting bases and natural expansions
  const paintDirt = (cx: number, cy: number, r: number) => {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy <= r * r) {
          const tx = cx + dx;
          const ty = cy + dy;
          if (tx >= 0 && ty >= 0 && tx < width && ty < height && terrain[ty * width + tx] === "grass") {
            setTile(tx, ty, "dirt");
          }
        }
      }
    }
  };
  paintDirt(9, 9, 5);
  paintDirt(54, 54, 5);
  paintDirt(29, 9, 3);
  paintDirt(34, 54, 3);

  const mirrorPos = (x: number, y: number): [number, number] => [width - 1 - x, height - 1 - y];

  const addSymmetricNode = (
    type: "food" | "flint",
    tx: number,
    ty: number,
    amount: number,
  ) => {
    resources.push({ type, tileX: tx, tileY: ty, amount });
    const [mx, my] = mirrorPos(tx, ty);
    resources.push({ type, tileX: mx, tileY: my, amount });
  };

  // Main Base — 7-patch StarCraft-style Food crescent + 2 Flint outcrops (P0 & mirrored P1)
  const mainFood: Array<[number, number]> = [
    [4, 10],
    [4, 8],
    [4, 6],
    [5, 5],
    [7, 4],
    [9, 4],
    [11, 4],
  ];
  for (const [fx, fy] of mainFood) {
    addSymmetricNode("food", fx, fy, 450);
  }
  addSymmetricNode("flint", 13, 6, 500);
  addSymmetricNode("flint", 13, 8, 500);

  // Natural Expansion (NE for P0, SW for P1) — 6-patch Food crescent + 2 Flint outcrops
  const natFood: Array<[number, number]> = [
    [25, 6],
    [27, 5],
    [29, 5],
    [31, 5],
    [33, 6],
    [34, 8],
  ];
  for (const [fx, fy] of natFood) {
    addSymmetricNode("food", fx, fy, 500);
  }
  addSymmetricNode("flint", 27, 11, 650);
  addSymmetricNode("flint", 31, 11, 650);

  // Third Expansion (W for P0, E for P1) — 6-patch Food crescent + 1 Flint outcrop
  const thirdFood: Array<[number, number]> = [
    [5, 24],
    [5, 26],
    [5, 28],
    [6, 30],
    [8, 31],
    [10, 31],
  ];
  for (const [fx, fy] of thirdFood) {
    addSymmetricNode("food", fx, fy, 500);
  }
  addSymmetricNode("flint", 11, 26, 700);

  // Contested center Flint outcrops near the main ford
  addSymmetricNode("flint", 26, 28, 850);

  return {
    id: "river_valley",
    name: "River Valley",
    width,
    height,
    terrain,
    forestTimberPerTile: 160,
    brushTimberPerTile: 80,
    resources,
    starts: [
      { playerId: 0, tileX: 8, tileY: 8 },
      { playerId: 1, tileX: 53, tileY: 53 },
    ],
  };
}
