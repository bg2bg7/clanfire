import type { GameMap } from "./map.ts";
import type { TilePos } from "./types.ts";

const DIRS: ReadonlyArray<readonly [number, number, number]> = [
  [1, 0, 1000],
  [-1, 0, 1000],
  [0, 1, 1000],
  [0, -1, 1000],
  [1, 1, 1414],
  [-1, 1, 1414],
  [1, -1, 1414],
  [-1, -1, 1414],
];

function octileHeuristic(ax: number, ay: number, bx: number, by: number): number {
  const dx = Math.abs(bx - ax);
  const dy = Math.abs(by - ay);
  const min = dx < dy ? dx : dy;
  const max = dx > dy ? dx : dy;
  return min * 1414 + (max - min) * 1000;
}

/**
 * Deterministic integer Grid A* pathfinder.
 * Prevents corner-cutting around diagonal obstacles.
 * Falls back to closest reachable tile if the exact goal is blocked or out of budget.
 */
export function findPath(
  map: GameMap,
  startTx: number,
  startTy: number,
  goalTx: number,
  goalTy: number,
  maxNodes = 900,
): TilePos[] {
  if (!map.inBounds(startTx, startTy) || !map.inBounds(goalTx, goalTy)) {
    return [];
  }
  if (startTx === goalTx && startTy === goalTy) {
    return [];
  }

  let targetTx = goalTx;
  let targetTy = goalTy;
  if (!map.isWalkable(targetTx, targetTy)) {
    const nearest = map.findNearestWalkable(targetTx, targetTy, 6);
    if (!nearest) return [];
    targetTx = nearest.tx;
    targetTy = nearest.ty;
    if (startTx === targetTx && startTy === targetTy) return [];
  }

  const w = map.width;
  const size = w * map.height;
  const gScore = new Int32Array(size).fill(0x3fffffff);
  const cameFrom = new Int32Array(size).fill(-1);
  const closed = new Uint8Array(size);

  const startIdx = startTy * w + startTx;
  const goalIdx = targetTy * w + targetTx;
  gScore[startIdx] = 0;

  // Binary min-heap storing [fScore, nodeIdx]
  const heapF: number[] = [octileHeuristic(startTx, startTy, targetTx, targetTy)];
  const heapN: number[] = [startIdx];

  const push = (f: number, n: number) => {
    let i = heapF.length;
    heapF.push(f);
    heapN.push(n);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heapF[p]! < f || (heapF[p]! === f && heapN[p]! <= n)) break;
      heapF[i] = heapF[p]!;
      heapN[i] = heapN[p]!;
      i = p;
    }
    heapF[i] = f;
    heapN[i] = n;
  };

  const pop = (): number => {
    const top = heapN[0]!;
    const lastF = heapF.pop()!;
    const lastN = heapN.pop()!;
    if (heapF.length > 0) {
      let i = 0;
      const len = heapF.length;
      while (true) {
        const l = (i << 1) + 1;
        const r = l + 1;
        let smallest = i;
        if (
          l < len &&
          (heapF[l]! < lastF || (heapF[l]! === lastF && heapN[l]! < lastN))
        ) {
          smallest = l;
        }
        const bestF = smallest === i ? lastF : heapF[smallest]!;
        const bestN = smallest === i ? lastN : heapN[smallest]!;
        if (
          r < len &&
          (heapF[r]! < bestF || (heapF[r]! === bestF && heapN[r]! < bestN))
        ) {
          smallest = r;
        }
        if (smallest === i) break;
        heapF[i] = heapF[smallest]!;
        heapN[i] = heapN[smallest]!;
        i = smallest;
      }
      heapF[i] = lastF;
      heapN[i] = lastN;
    }
    return top;
  };

  let bestClosestIdx = startIdx;
  let bestClosestH = octileHeuristic(startTx, startTy, targetTx, targetTy);
  let expanded = 0;

  while (heapN.length > 0 && expanded < maxNodes) {
    const current = pop();
    if (closed[current]) continue;
    closed[current] = 1;
    expanded++;

    if (current === goalIdx) {
      bestClosestIdx = goalIdx;
      break;
    }

    const cx = current % w;
    const cy = Math.floor(current / w);
    const curG = gScore[current]!;

    const curH = octileHeuristic(cx, cy, targetTx, targetTy);
    if (curH < bestClosestH) {
      bestClosestH = curH;
      bestClosestIdx = current;
    }

    for (let d = 0; d < DIRS.length; d++) {
      const [dx, dy, cost] = DIRS[d]!;
      const nx = cx + dx;
      const ny = cy + dy;
      if (!map.isWalkable(nx, ny)) continue;
      // Prevent diagonal corner cutting
      if (dx !== 0 && dy !== 0) {
        if (!map.isWalkable(cx + dx, cy) || !map.isWalkable(cx, cy + dy)) {
          continue;
        }
      }
      const nIdx = ny * w + nx;
      if (closed[nIdx]) continue;
      const tentativeG = curG + cost;
      if (tentativeG < gScore[nIdx]!) {
        cameFrom[nIdx] = current;
        gScore[nIdx] = tentativeG;
        const f = tentativeG + octileHeuristic(nx, ny, targetTx, targetTy);
        push(f, nIdx);
      }
    }
  }

  // Reconstruct path from bestClosestIdx
  const path: TilePos[] = [];
  let cur = bestClosestIdx;
  while (cur !== -1 && cur !== startIdx) {
    path.push({ tx: cur % w, ty: Math.floor(cur / w) });
    cur = cameFrom[cur]!;
  }
  path.reverse();
  return path;
}
