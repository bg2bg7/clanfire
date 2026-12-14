import type { World } from "./world.ts";
import {
  SUBTILES_PER_TILE,
  distSub,
  tileToSubCenter,
  type BuildingEntity,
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

function findNearestResourceNode(
  world: World,
  x: number,
  y: number,
  resourceType: "food" | "timber" | "flint",
): ResourceNode | null {
  let best: ResourceNode | null = null;
  let bestDist = Infinity;
  for (const r of world.resources.values()) {
    if (r.resourceType !== resourceType || r.amount <= 0) continue;
    const d = distSub(x, y, r.x, r.y);
    if (d < bestDist) {
      bestDist = d;
      best = r;
    }
  }
  return best;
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
    const node = world.resources.get(order.resourceId);
    if (!node || node.amount <= 0) {
      // Auto-seek another nearby node of the same type if possible
      const fallbackType = unit.carryingType ?? "food";
      const nextNode = findNearestResourceNode(world, unit.x, unit.y, fallbackType);
      if (nextNode && distSub(unit.x, unit.y, nextNode.x, nextNode.y) <= 12 * SUBTILES_PER_TILE) {
        order.resourceId = nextNode.id;
      } else {
        unit.orders.shift();
      }
      return true;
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

    // Harvest every 4 ticks
    if (world.tick % 4 === 0) {
      if (unit.carryingType && unit.carryingType !== node.resourceType) {
        unit.carryingAmount = 0;
      }
      unit.carryingType = node.resourceType;
      const take = Math.min(
        def.gatherAmountPerTick,
        def.carryCapacity - unit.carryingAmount,
        node.amount,
      );
      node.amount -= take;
      unit.carryingAmount += take;
      if (node.amount <= 0) {
        world.removeResource(node.id);
      }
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
      const taken = world.map.harvestForest(order.tx, order.ty, want);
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

    // Deposit resources
    const player = world.players.get(unit.owner);
    if (player && unit.carryingType && unit.carryingAmount > 0) {
      player.resources[unit.carryingType] += unit.carryingAmount;
    }
    unit.carryingAmount = 0;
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
    if (!b) {
      unit.orders.shift();
      return true;
    }
    if (b.complete) {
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

    b.buildProgress++;
    const hpGain = Math.max(1, Math.ceil(b.maxHp / b.buildTotal));
    b.hp = Math.min(b.maxHp, b.hp + hpGain);
    if (b.buildProgress >= b.buildTotal) {
      b.complete = true;
      b.hp = b.maxHp;
      world.recomputeSupply();
      unit.orders.shift();
    }
    return true;
  }

  if (order.kind === "repair") {
    const b = world.buildings.get(order.buildingId);
    if (!b || b.hp >= b.maxHp) {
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
    if (world.tick % 2 === 0) {
      b.hp = Math.min(b.maxHp, b.hp + 3);
      if (!b.complete) {
        b.buildProgress = Math.min(b.buildTotal, b.buildProgress + 2);
        if (b.buildProgress >= b.buildTotal) {
          b.complete = true;
          world.recomputeSupply();
        }
      }
    }
    return true;
  }

  return false;
}
