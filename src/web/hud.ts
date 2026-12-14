import type { BuildRole, ResourceCost } from "../data/schema.ts";
import type { InputController } from "../input/controller.ts";
import type { SpriteAtlas } from "../render/atlas.ts";
import { TICKS_PER_SECOND, type PlayerId, type SimCommand, type UnitEntity } from "../sim/types.ts";
import type { World } from "../sim/world.ts";

export interface HudActionButton {
  id: string;
  keyLabel: string;
  label: string;
  costText?: string;
  disabled?: boolean;
  onClick: () => void;
}

function formatCost(cost: ResourceCost): string {
  const parts: string[] = [];
  if (cost.food > 0) parts.push(`${cost.food}F`);
  if (cost.timber > 0) parts.push(`${cost.timber}T`);
  if (cost.flint > 0) parts.push(`${cost.flint}Fl`);
  return parts.join(" ");
}

function shortKey(code: string): string {
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  return code;
}

export class WebHud {
  private readonly resFood = document.getElementById("res-food")!;
  private readonly resTimber = document.getElementById("res-timber")!;
  private readonly resFlint = document.getElementById("res-flint")!;
  private readonly resSupply = document.getElementById("res-supply")!;
  private readonly seasonBadge = document.getElementById("season-badge")!;
  private readonly factionBadge = document.getElementById("faction-badge")!;
  private readonly tickBadge = document.getElementById("tick-badge")!;
  private readonly selectionHeader = document.getElementById("selection-header")!;
  private readonly subgroupBar = document.getElementById("subgroup-bar")!;
  private readonly unitIconTray = document.getElementById("unit-icon-tray")!;
  private readonly selectionDetails = document.getElementById("selection-details")!;
  private readonly commandTitle = document.getElementById("command-title")!;
  private readonly commandGrid = document.getElementById("command-grid")!;
  private readonly matchOverlay = document.getElementById("match-overlay")!;
  private readonly overlayTitle = document.getElementById("overlay-title")!;
  private readonly overlaySubtitle = document.getElementById("overlay-subtitle")!;

  private readonly spriteUrlCache = new Map<string, string>();
  private lastCommandSignature = "";
  private lastTraySignature = "";

  constructor(private readonly atlas: SpriteAtlas) {}

  private getSpriteDataUrl(spriteKey: string): string {
    const cached = this.spriteUrlCache.get(spriteKey);
    if (cached) return cached;
    const region = this.atlas.getRegion(spriteKey);
    if (!region) return "";
    const c = document.createElement("canvas");
    c.width = region.w;
    c.height = region.h;
    const ctx = c.getContext("2d");
    if (!ctx) return "";
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      this.atlas.canvas,
      region.x,
      region.y,
      region.w,
      region.h,
      0,
      0,
      region.w,
      region.h,
    );
    const url = c.toDataURL("image/png");
    this.spriteUrlCache.set(spriteKey, url);
    return url;
  }

  private getAbilityReadiness(
    world: World,
    unit: UnitEntity,
  ): { ratio: number; label: string } | null {
    const def = world.getUnitDef(unit);
    if (def.abilities.length === 0) return null;
    const faction = world.getFactionForPlayer(unit.owner);
    const abId = def.abilities[0]!;
    const ab = faction.abilities[abId];
    if (!ab) return null;
    const rem = unit.abilityCooldowns[abId] ?? 0;
    const ratio =
      ab.cooldownTicks > 0 ? Math.max(0, Math.min(1, 1 - rem / ab.cooldownTicks)) : 1;
    const label =
      rem <= 0
        ? `${ab.name}: Ready`
        : `${ab.name}: ${(rem / TICKS_PER_SECOND).toFixed(1)}s`;
    return { ratio, label };
  }

  private renderUnitIconTray(
    world: World,
    input: InputController,
    selUnits: UnitEntity[],
    activeSub: string | null,
  ): void {
    if (selUnits.length === 0) {
      if (this.lastTraySignature !== "") {
        this.lastTraySignature = "";
        this.unitIconTray.innerHTML = "";
        this.unitIconTray.classList.add("hidden");
      }
      return;
    }

    const parts: string[] = [];
    for (const u of selUnits) {
      const ab = this.getAbilityReadiness(world, u);
      const abPct = ab ? Math.round(ab.ratio * 100) : -1;
      parts.push(`${u.id}:${u.hp}/${u.maxHp}:${abPct}:${u.defId === activeSub ? 1 : 0}`);
    }
    const sig = parts.join("|");
    if (sig === this.lastTraySignature) return;
    this.lastTraySignature = sig;

    this.unitIconTray.classList.remove("hidden");
    this.unitIconTray.innerHTML = "";

    for (const u of selUnits) {
      const def = world.getUnitDef(u);
      const stats = world.getEffectiveUnitStats(u);
      const hpRatio = Math.max(0, Math.min(1, u.hp / Math.max(1, u.maxHp)));
      const hpPct = Math.round(hpRatio * 100);
      const damaged = u.hp < u.maxHp;
      const ab = this.getAbilityReadiness(world, u);

      const card = document.createElement("button");
      card.type = "button";
      card.className = `unit-icon-card${u.defId === activeSub ? " active-subgroup" : ""}${
        damaged ? " damaged" : ""
      }`;
      card.title = `${def.name} · HP ${u.hp}/${u.maxHp} · DMG ${stats.damage} · ARM ${stats.armor}${
        ab ? ` · ${ab.label}` : ""
      } (Click to focus, Shift+Click to remove)`;

      const imgWrap = document.createElement("div");
      imgWrap.className = "unit-icon-img-wrap";

      const img = document.createElement("img");
      img.className = "unit-icon-img";
      img.src = this.getSpriteDataUrl(def.spriteKey);
      img.alt = def.name;
      imgWrap.appendChild(img);

      if (damaged) {
        const tint = document.createElement("div");
        tint.className = "unit-damage-tint";
        const alpha = Math.min(0.55, (1 - hpRatio) * 0.65);
        tint.style.background = `rgba(220, 48, 48, ${alpha.toFixed(2)})`;
        imgWrap.appendChild(tint);
      }
      card.appendChild(imgWrap);

      // Health / damage bar
      const hpTrack = document.createElement("div");
      hpTrack.className = "unit-bar-track";
      const hpFill = document.createElement("div");
      hpFill.className = `unit-hp-fill${hpRatio < 0.4 ? " low" : hpRatio < 0.7 ? " mid" : ""}`;
      hpFill.style.width = `${hpPct}%`;
      hpTrack.appendChild(hpFill);
      card.appendChild(hpTrack);

      // Ability readiness / energy bar (only for units with abilities)
      if (ab) {
        const abTrack = document.createElement("div");
        abTrack.className = "unit-energy-track";
        const abFill = document.createElement("div");
        abFill.className = `unit-energy-fill${ab.ratio < 1 ? " charging" : ""}`;
        abFill.style.width = `${Math.round(ab.ratio * 100)}%`;
        abTrack.appendChild(abFill);
        card.appendChild(abTrack);
      }

      card.addEventListener("click", (ev) => {
        ev.stopPropagation();
        if (ev.shiftKey) {
          input.selection.toggle(u.id, world);
        } else {
          input.selection.set([u.id], world);
        }
      });

      this.unitIconTray.appendChild(card);
    }
  }

  update(
    world: World,
    input: InputController,
    viewerId: PlayerId,
    onCommand: (cmd: SimCommand) => void,
    onKeySimulate: (code: string) => void,
  ): void {
    const player = world.players.get(viewerId);
    if (!player) return;
    const faction = world.getFactionForPlayer(viewerId);

    this.resFood.textContent = String(player.resources.food);
    this.resTimber.textContent = String(player.resources.timber);
    this.resFlint.textContent = String(player.resources.flint);
    this.resSupply.textContent = `${player.supplyUsed}/${player.supplyCap}`;
    this.factionBadge.textContent = faction.name;

    const sState = world.getSeasonState();
    const sm = sState.season.multipliers;
    const remSec = Math.ceil(sState.ticksRemaining / TICKS_PER_SECOND);
    this.seasonBadge.textContent = `${sState.season.name} (${remSec}s) · F${Math.round(sm.food / 10)}% T${Math.round(sm.timber / 10)}% Fl${Math.round(sm.flint / 10)}%`;
    this.seasonBadge.style.color = sState.season.accentHex;

    const totalSec = Math.floor(world.tick / TICKS_PER_SECOND);
    const mm = String(Math.floor(totalSec / 60)).padStart(2, "0");
    const ss = String(totalSec % 60).padStart(2, "0");
    this.tickBadge.textContent = `${mm}:${ss} (t${world.tick})`;

    // Victory / Defeat banner
    if (world.winner !== null) {
      this.matchOverlay.classList.remove("hidden");
      const won = world.winner === viewerId;
      this.overlayTitle.textContent = won ? "VICTORY" : "DEFEAT";
      this.overlaySubtitle.textContent = won
        ? `${faction.name} claims the River Valley!`
        : `Player ${world.winner} won the match.`;
    } else {
      this.matchOverlay.classList.add("hidden");
    }

    // Selection summary
    const selUnits = input.selection.getSelectedUnits(world);
    const selBuildings = input.selection.getSelectedBuildings(world);
    const activeSub = input.selection.getActiveSubgroup(world);
    const subgroups = input.selection.getSubgroups(world);

    this.subgroupBar.innerHTML = "";
    for (const sg of subgroups) {
      const pill = document.createElement("span");
      pill.className = `subgroup-pill${sg === activeSub ? " active" : ""}`;
      const uDef = faction.units[sg];
      const bDef = faction.buildings[sg];
      pill.textContent = uDef?.name ?? bDef?.name ?? sg;
      this.subgroupBar.appendChild(pill);
    }

    this.renderUnitIconTray(world, input, selUnits, activeSub);

    const buttons: HudActionButton[] = [];

    if (selUnits.length > 0) {
      const activeUnitDef = activeSub ? faction.units[activeSub] : undefined;
      this.selectionHeader.textContent =
        selUnits.length === 1
          ? `${activeUnitDef?.name ?? selUnits[0]!.defId} (HP ${selUnits[0]!.hp}/${selUnits[0]!.maxHp})`
          : `${selUnits.length} Units Selected`;

      const hasWorker = selUnits.some((u) => world.getUnitDef(u).isWorker);
      if (input.buildPlacement.buildingDefId) {
        const bDef = faction.buildings[input.buildPlacement.buildingDefId];
        this.selectionDetails.textContent = `Placing ${bDef?.name ?? input.buildPlacement.buildingDefId}: aim cursor on valid ground and press hotkey, Enter, or Left-Click. Esc to cancel.`;
      } else if (selUnits.length === 1) {
        const u = selUnits[0]!;
        const stats = world.getEffectiveUnitStats(u);
        const orderKind = u.orders[0]?.kind ?? "idle";
        this.selectionDetails.textContent = `DMG ${stats.damage} · ARM ${stats.armor} · SPD ${stats.moveSpeedSubTiles} · Order: ${orderKind}${
          u.carryingAmount > 0 ? ` · Carrying ${u.carryingAmount} ${u.carryingType}` : ""
        }`;
      } else {
        this.selectionDetails.textContent = `Click an icon to focus (Shift+Click removes). Tab cycles subgroups · Shift+Q/E queues orders.`;
      }

      if (hasWorker && input.buildPlacement.menuOpen) {
        this.commandTitle.textContent = "Build Structure (Esc to Cancel)";
        const roles: BuildRole[] = ["townHall", "housing", "barracks", "forge", "special", "quarry"];
        for (const role of roles) {
          const bDef = Object.values(faction.buildings).find((d) => d.role === role);
          if (!bDef) continue;
          const keyCode = input.keybinds.buildGrid[role];
          const canAfford = world.canAfford(viewerId, bDef.cost);
          const hasPrereq = world.hasPrerequisites(viewerId, bDef.prerequisites);
          buttons.push({
            id: `build:${bDef.id}`,
            keyLabel: shortKey(keyCode),
            label: bDef.name,
            costText: formatCost(bDef.cost),
            disabled: !canAfford || !hasPrereq,
            onClick: () => onKeySimulate(keyCode),
          });
        }
        buttons.push({
          id: "build:cancel",
          keyLabel: "Esc",
          label: "Cancel",
          onClick: () => onKeySimulate(input.keybinds.commands.cancel),
        });
      } else {
        this.commandTitle.textContent = "Unit Commands";
        buttons.push(
          {
            id: "cmd:stop",
            keyLabel: shortKey(input.keybinds.commands.stop),
            label: "Stop",
            onClick: () => onKeySimulate(input.keybinds.commands.stop),
          },
          {
            id: "cmd:hold",
            keyLabel: shortKey(input.keybinds.commands.holdPosition),
            label: "Hold",
            onClick: () => onKeySimulate(input.keybinds.commands.holdPosition),
          },
        );
        if (hasWorker) {
          buttons.push({
            id: "cmd:buildMenu",
            keyLabel: shortKey(input.keybinds.commands.buildMenu),
            label: "Build...",
            onClick: () => onKeySimulate(input.keybinds.commands.buildMenu),
          });
        }
        if (activeUnitDef && activeUnitDef.abilities.length > 0) {
          const slots = [input.keybinds.abilities.slot0.key, input.keybinds.abilities.slot1.key];
          activeUnitDef.abilities.forEach((abId, idx) => {
            const ab = faction.abilities[abId];
            const keyCode = slots[idx];
            if (!ab || !keyCode) return;
            buttons.push({
              id: `ab:${ab.id}`,
              keyLabel: shortKey(keyCode),
              label: ab.name,
              costText: ab.targetMode === "self" ? "Self" : "At Cursor",
              onClick: () => onKeySimulate(keyCode),
            });
          });
        }
      }
    } else if (selBuildings.length > 0) {
      const primary =
        selBuildings.find((b) => b.defId === activeSub) ?? selBuildings[0]!;
      const bDef = world.getBuildingDef(primary);
      this.selectionHeader.textContent = `${bDef.name} (HP ${primary.hp}/${primary.maxHp})`;

      if (!primary.complete) {
        const pct = Math.floor((primary.buildProgress / Math.max(1, primary.buildTotal)) * 100);
        this.selectionDetails.textContent = `Under construction: ${pct}%`;
      } else if (primary.queue.length > 0) {
        const item = primary.queue[0]!;
        const pct = Math.floor(
          ((item.totalTicks - item.remainingTicks) / Math.max(1, item.totalTicks)) * 100,
        );
        const itemName =
          item.kind === "unit"
            ? (faction.units[item.defId]?.name ?? item.defId)
            : (faction.techs[item.defId]?.name ?? item.defId);
        this.selectionDetails.textContent = `Producing: ${itemName} (${pct}%) · Queue: ${primary.queue.length}/5`;
      } else {
        this.selectionDetails.textContent =
          bDef.trains.length > 0
            ? "Ready. Press R at cursor/resource to set smart rally."
            : bDef.researches.length > 0
              ? "Ready for research."
              : bDef.supplyProvided > 0
                ? `Provides +${bDef.supplyProvided} Supply.`
                : "Operational.";
      }

      this.commandTitle.textContent = "Production & Research";
      if (primary.complete) {
        const items: Array<{ kind: "unit" | "tech"; id: string }> = [
          ...bDef.trains.map((id) => ({ kind: "unit" as const, id })),
          ...bDef.researches.map((id) => ({ kind: "tech" as const, id })),
        ];
        items.forEach((it, idx) => {
          const keyCode = input.keybinds.productionGrid[idx] ?? "";
          if (it.kind === "unit") {
            const uDef = faction.units[it.id];
            if (!uDef) return;
            const canAfford = world.canAfford(viewerId, uDef.cost);
            const hasPrereq = world.hasPrerequisites(viewerId, uDef.prerequisites);
            buttons.push({
              id: `train:${uDef.id}:${canAfford}:${hasPrereq}`,
              keyLabel: keyCode ? shortKey(keyCode) : "",
              label: uDef.name,
              costText: formatCost(uDef.cost),
              disabled: !canAfford || !hasPrereq,
              onClick: () =>
                onCommand({
                  type: "train",
                  playerId: viewerId,
                  buildingId: primary.id,
                  unitDefId: uDef.id,
                }),
            });
          } else {
            const tDef = faction.techs[it.id];
            if (!tDef) return;
            const researched = player.researchedTechs.has(tDef.id);
            const canAfford = world.canAfford(viewerId, tDef.cost);
            const hasPrereq = world.hasPrerequisites(viewerId, tDef.prerequisites);
            buttons.push({
              id: `tech:${tDef.id}:${researched}:${canAfford}:${hasPrereq}`,
              keyLabel: keyCode ? shortKey(keyCode) : "",
              label: researched ? `${tDef.name} ✓` : tDef.name,
              costText: researched ? "Done" : formatCost(tDef.cost),
              disabled: researched || !canAfford || !hasPrereq,
              onClick: () =>
                onCommand({
                  type: "research",
                  playerId: viewerId,
                  buildingId: primary.id,
                  techDefId: tDef.id,
                }),
            });
          }
        });
      }
    } else {
      this.selectionHeader.textContent = "No Selection";
      this.selectionDetails.textContent =
        "Aim cursor at a unit/building and press Space (or Left-Click). Hold Space + move to box-select.";
      this.commandTitle.textContent = "Quick Select";
      buttons.push(
        {
          id: "quick:idleWorker",
          keyLabel: ".",
          label: "Idle Worker",
          onClick: () => onKeySimulate(input.keybinds.selection.idleWorker),
        },
        {
          id: "quick:allCombat",
          keyLabel: ",",
          label: "All Combat",
          onClick: () => onKeySimulate(input.keybinds.selection.allCombat),
        },
      );
    }

    const sig = buttons.map((b) => `${b.id}:${b.disabled ? 1 : 0}`).join("|");
    if (sig !== this.lastCommandSignature) {
      this.lastCommandSignature = sig;
      this.commandGrid.innerHTML = "";
      for (const btn of buttons) {
        const el = document.createElement("button");
        el.type = "button";
        el.className = "cmd-btn";
        el.disabled = !!btn.disabled;
        el.innerHTML = `<div class="cmd-btn-top"><span>${btn.label}</span>${
          btn.keyLabel ? `<kbd>${btn.keyLabel}</kbd>` : ""
        }</div>${btn.costText ? `<div class="cmd-btn-cost">${btn.costText}</div>` : ""}`;
        el.addEventListener("click", (ev) => {
          ev.stopPropagation();
          btn.onClick();
        });
        this.commandGrid.appendChild(el);
      }
    }
  }
}
