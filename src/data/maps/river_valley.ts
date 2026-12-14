import type { MapDef, MapResourceSpawn, TerrainType } from "../schema.ts";

/**
 * Generates the symmetric 64x64 "River Valley" prehistoric skirmish map.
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
    [0, 0, 4, 4],
    [60, 60, 4, 4],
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

  // Symmetric forest bands (choppable timber tiles!)
  const paintForest = (x0: number, y0: number, w: number, h: number) => {
    for (let dy = 0; dy < h; dy++) {
      for (let dx = 0; dx < w; dx++) {
        const tx = x0 + dx;
        const ty = y0 + dy;
        const idx = ty * width + tx;
        if (terrain[idx] === "grass") {
          setTile(tx, ty, "forest");
        }
      }
    }
  };

  // Player 0 (top-left) nearby forests & flank wall
  paintForest(3, 14, 7, 5);
  paintForest(15, 3, 6, 5);
  paintForest(14, 18, 4, 5);

  // Player 1 (bottom-right) mirrored forests
  paintForest(54, 45, 7, 5);
  paintForest(43, 56, 6, 5);
  paintForest(46, 41, 4, 5);

  // Mid-map resource groves & contested forests
  paintForest(8, 32, 5, 6);
  paintForest(51, 26, 5, 6);

  // Dirt clearings around both starting bases
  const paintDirt = (cx: number, cy: number, r: number) => {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy <= r * r) {
          const tx = cx + dx;
          const ty = cy + dy;
          if (terrain[ty * width + tx] === "grass") {
            setTile(tx, ty, "dirt");
          }
        }
      }
    }
  };
  paintDirt(9, 9, 5);
  paintDirt(54, 54, 5);

  // Starting resources — Player 0 (top-left, hearth at 8,8)
  resources.push(
    { type: "food", tileX: 5, tileY: 8, amount: 450 },
    { type: "food", tileX: 5, tileY: 10, amount: 450 },
    { type: "food", tileX: 8, tileY: 5, amount: 450 },
    { type: "flint", tileX: 13, tileY: 7, amount: 500 },
    { type: "flint", tileX: 13, tileY: 9, amount: 500 },
  );

  // Starting resources — Player 1 (bottom-right, hearth at 53,53)
  resources.push(
    { type: "food", tileX: 58, tileY: 55, amount: 450 },
    { type: "food", tileX: 58, tileY: 53, amount: 450 },
    { type: "food", tileX: 55, tileY: 58, amount: 450 },
    { type: "flint", tileX: 50, tileY: 56, amount: 500 },
    { type: "flint", tileX: 50, tileY: 54, amount: 500 },
  );

  // Natural expansion clusters (symmetric)
  resources.push(
    // North-east expansion
    { type: "food", tileX: 28, tileY: 8, amount: 500 },
    { type: "food", tileX: 30, tileY: 8, amount: 500 },
    { type: "flint", tileX: 29, tileY: 11, amount: 700 },
    // South-west expansion
    { type: "food", tileX: 35, tileY: 55, amount: 500 },
    { type: "food", tileX: 33, tileY: 55, amount: 500 },
    { type: "flint", tileX: 34, tileY: 52, amount: 700 },
    // Contested center flint
    { type: "flint", tileX: 26, tileY: 28, amount: 900 },
    { type: "flint", tileX: 37, tileY: 35, amount: 900 },
  );

  return {
    id: "river_valley",
    name: "River Valley",
    width,
    height,
    terrain,
    forestTimberPerTile: 120,
    resources,
    starts: [
      { playerId: 0, tileX: 8, tileY: 8 },
      { playerId: 1, tileX: 53, tileY: 53 },
    ],
  };
}
