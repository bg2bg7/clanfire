import type { World } from "./world.ts";
import {
  distSub,
  subToTile,
  type BuildingEntity,
  type PlayerId,
  type SimCommand,
  type UnitEntity,
} from "./types.ts";

/**
 * Deterministic, fair Skirmish AI that issues standard SimCommands.
 * Never mutates World state directly.
 */
export class SkirmishAI {
  readonly playerId: PlayerId;
  private lastDecisionTick = -100;
  private waveSize = 5;

  constructor(playerId: PlayerId) {
    this.playerId = playerId;
  }

  think(world: World): SimCommand[] {
    if (world.tick - this.lastDecisionTick < 20) return [];
    this.lastDecisionTick = world.tick;

    const player = world.players.get(this.playerId);
    if (!player || player.defeated) return [];

    const faction = world.getFactionForPlayer(this.playerId);
    const cmds: SimCommand[] = [];

    const myUnits: UnitEntity[] = [];
    const myWorkers: UnitEntity[] = [];
    const myCombat: UnitEntity[] = [];
    for (const u of world.units.values()) {
      if (u.owner !== this.playerId) continue;
      myUnits.push(u);
      if (world.getUnitDef(u).isWorker) myWorkers.push(u);
      else myCombat.push(u);
    }

    const myBuildings: BuildingEntity[] = [];
    for (const b of world.buildings.values()) {
      if (b.owner === this.playerId) myBuildings.push(b);
    }

    const findBuildingByRole = (role: string) =>
      myBuildings.find((b) => world.getBuildingDef(b).role === role);
    const findDefByRole = (role: string) =>
      Object.values(faction.buildings).find((d) => d.role === role);

    const townHall = findBuildingByRole("townHall");
    if (!townHall) return cmds;

    const thCenter = world.getBuildingCenterSub(townHall);

    // 1. Assign idle workers across food, timber, and flint
    let foodWorkers = 0;
    let timberWorkers = 0;
    let flintWorkers = 0;
    const idleWorkers: UnitEntity[] = [];

    for (const w of myWorkers) {
      const o = w.orders[0];
      if (!o) {
        idleWorkers.push(w);
      } else if (o.kind === "gatherForest") {
        timberWorkers++;
      } else if (o.kind === "gather") {
        const node = world.resources.get(o.resourceId);
        if (node?.resourceType === "flint") flintWorkers++;
        else foodWorkers++;
      }
    }

    for (const w of idleWorkers) {
      if (foodWorkers <= timberWorkers && foodWorkers <= flintWorkers + 1) {
        const node = this.findClosestResource(world, thCenter.x, thCenter.y, "food");
        if (node) {
          cmds.push({
            type: "gather",
            playerId: this.playerId,
            unitIds: [w.id],
            resourceId: node.id,
            queue: false,
          });
          foodWorkers++;
          continue;
        }
      }
      if (timberWorkers <= flintWorkers + 1) {
        const thTile = subToTile(thCenter.x, thCenter.y);
        const tree = world.map.findNearestForest(thTile.tx, thTile.ty, 18);
        if (tree) {
          cmds.push({
            type: "gatherForest",
            playerId: this.playerId,
            unitIds: [w.id],
            tx: tree.tx,
            ty: tree.ty,
            queue: false,
          });
          timberWorkers++;
          continue;
        }
      }
      const flint = this.findClosestResource(world, thCenter.x, thCenter.y, "flint");
      if (flint) {
        cmds.push({
          type: "gather",
          playerId: this.playerId,
          unitIds: [w.id],
          resourceId: flint.id,
          queue: false,
        });
        flintWorkers++;
      }
    }

    // 2. Train workers up to 8
    if (
      myWorkers.length < 8 &&
      townHall.complete &&
      townHall.queue.length === 0 &&
      player.supplyUsed < player.supplyCap
    ) {
      const wDef = faction.units[faction.startingWorker];
      if (wDef && world.canAfford(this.playerId, wDef.cost)) {
        cmds.push({
          type: "train",
          playerId: this.playerId,
          buildingId: townHall.id,
          unitDefId: wDef.id,
        });
      }
    }

    // 3. Build housing if close to supply cap
    const housingDef = findDefByRole("housing");
    const buildingHousing = myBuildings.some(
      (b) => !b.complete && world.getBuildingDef(b).role === "housing",
    );
    if (
      housingDef &&
      !buildingHousing &&
      player.supplyCap - player.supplyUsed <= 2 &&
      player.supplyCap < 40 &&
      world.canAfford(this.playerId, housingDef.cost) &&
      myWorkers.length > 0
    ) {
      const spot = this.findBuildSpotNear(world, townHall, housingDef.footprintW, housingDef.footprintH);
      if (spot) {
        cmds.push({
          type: "build",
          playerId: this.playerId,
          unitIds: [myWorkers[0]!.id],
          buildingDefId: housingDef.id,
          tx: spot.tx,
          ty: spot.ty,
          queue: false,
        });
        return cmds;
      }
    }

    // 3b. Build Flint Quarry on nearest un-quarried Flint outcrop
    const quarryDef = findDefByRole("quarry");
    const hasQuarry = myBuildings.some((b) => world.getBuildingDef(b).role === "quarry");
    if (
      quarryDef &&
      !hasQuarry &&
      world.canAfford(this.playerId, quarryDef.cost) &&
      myWorkers.length > 0
    ) {
      const flint = this.findClosestResource(world, thCenter.x, thCenter.y, "flint");
      if (flint && flint.quarryBuildingId === null && world.canPlaceBuildingDef(quarryDef, flint.tx, flint.ty)) {
        cmds.push({
          type: "build",
          playerId: this.playerId,
          unitIds: [myWorkers[0]!.id],
          buildingDefId: quarryDef.id,
          tx: flint.tx,
          ty: flint.ty,
          queue: false,
        });
        return cmds;
      }
    }

    // 4. Build Barracks & Forge
    const barracks = findBuildingByRole("barracks");
    const barracksDef = findDefByRole("barracks");
    if (
      !barracks &&
      barracksDef &&
      world.canAfford(this.playerId, barracksDef.cost) &&
      myWorkers.length > 0
    ) {
      const spot = this.findBuildSpotNear(world, townHall, barracksDef.footprintW, barracksDef.footprintH);
      if (spot) {
        cmds.push({
          type: "build",
          playerId: this.playerId,
          unitIds: [myWorkers[0]!.id],
          buildingDefId: barracksDef.id,
          tx: spot.tx,
          ty: spot.ty,
          queue: false,
        });
        return cmds;
      }
    }

    const forge = findBuildingByRole("forge");
    const forgeDef = findDefByRole("forge");
    if (
      barracks &&
      !forge &&
      forgeDef &&
      world.canAfford(this.playerId, forgeDef.cost) &&
      myWorkers.length > 0
    ) {
      const spot = this.findBuildSpotNear(world, townHall, forgeDef.footprintW, forgeDef.footprintH);
      if (spot) {
        cmds.push({
          type: "build",
          playerId: this.playerId,
          unitIds: [myWorkers[0]!.id],
          buildingDefId: forgeDef.id,
          tx: spot.tx,
          ty: spot.ty,
          queue: false,
        });
        return cmds;
      }
    }

    // 5. Research first available tech at Forge
    if (forge && forge.complete && forge.queue.length === 0) {
      const forgeBuildingDef = world.getBuildingDef(forge);
      for (const techId of forgeBuildingDef.researches) {
        const tDef = faction.techs[techId];
        if (
          tDef &&
          !player.researchedTechs.has(techId) &&
          world.hasPrerequisites(this.playerId, tDef.prerequisites) &&
          world.canAfford(this.playerId, tDef.cost)
        ) {
          cmds.push({
            type: "research",
            playerId: this.playerId,
            buildingId: forge.id,
            techDefId: techId,
          });
          break;
        }
      }
    }

    // 6. Train combat units at Barracks
    if (barracks && barracks.complete && barracks.queue.length < 2) {
      const bDef = world.getBuildingDef(barracks);
      // Prefer more advanced unlocked units when affordable
      const candidates = [...bDef.trains].reverse();
      for (const uId of candidates) {
        const uDef = faction.units[uId];
        if (
          uDef &&
          world.hasPrerequisites(this.playerId, uDef.prerequisites) &&
          world.canAfford(this.playerId, uDef.cost) &&
          player.supplyUsed + uDef.supplyCost <= player.supplyCap
        ) {
          cmds.push({
            type: "train",
            playerId: this.playerId,
            buildingId: barracks.id,
            unitDefId: uId,
          });
          break;
        }
      }
    }

    // 7. Launch attack wave when enough idle combat units are ready
    const idleCombat = myCombat.filter((u) => u.orders.length === 0);
    if (idleCombat.length >= this.waveSize) {
      const enemyTarget = this.findEnemyTargetPos(world);
      if (enemyTarget) {
        cmds.push({
          type: "attackMove",
          playerId: this.playerId,
          unitIds: idleCombat.map((u) => u.id),
          x: enemyTarget.x,
          y: enemyTarget.y,
          queue: false,
        });
        this.waveSize = Math.min(10, this.waveSize + 2);
      }
    }

    return cmds;
  }

  private findClosestResource(
    world: World,
    x: number,
    y: number,
    type: "food" | "timber" | "flint",
  ) {
    let best = null;
    let bestDist = Infinity;
    for (const r of world.resources.values()) {
      if (r.resourceType !== type) continue;
      const d = distSub(x, y, r.x, r.y);
      if (d < bestDist) {
        bestDist = d;
        best = r;
      }
    }
    return best;
  }

  private findBuildSpotNear(
    world: World,
    anchor: BuildingEntity,
    w: number,
    h: number,
  ): { tx: number; ty: number } | null {
    for (let r = 4; r <= 12; r++) {
      for (let dy = -r; dy <= r; dy++) {
        for (let dx = -r; dx <= r; dx++) {
          if (Math.abs(dx) !== r && Math.abs(dy) !== r) continue;
          const tx = anchor.tx + dx;
          const ty = anchor.ty + dy;
          if (world.map.canPlaceBuilding(tx, ty, w, h)) {
            return { tx, ty };
          }
        }
      }
    }
    return null;
  }

  private findEnemyTargetPos(world: World): { x: number; y: number } | null {
    for (const b of world.buildings.values()) {
      if (b.owner !== this.playerId) {
        return world.getBuildingCenterSub(b);
      }
    }
    for (const u of world.units.values()) {
      if (u.owner !== this.playerId) {
        return { x: u.x, y: u.y };
      }
    }
    return null;
  }
}
