import type { World } from "./world.ts";
import {
  SUBTILES_PER_TILE,
  distSub,
  isqrt,
  type BuildingEntity,
  type EntityId,
  type UnitEntity,
} from "./types.ts";

type CombatTarget = UnitEntity | BuildingEntity;

function getTargetPos(world: World, target: CombatTarget): { x: number; y: number; extraRadius: number } {
  if (target.kind === "unit") {
    return { x: target.x, y: target.y, extraRadius: 0 };
  }
  const c = world.getBuildingCenterSub(target);
  const extraRadius = Math.floor(
    (Math.max(target.footprintW, target.footprintH) * SUBTILES_PER_TILE) / 2,
  );
  return { x: c.x, y: c.y, extraRadius };
}

function getEntityById(world: World, id: EntityId): CombatTarget | null {
  return world.units.get(id) ?? world.buildings.get(id) ?? null;
}

function findNearestEnemy(
  world: World,
  owner: number,
  x: number,
  y: number,
  maxRangeSubTiles: number,
): CombatTarget | null {
  let best: CombatTarget | null = null;
  let bestDist = maxRangeSubTiles + 1;

  for (const u of world.units.values()) {
    if (u.owner === owner) continue;
    const d = distSub(x, y, u.x, u.y);
    if (d < bestDist) {
      bestDist = d;
      best = u;
    }
  }
  if (best) return best;

  for (const b of world.buildings.values()) {
    if (b.owner === owner) continue;
    const pos = getTargetPos(world, b);
    const d = Math.max(0, distSub(x, y, pos.x, pos.y) - pos.extraRadius);
    if (d < bestDist) {
      bestDist = d;
      best = b;
    }
  }
  return best;
}

function applyDamage(world: World, target: CombatTarget, rawDamage: number): void {
  let armor = 0;
  if (target.kind === "unit") {
    armor = world.getEffectiveUnitStats(target).armor;
  } else {
    armor = world.getBuildingDef(target).armor;
  }
  const dmg = Math.max(1, rawDamage - armor);
  target.hp -= dmg;
  if (target.hp <= 0) {
    if (target.kind === "unit") {
      world.removeUnit(target.id, true);
    } else {
      world.removeBuilding(target.id);
    }
  }
}

function performUnitAttack(world: World, attacker: UnitEntity, target: CombatTarget): void {
  const def = world.getUnitDef(attacker);
  const stats = world.getEffectiveUnitStats(attacker);
  attacker.attackCooldown = stats.attackCooldownTicks;

  if (def.projectileSpeedSubTiles <= 0) {
    applyDamage(world, target, stats.damage);
  } else {
    const tPos = getTargetPos(world, target);
    const pid = world.allocId();
    world.projectiles.set(pid, {
      id: pid,
      owner: attacker.owner,
      sourceId: attacker.id,
      targetId: target.id,
      x: attacker.x,
      y: attacker.y,
      targetX: tPos.x,
      targetY: tPos.y,
      speedSubTiles: def.projectileSpeedSubTiles,
      damage: stats.damage,
    });
  }
}

export function executeAbilityCast(
  world: World,
  caster: UnitEntity,
  abilityId: string,
  targetX: number,
  targetY: number,
): boolean {
  const faction = world.getFactionForPlayer(caster.owner);
  const ab = faction.abilities[abilityId];
  if (!ab) return false;
  if ((caster.abilityCooldowns[abilityId] ?? 0) > 0) return false;

  if (ab.targetMode === "point") {
    const d = distSub(caster.x, caster.y, targetX, targetY);
    if (d > ab.rangeSubTiles) return false;
  }

  caster.abilityCooldowns[abilityId] = ab.cooldownTicks;

  switch (ab.effectKind) {
    case "warChant": {
      for (const u of world.units.values()) {
        if (u.owner !== caster.owner) continue;
        if (distSub(caster.x, caster.y, u.x, u.y) <= ab.radiusSubTiles) {
          u.warChantTicks = Math.max(u.warChantTicks, ab.durationTicks);
        }
      }
      return true;
    }
    case "torchFlare": {
      const eid = world.allocId();
      world.effects.set(eid, {
        id: eid,
        owner: caster.owner,
        kind: "torchFlare",
        x: targetX,
        y: targetY,
        radiusSubTiles: ab.radiusSubTiles,
        remainingTicks: ab.durationTicks,
        triggered: false,
      });
      return true;
    }
    case "ambushLunge": {
      caster.ambushLungeTicks = Math.max(caster.ambushLungeTicks, ab.durationTicks);
      return true;
    }
    case "snareTrap": {
      const eid = world.allocId();
      world.effects.set(eid, {
        id: eid,
        owner: caster.owner,
        kind: "snareTrap",
        x: targetX,
        y: targetY,
        radiusSubTiles: ab.radiusSubTiles,
        remainingTicks: 1200, // persists up to 60s until triggered
        triggered: false,
      });
      return true;
    }
    case "highlandMend": {
      for (const u of world.units.values()) {
        if (u.owner !== caster.owner) continue;
        if (distSub(caster.x, caster.y, u.x, u.y) <= ab.radiusSubTiles) {
          u.hp = Math.min(u.maxHp, u.hp + 28);
        }
      }
      const eid = world.allocId();
      world.effects.set(eid, {
        id: eid,
        owner: caster.owner,
        kind: "highlandMend",
        x: caster.x,
        y: caster.y,
        radiusSubTiles: ab.radiusSubTiles,
        remainingTicks: ab.durationTicks,
        triggered: true,
      });
      return true;
    }
    case "obsidianVolley": {
      for (const u of Array.from(world.units.values())) {
        if (u.owner === caster.owner) continue;
        if (distSub(targetX, targetY, u.x, u.y) <= ab.radiusSubTiles) {
          applyDamage(world, u, 18);
        }
      }
      for (const b of Array.from(world.buildings.values())) {
        if (b.owner === caster.owner) continue;
        const pos = getTargetPos(world, b);
        const d = Math.max(0, distSub(targetX, targetY, pos.x, pos.y) - pos.extraRadius);
        if (d <= ab.radiusSubTiles) {
          applyDamage(world, b, 18);
        }
      }
      const eid = world.allocId();
      world.effects.set(eid, {
        id: eid,
        owner: caster.owner,
        kind: "obsidianVolley",
        x: targetX,
        y: targetY,
        radiusSubTiles: ab.radiusSubTiles,
        remainingTicks: ab.durationTicks,
        triggered: true,
      });
      return true;
    }
  }
}

export function tickCombatAndAbilities(world: World, unit: UnitEntity): void {
  const stats = world.getEffectiveUnitStats(unit);
  const def = world.getUnitDef(unit);
  const order = unit.orders[0];

  if (!order) {
    // Idle auto-acquire nearby enemies
    const acquireRange = Math.max(stats.attackRangeSubTiles, 5 * SUBTILES_PER_TILE);
    const enemy = findNearestEnemy(world, unit.owner, unit.x, unit.y, acquireRange);
    if (enemy) {
      const tPos = getTargetPos(world, enemy);
      const d = Math.max(0, distSub(unit.x, unit.y, tPos.x, tPos.y) - tPos.extraRadius);
      if (d <= stats.attackRangeSubTiles) {
        if (unit.attackCooldown <= 0) {
          performUnitAttack(world, unit, enemy);
        }
      } else if (!def.isWorker) {
        world.moveUnitToward(unit, tPos.x, tPos.y, stats.attackRangeSubTiles - 150);
      }
    }
    return;
  }

  if (order.kind === "move") {
    const arrived = world.moveUnitToward(unit, order.x, order.y, 380);
    if (arrived) unit.orders.shift();
    return;
  }

  if (order.kind === "holdPosition") {
    const enemy = findNearestEnemy(world, unit.owner, unit.x, unit.y, stats.attackRangeSubTiles);
    if (enemy && unit.attackCooldown <= 0) {
      performUnitAttack(world, unit, enemy);
    }
    return;
  }

  if (order.kind === "attackEntity") {
    const target = getEntityById(world, order.targetId);
    if (!target || target.owner === unit.owner) {
      unit.orders.shift();
      return;
    }
    const tPos = getTargetPos(world, target);
    const d = Math.max(0, distSub(unit.x, unit.y, tPos.x, tPos.y) - tPos.extraRadius);
    if (d <= stats.attackRangeSubTiles) {
      if (unit.attackCooldown <= 0) {
        performUnitAttack(world, unit, target);
      }
    } else {
      world.moveUnitToward(unit, tPos.x, tPos.y, Math.max(300, stats.attackRangeSubTiles - 150));
    }
    return;
  }

  if (order.kind === "attackMove") {
    const acquireRange = Math.max(stats.attackRangeSubTiles, 6 * SUBTILES_PER_TILE);
    const enemy = findNearestEnemy(world, unit.owner, unit.x, unit.y, acquireRange);
    if (enemy) {
      const tPos = getTargetPos(world, enemy);
      const d = Math.max(0, distSub(unit.x, unit.y, tPos.x, tPos.y) - tPos.extraRadius);
      if (d <= stats.attackRangeSubTiles) {
        if (unit.attackCooldown <= 0) {
          performUnitAttack(world, unit, enemy);
        }
      } else {
        world.moveUnitToward(unit, tPos.x, tPos.y, Math.max(300, stats.attackRangeSubTiles - 150));
      }
      return;
    }
    const arrived = world.moveUnitToward(unit, order.x, order.y, 450);
    if (arrived) unit.orders.shift();
    return;
  }

  if (order.kind === "patrol") {
    const acquireRange = Math.max(stats.attackRangeSubTiles, 6 * SUBTILES_PER_TILE);
    const enemy = findNearestEnemy(world, unit.owner, unit.x, unit.y, acquireRange);
    if (enemy) {
      const tPos = getTargetPos(world, enemy);
      const d = Math.max(0, distSub(unit.x, unit.y, tPos.x, tPos.y) - tPos.extraRadius);
      if (d <= stats.attackRangeSubTiles) {
        if (unit.attackCooldown <= 0) {
          performUnitAttack(world, unit, enemy);
        }
      } else {
        world.moveUnitToward(unit, tPos.x, tPos.y, Math.max(300, stats.attackRangeSubTiles - 150));
      }
      return;
    }
    const arrived = world.moveUnitToward(unit, order.x, order.y, 450);
    if (arrived) {
      // Swap patrol endpoints
      const ox = order.originX;
      const oy = order.originY;
      order.originX = order.x;
      order.originY = order.y;
      order.x = ox;
      order.y = oy;
    }
    return;
  }

  if (order.kind === "castAbility") {
    const faction = world.getFactionForPlayer(unit.owner);
    const ab = faction.abilities[order.abilityId];
    if (!ab) {
      unit.orders.shift();
      return;
    }
    if ((unit.abilityCooldowns[order.abilityId] ?? 0) > 0) {
      unit.orders.shift();
      return;
    }
    if (ab.targetMode === "self") {
      executeAbilityCast(world, unit, order.abilityId, unit.x, unit.y);
      unit.orders.shift();
      return;
    }
    const d = distSub(unit.x, unit.y, order.x, order.y);
    if (d <= ab.rangeSubTiles) {
      executeAbilityCast(world, unit, order.abilityId, order.x, order.y);
      unit.orders.shift();
    } else {
      world.moveUnitToward(unit, order.x, order.y, Math.max(300, ab.rangeSubTiles - 200));
    }
  }
}

export function tickBuildingAttacks(world: World): void {
  for (const b of world.buildings.values()) {
    if (!b.complete) continue;
    const def = world.getBuildingDef(b);
    if (!def.attack) continue;
    if (b.attackCooldown > 0) {
      b.attackCooldown--;
      continue;
    }
    const c = world.getBuildingCenterSub(b);
    const enemy = findNearestEnemy(world, b.owner, c.x, c.y, def.attack.rangeSubTiles);
    if (!enemy) continue;

    b.attackCooldown = def.attack.cooldownTicks;
    const tPos = getTargetPos(world, enemy);
    const pid = world.allocId();
    world.projectiles.set(pid, {
      id: pid,
      owner: b.owner,
      sourceId: b.id,
      targetId: enemy.id,
      x: c.x,
      y: c.y,
      targetX: tPos.x,
      targetY: tPos.y,
      speedSubTiles: def.attack.projectileSpeedSubTiles,
      damage: def.attack.damage,
    });
  }
}

export function tickProjectiles(world: World): void {
  for (const p of Array.from(world.projectiles.values())) {
    const target = getEntityById(world, p.targetId);
    if (target) {
      const tPos = getTargetPos(world, target);
      p.targetX = tPos.x;
      p.targetY = tPos.y;
    }
    const dx = p.targetX - p.x;
    const dy = p.targetY - p.y;
    const d = isqrt(dx * dx + dy * dy);
    if (d <= p.speedSubTiles) {
      if (target) {
        applyDamage(world, target, p.damage);
      }
      world.projectiles.delete(p.id);
    } else {
      p.x += Math.trunc((dx * p.speedSubTiles) / d);
      p.y += Math.trunc((dy * p.speedSubTiles) / d);
    }
  }
}

export function tickActiveEffects(world: World): void {
  for (const e of Array.from(world.effects.values())) {
    e.remainingTicks--;
    if (e.kind === "snareTrap" && !e.triggered) {
      for (const u of world.units.values()) {
        if (u.owner === e.owner) continue;
        if (distSub(e.x, e.y, u.x, u.y) <= e.radiusSubTiles) {
          u.snaredTicks = Math.max(u.snaredTicks, 80);
          e.triggered = true;
          e.remainingTicks = 0;
          break;
        }
      }
    }
    if (e.remainingTicks <= 0) {
      world.effects.delete(e.id);
    }
  }
}
