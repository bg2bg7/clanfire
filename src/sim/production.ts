import type { World } from "./world.ts";
import { tileToSubCenter, type EntityId, type PlayerId } from "./types.ts";

const MAX_QUEUE_LENGTH = 5;

export function enqueueTrain(
  world: World,
  playerId: PlayerId,
  buildingId: EntityId,
  unitDefId: string,
): boolean {
  const b = world.buildings.get(buildingId);
  if (!b || b.owner !== playerId || !b.complete) return false;
  if (b.queue.length >= MAX_QUEUE_LENGTH) return false;

  const bDef = world.getBuildingDef(b);
  if (!bDef.trains.includes(unitDefId)) return false;

  const faction = world.getFactionForPlayer(playerId);
  const uDef = faction.units[unitDefId];
  if (!uDef) return false;
  if (!world.hasPrerequisites(playerId, uDef.prerequisites)) return false;
  if (!world.spendResources(playerId, uDef.cost)) return false;

  b.queue.push({
    kind: "unit",
    defId: unitDefId,
    remainingTicks: uDef.trainTicks,
    totalTicks: uDef.trainTicks,
  });
  return true;
}

export function enqueueResearch(
  world: World,
  playerId: PlayerId,
  buildingId: EntityId,
  techDefId: string,
): boolean {
  const b = world.buildings.get(buildingId);
  if (!b || b.owner !== playerId || !b.complete) return false;
  if (b.queue.length >= MAX_QUEUE_LENGTH) return false;

  const player = world.players.get(playerId);
  if (!player || player.researchedTechs.has(techDefId)) return false;

  // Prevent duplicate tech in any queue
  for (const ob of world.buildings.values()) {
    if (ob.owner !== playerId) continue;
    if (ob.queue.some((q) => q.kind === "tech" && q.defId === techDefId)) {
      return false;
    }
  }

  const bDef = world.getBuildingDef(b);
  if (!bDef.researches.includes(techDefId)) return false;

  const faction = world.getFactionForPlayer(playerId);
  const tDef = faction.techs[techDefId];
  if (!tDef) return false;
  if (!world.hasPrerequisites(playerId, tDef.prerequisites)) return false;
  if (!world.spendResources(playerId, tDef.cost)) return false;

  b.queue.push({
    kind: "tech",
    defId: techDefId,
    remainingTicks: tDef.researchTicks,
    totalTicks: tDef.researchTicks,
  });
  return true;
}

export function tickProductionAndResearch(world: World): void {
  for (const b of world.buildings.values()) {
    if (!b.complete || b.queue.length === 0) continue;
    const item = b.queue[0]!;
    const player = world.players.get(b.owner);
    if (!player) continue;

    if (item.kind === "unit") {
      const faction = world.getFactionForPlayer(b.owner);
      const uDef = faction.units[item.defId]!;
      // Hold at 1 tick remaining if supply-blocked
      if (item.remainingTicks <= 1 && player.supplyUsed + uDef.supplyCost > player.supplyCap) {
        continue;
      }
      item.remainingTicks--;
      if (item.remainingTicks <= 0) {
        const spot = world.findSpawnTileNearBuilding(b);
        if (!spot) continue;
        const center = tileToSubCenter(spot.tx, spot.ty);
        const unit = world.spawnUnit(b.owner, item.defId, center.x, center.y);
        b.queue.shift();

        // Smart rally point behavior!
        if (uDef.isWorker && b.rallyResourceId && world.resources.has(b.rallyResourceId)) {
          unit.orders.push({ kind: "gather", resourceId: b.rallyResourceId });
        } else if (
          uDef.isWorker &&
          b.rallyForestTile &&
          world.map.isForest(b.rallyForestTile.tx, b.rallyForestTile.ty)
        ) {
          unit.orders.push({
            kind: "gatherForest",
            tx: b.rallyForestTile.tx,
            ty: b.rallyForestTile.ty,
          });
        } else {
          unit.orders.push({ kind: "move", x: b.rallyX, y: b.rallyY });
        }
      }
    } else if (item.kind === "tech") {
      item.remainingTicks--;
      if (item.remainingTicks <= 0) {
        player.researchedTechs.add(item.defId);
        b.queue.shift();
      }
    }
  }
}
