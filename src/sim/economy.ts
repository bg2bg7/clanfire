import type { World } from "./world.ts";
import {
  FULL_EFFICIENCY_PERMILLE,
  MIN_EFFICIENCY_PERMILLE,
  RAW_FLINT_EFFICIENCY_PERMILLE,
  SUBTILES_PER_TILE,
  distSub,
  tileToSubCenter,
  type BuildingEntity,
  type EntityId,
  type ResourceNode,
  type UnitEntity,
} from "./types.ts";

function findNearestDropOff(world: World, unit: UnitEntity): BuildingEntity | null {
  let best: BuildingEntity | null = null;
  let bestDist = Infinity;
  for (const b of world.buildings.values()) {
    if (b.owner !== unit.owner || !b.complete) continue;
    if (!world.getBuildingDef(b).isDropOff) continue;
    const c = world.getBuildingCenterSub(b);
    const d = distSub(unit.x, unit.y, c.x, c.y);
    if (d < bestDist) {
      bestDist = d;
      best = b;
    }
  }
  return best;
}

function countWorkersOnNode(world: World, nodeId: EntityId, excludeUnitId: EntityId): number {
  let count = 0;
  for (const u of world.units.values()) {
    if (u.id === excludeUnitId) continue;
    const o = u.orders[0];
    if (o?.kind === "gather" && o.resourceId === nodeId) {
      count++;
    }
  }
  return count;
}

/**
 * If a Food patch is already saturated (>= 2 workers), nudge arriving workers
 * to an adjacent less-crowded Food patch in the same mineral-line cluster.
 */
function findLessCrowdedFoodPatch(
  world: World,
  node: ResourceNode,
  unit: UnitEntity,
): ResourceNode | null {
  if (node.resourceType !== "food") return null;
  const currentWorkers = countWorkersOnNode(world, node.id, unit.id);
  if (currentWorkers < 2) return null;

  let best: ResourceNode | null = null;
  let bestWorkers = currentWorkers;
  let bestDist = Infinity;

  for (const r of world.resources.values()) {
    if (r.id === node.id || r.resourceType !== "food") continue;
    const dNode = distSub(node.x, node.y, r.x, r.y);
    if (dNode > 5 * SUBTILES_PER_TILE) continue;
    const w = countWorkersOnNode(world, r.id, unit.id);
    if (w < bestWorkers || (w === bestWorkers && dNode < bestDist)) {
      bestWorkers = w;
      bestDist = dNode;
      best = r;
    }
  }
  return best;
}

export function computeNodeEfficiencyPermille(node: ResourceNode): number {
  if (node.maxAmount <= 0) return MIN_EFFICIENCY_PERMILLE;
  const rem = Math.max(0, node.amount);
  return (
    MIN_EFFICIENCY_PERMILLE +
    Math.floor(((FULL_EFFICIENCY_PERMILLE - MIN_EFFICIENCY_PERMILLE) * rem) / node.maxAmount)
  );
}

export function getEffectiveNodeYieldPermille(
  world: World,
  node: ResourceNode,
  ownerId: number,
): number {
  const nodeEff = computeNodeEfficiencyPermille(node);
  const seasonMult = world.getSeasonState().season.multipliers[node.resourceType];

  let quarryMult = FULL_EFFICIENCY_PERMILLE;
  if (node.resourceType === "flint") {
    const quarry = node.quarryBuildingId ? world.buildings.get(node.quarryBuildingId) : undefined;
    const hasCompletedQuarry = !!quarry && quarry.complete && quarry.owner === ownerId;
    quarryMult = hasCompletedQuarry ? FULL_EFFICIENCY_PERMILLE : RAW_FLINT_EFFICIENCY_PERMILLE;
  }

  return Math.max(100, Math.floor((nodeEff * seasonMult * quarryMult) / 1_000_000));
}

/**
 * Handles worker economy orders: gather, gatherForest, returnResource, build, repair.
 * Returns true if the unit's current order was handled here.
 */
export function tickEconomyOrder(world: World, unit: UnitEntity): boolean {
  const order = unit.orders[0];
  if (!order) return false;

  const def = world.getUnitDef(unit);

  if (order.kind === "gather") {
    if (!def.isWorker) {
      unit.orders.shift();
      return true;
    }
    let node = world.resources.get(order.resourceId);
    if (!node) {
      unit.orders.shift();
      return true;
    }

    // Spread workers cleanly across StarCraft-style Food lines
    const spread = findLessCrowdedFoodPatch(world, node, unit);
    if (spread) {
      order.resourceId = spread.id;
      node = spread;
    }

    unit.lastGatherTarget = { kind: "node", resourceId: node.id };

    if (unit.carryingAmount >= def.carryCapacity) {
      const dropOff = findNearestDropOff(world, unit);
      if (dropOff) {
        unit.orders.unshift({ kind: "returnResource", dropOffId: dropOff.id });
      }
      return true;
    }

    const d = distSub(unit.x, unit.y, node.x, node.y);
    if (d > 1450) {
      world.moveUnitToward(unit, node.x, node.y, 1300);
      return true;
    }

    // Harvest every 4 ticks; node is permanent and decays efficiency down to 25% floor
    if (world.tick % 4 === 0) {
      if (unit.carryingType && unit.carryingType !== node.resourceType) {
        unit.carryingAmount = 0;
      }
      unit.carryingType = node.resourceType;
      const take = Math.min(def.gatherAmountPerTick, def.carryCapacity - unit.carryingAmount);
      if (node.amount > 0) {
        node.amount = Math.max(0, node.amount - take);
      }
      node.efficiencyPermille = computeNodeEfficiencyPermille(node);
      unit.carryingEffPermille = getEffectiveNodeYieldPermille(world, node, unit.owner);
      unit.carryingAmount += take;

      if (unit.carryingAmount >= def.carryCapacity) {
        const dropOff = findNearestDropOff(world, unit);
        if (dropOff) {
          unit.orders.unshift({ kind: "returnResource", dropOffId: dropOff.id });
        }
      }
    }
    return true;
  }

  if (order.kind === "gatherForest") {
    if (!def.isWorker) {
      unit.orders.shift();
      return true;
    }
    if (!world.map.isForest(order.tx, order.ty)) {
      const nextTree = world.map.findNearestForest(order.tx, order.ty, 10);
      if (nextTree) {
        order.tx = nextTree.tx;
        order.ty = nextTree.ty;
      } else {
        unit.orders.shift();
      }
      return true;
    }

    unit.lastGatherTarget = { kind: "forest", tx: order.tx, ty: order.ty };

    if (unit.carryingAmount >= def.carryCapacity) {
      const dropOff = findNearestDropOff(world, unit);
      if (dropOff) {
        unit.orders.unshift({ kind: "returnResource", dropOffId: dropOff.id });
      }
      return true;
    }

    const treeCenter = tileToSubCenter(order.tx, order.ty);
    const d = distSub(unit.x, unit.y, treeCenter.x, treeCenter.y);
    if (d > 1550) {
      world.moveUnitToward(unit, treeCenter.x, treeCenter.y, 1400);
      return true;
    }

    if (world.tick % 4 === 0) {
      if (unit.carryingType && unit.carryingType !== "timber") {
        unit.carryingAmount = 0;
      }
      unit.carryingType = "timber";
      const want = Math.min(def.gatherAmountPerTick, def.carryCapacity - unit.carryingAmount);
      const tileEff = world.map.getForestEfficiencyPermille(order.tx, order.ty);
      const seasonMult = world.getSeasonState().season.multipliers.timber;
      const taken = world.map.harvestForest(order.tx, order.ty, want);
      unit.carryingEffPermille = Math.max(100, Math.floor((tileEff * seasonMult) / 1000));
      unit.carryingAmount += taken;
      if (unit.carryingAmount >= def.carryCapacity) {
        const dropOff = findNearestDropOff(world, unit);
        if (dropOff) {
          unit.orders.unshift({ kind: "returnResource", dropOffId: dropOff.id });
        }
      }
    }
    return true;
  }

  if (order.kind === "returnResource") {
    let dropOff = world.buildings.get(order.dropOffId);
    if (!dropOff || !dropOff.complete) {
      dropOff = findNearestDropOff(world, unit) ?? undefined;
      if (!dropOff) {
        unit.orders.shift();
        return true;
      }
      order.dropOffId = dropOff.id;
    }

    const center = world.getBuildingCenterSub(dropOff);
    const reach =
      Math.floor((Math.max(dropOff.footprintW, dropOff.footprintH) * SUBTILES_PER_TILE) / 2) +
      1100;
    const d = distSub(unit.x, unit.y, center.x, center.y);
    if (d > reach) {
      world.moveUnitToward(unit, center.x, center.y, reach - 150);
      return true;
    }

    // Deposit resources scaled by node efficiency, quarry bonus, and active season
    const player = world.players.get(unit.owner);
    if (player && unit.carryingType && unit.carryingAmount > 0) {
      const deposited = Math.max(
        1,
        Math.floor((unit.carryingAmount * unit.carryingEffPermille + 500) / 1000),
      );
      player.resources[unit.carryingType] += deposited;
    }
    unit.carryingAmount = 0;
    unit.carryingEffPermille = FULL_EFFICIENCY_PERMILLE;
    unit.orders.shift();

    // If no next order, resume last gather target
    if (unit.orders.length === 0 && unit.lastGatherTarget) {
      if (unit.lastGatherTarget.kind === "node") {
        unit.orders.push({
          kind: "gather",
          resourceId: unit.lastGatherTarget.resourceId,
        });
      } else {
        unit.orders.push({
          kind: "gatherForest",
          tx: unit.lastGatherTarget.tx,
          ty: unit.lastGatherTarget.ty,
        });
      }
    }
    return true;
  }

  if (order.kind === "build") {
    const b = order.buildingId ? world.buildings.get(order.buildingId) : undefined;
    if (!b || b.complete) {
      const finished = unit.orders.shift();
      if (unit.orders.length === 0 && finished?.kind === "build" && finished.resumeOrder) {
        unit.orders.push(finished.resumeOrder);
      }
      return true;
    }
    const center = world.getBuildingCenterSub(b);
    const reach =
      Math.floor((Math.max(b.footprintW, b.footprintH) * SUBTILES_PER_TILE) / 2) + 1250;
    const d = distSub(unit.x, unit.y, center.x, center.y);
    if (d > reach) {
      world.moveUnitToward(unit, center.x, center.y, reach - 150);
      return true;
    }

    const completed = applyBuildWorkTick(world, b);
    if (completed) {
      const finished = unit.orders.shift();
      if (unit.orders.length === 0 && finished?.kind === "build" && finished.resumeOrder) {
        unit.orders.push(finished.resumeOrder);
      }
    }
    return true;
  }

  if (order.kind === "repair") {
    const b = world.buildings.get(order.buildingId);
    if (!b || (b.complete && b.hp >= b.maxHp)) {
      unit.orders.shift();
      return true;
    }
    const center = world.getBuildingCenterSub(b);
    const reach =
      Math.floor((Math.max(b.footprintW, b.footprintH) * SUBTILES_PER_TILE) / 2) + 1250;
    const d = distSub(unit.x, unit.y, center.x, center.y);
    if (d > reach) {
      world.moveUnitToward(unit, center.x, center.y, reach - 150);
      return true;
    }
    if (!b.complete) {
      const completed = applyBuildWorkTick(world, b);
      if (completed) {
        unit.orders.shift();
      }
      return true;
    }
    if (world.tick % 2 === 0) {
      b.hp = Math.min(b.maxHp, b.hp + 3);
    }
    return true;
  }

  return false;
}

/**
 * Extra cost multiplier (in percent) for each additional builder tick beyond the 1st builder.
 * 30% per extra tick yields:
 * - 1 builder:  1.0x speed, +0% extra cost
 * - 2 builders: 2.0x speed, +15% extra cost
 * - 3 builders: 3.0x speed, +20% extra cost
 * - 4 builders: 4.0x speed, +22.5% extra cost
 */
const EXTRA_BUILDER_COST_PCT = 30;

function applyBuildWorkTick(world: World, b: BuildingEntity): boolean {
  if (b.complete) return true;

  const isExtraBuilder = b.buildersThisTick > 0;
  if (isExtraBuilder) {
    const player = world.players.get(b.owner);
    if (!player) return false;
    const bDef = world.getBuildingDef(b);
    const denom = Math.max(1, b.buildTotal) * 100;

    const nextFoodAcc = b.extraCostFoodAcc + bDef.cost.food * EXTRA_BUILDER_COST_PCT;
    const nextTimberAcc = b.extraCostTimberAcc + bDef.cost.timber * EXTRA_BUILDER_COST_PCT;
    const nextFlintAcc = b.extraCostFlintAcc + bDef.cost.flint * EXTRA_BUILDER_COST_PCT;

    const foodDue = Math.floor(nextFoodAcc / denom);
    const timberDue = Math.floor(nextTimberAcc / denom);
    const flintDue = Math.floor(nextFlintAcc / denom);

    if (
      player.resources.food < foodDue ||
      player.resources.timber < timberDue ||
      player.resources.flint < flintDue
    ) {
      // Cannot afford extra power-build cost this tick; 1st builder still works for free
      return false;
    }

    player.resources.food -= foodDue;
    player.resources.timber -= timberDue;
    player.resources.flint -= flintDue;
    b.extraCostFoodAcc = nextFoodAcc - foodDue * denom;
    b.extraCostTimberAcc = nextTimberAcc - timberDue * denom;
    b.extraCostFlintAcc = nextFlintAcc - flintDue * denom;
  }

  b.buildersThisTick++;
  b.buildProgress++;
  const hpGain = Math.max(1, Math.ceil(b.maxHp / Math.max(1, b.buildTotal)));
  b.hp = Math.min(b.maxHp, b.hp + hpGain);

  if (b.buildProgress >= b.buildTotal) {
    b.complete = true;
    b.hp = b.maxHp;
    world.recomputeSupply();
    return true;
  }
  return false;
}
