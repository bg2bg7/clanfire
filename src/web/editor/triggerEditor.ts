import type {
  FactionId,
  MapTrigger,
  ResourceType,
  TriggerAction,
  TriggerCompareOp,
  TriggerCondition,
} from "../../data/schema.ts";
import {
  getAllBuildingDefs,
  getAllUnitDefs,
  type EditorState,
} from "./editorState.ts";

const COMPARE_LABELS: Record<TriggerCompareOp, string> = {
  atLeast: "at least (>=)",
  atMost: "at most (<=)",
  exactly: "exactly (==)",
};

const CONDITION_TYPES: Array<{ kind: TriggerCondition["kind"]; label: string }> = [
  { kind: "always", label: "Always" },
  { kind: "elapsedTime", label: "Elapsed Time (sec)" },
  { kind: "bring", label: "Bring Units to Location" },
  { kind: "command", label: "Command Units/Buildings" },
  { kind: "accumulate", label: "Accumulate Resource" },
  { kind: "deaths", label: "Unit Deaths" },
  { kind: "switchIs", label: "Switch Is Set/Cleared" },
  { kind: "seasonIs", label: "Season Is" },
];

const ACTION_TYPES: Array<{ kind: TriggerAction["kind"]; label: string }> = [
  { kind: "displayText", label: "Display Text Message" },
  { kind: "createUnit", label: "Create Units at Location" },
  { kind: "orderUnits", label: "Order Units (Move/Attack/Patrol)" },
  { kind: "removeUnitAtLocation", label: "Remove Units at Location" },
  { kind: "killUnitAtLocation", label: "Kill Units at Location" },
  { kind: "setResources", label: "Modify Resources" },
  { kind: "setSwitch", label: "Set / Clear / Toggle Switch" },
  { kind: "centerView", label: "Center Camera on Location" },
  { kind: "victory", label: "Declare Victory" },
  { kind: "defeat", label: "Declare Defeat" },
  { kind: "preserveTrigger", label: "Preserve Trigger (Repeat)" },
  { kind: "comment", label: "Comment" },
];

function makeDefaultCondition(kind: TriggerCondition["kind"], state: EditorState): TriggerCondition {
  const firstLoc = state.map.locations?.[0]?.id ?? "";
  switch (kind) {
    case "always":
      return { kind: "always" };
    case "elapsedTime":
      return { kind: "elapsedTime", compare: "atLeast", seconds: 10 };
    case "bring":
      return {
        kind: "bring",
        playerId: 0,
        unitDefId: "any",
        locationId: firstLoc,
        compare: "atLeast",
        count: 1,
      };
    case "command":
      return {
        kind: "command",
        playerId: 0,
        entityDefId: "any_unit",
        compare: "atLeast",
        count: 5,
      };
    case "accumulate":
      return {
        kind: "accumulate",
        playerId: 0,
        resource: "food",
        compare: "atLeast",
        amount: 300,
      };
    case "deaths":
      return {
        kind: "deaths",
        playerId: 1,
        unitDefId: "any",
        compare: "atLeast",
        count: 3,
      };
    case "switchIs":
      return { kind: "switchIs", switchIndex: 1, state: "set" };
    case "seasonIs":
      return { kind: "seasonIs", seasonId: "winter" };
  }
}

function makeDefaultAction(kind: TriggerAction["kind"], state: EditorState): TriggerAction {
  const firstLoc = state.map.locations?.[0]?.id ?? "";
  const secondLoc = state.map.locations?.[1]?.id ?? firstLoc;
  switch (kind) {
    case "displayText":
      return { kind: "displayText", text: "New transmission message...", durationSeconds: 8 };
    case "createUnit":
      return {
        kind: "createUnit",
        playerId: 1,
        unitDefId: "neanderthal_club_breaker",
        count: 3,
        locationId: firstLoc,
      };
    case "removeUnitAtLocation":
      return {
        kind: "removeUnitAtLocation",
        playerId: 1,
        unitDefId: "any",
        locationId: firstLoc,
        count: 0,
      };
    case "killUnitAtLocation":
      return {
        kind: "killUnitAtLocation",
        playerId: 1,
        unitDefId: "any",
        locationId: firstLoc,
        count: 0,
      };
    case "orderUnits":
      return {
        kind: "orderUnits",
        playerId: 1,
        unitDefId: "any",
        fromLocationId: firstLoc,
        toLocationId: secondLoc,
        order: "attackMove",
      };
    case "setResources":
      return {
        kind: "setResources",
        playerId: 0,
        resource: "food",
        op: "add",
        amount: 200,
      };
    case "setSwitch":
      return { kind: "setSwitch", switchIndex: 1, op: "set" };
    case "victory":
      return { kind: "victory", playerId: 0 };
    case "defeat":
      return { kind: "defeat", playerId: 0 };
    case "centerView":
      return { kind: "centerView", locationId: firstLoc };
    case "preserveTrigger":
      return { kind: "preserveTrigger" };
    case "comment":
      return { kind: "comment", text: "Note..." };
  }
}

export function createTemplateTrigger(templateId: string, state: EditorState): MapTrigger | null {
  const locs = state.map.locations ?? [];
  const p1Loc = locs[0]?.id ?? "";
  const midLoc = locs[1]?.id ?? p1Loc;
  const p2Loc = locs[2]?.id ?? midLoc;
  const id = `trig_${Date.now()}_${Math.floor(Math.random() * 1000)}`;

  if (templateId === "briefing") {
    return {
      id,
      name: "Mission Briefing",
      enabled: true,
      players: [0],
      conditions: [{ kind: "elapsedTime", compare: "atLeast", seconds: 2 }],
      actions: [
        {
          kind: "displayText",
          text: "Mission Objective: Secure the river crossing and defeat the rival clan.",
          durationSeconds: 10,
        },
      ],
    };
  }
  if (templateId === "wave") {
    return {
      id,
      name: "Timed Enemy Wave (30s)",
      enabled: true,
      players: [1],
      cooldownSeconds: 30,
      conditions: [{ kind: "elapsedTime", compare: "atLeast", seconds: 30 }],
      actions: [
        { kind: "displayText", text: "Scouts report an enemy warband approaching!", durationSeconds: 6 },
        {
          kind: "createUnit",
          playerId: 1,
          unitDefId: "neanderthal_club_breaker",
          count: 3,
          locationId: p2Loc,
        },
        {
          kind: "orderUnits",
          playerId: 1,
          unitDefId: "any",
          fromLocationId: p2Loc,
          toLocationId: p1Loc,
          order: "attackMove",
        },
        { kind: "preserveTrigger" },
      ],
    };
  }
  if (templateId === "ambush") {
    return {
      id,
      name: "Ford Ambush",
      enabled: true,
      players: [0, 1],
      conditions: [
        {
          kind: "bring",
          playerId: 0,
          unitDefId: "any",
          locationId: midLoc,
          compare: "atLeast",
          count: 1,
        },
      ],
      actions: [
        { kind: "displayText", text: "Ambush! Rival hunters emerge from the brush!", durationSeconds: 7 },
        {
          kind: "createUnit",
          playerId: 1,
          unitDefId: "neanderthal_spearman",
          count: 2,
          locationId: midLoc,
        },
        { kind: "centerView", locationId: midLoc },
      ],
    };
  }
  if (templateId === "hold_victory") {
    return {
      id,
      name: "Capture Location Victory",
      enabled: true,
      players: [0],
      conditions: [
        {
          kind: "bring",
          playerId: 0,
          unitDefId: "any",
          locationId: midLoc,
          compare: "atLeast",
          count: 4,
        },
      ],
      actions: [
        { kind: "displayText", text: "You control the valley crossing! Victory is yours!", durationSeconds: 8 },
        { kind: "victory", playerId: 0 },
      ],
    };
  }
  return null;
}

function summarizeTrigger(trig: MapTrigger, state: EditorState): string {
  const locName = (id: string) =>
    state.map.locations?.find((l) => l.id === id)?.name ?? (id ? `"${id}"` : "<no location>");
  const pName = (pid: number) => `P${pid + 1}`;
  const cmp = (op: TriggerCompareOp) =>
    op === "atLeast" ? "≥" : op === "atMost" ? "≤" : "=";

  const conds = trig.conditions.map((c) => {
    switch (c.kind) {
      case "always":
        return "Always";
      case "elapsedTime":
        return `Elapsed time ${cmp(c.compare)} ${c.seconds}s`;
      case "bring":
        return `${pName(c.playerId)} brings ${cmp(c.compare)} ${c.count} ${c.unitDefId} to "${locName(c.locationId)}"`;
      case "command":
        return `${pName(c.playerId)} commands ${cmp(c.compare)} ${c.count} ${c.entityDefId}`;
      case "accumulate":
        return `${pName(c.playerId)} has ${cmp(c.compare)} ${c.amount} ${c.resource}`;
      case "deaths":
        return `${pName(c.playerId)} deaths of ${c.unitDefId} ${cmp(c.compare)} ${c.count}`;
      case "switchIs":
        return `Switch ${c.switchIndex} is ${c.state}`;
      case "seasonIs":
        return `Season is ${c.seasonId}`;
    }
  });

  const acts = trig.actions.map((a) => {
    switch (a.kind) {
      case "displayText":
        return `Display "${a.text}"`;
      case "createUnit":
        return `Create ${a.count} ${a.unitDefId} for ${pName(a.playerId)} at "${locName(a.locationId)}"`;
      case "removeUnitAtLocation":
        return `Remove ${a.count === 0 ? "all" : a.count} ${a.unitDefId} of ${pName(a.playerId)} at "${locName(a.locationId)}"`;
      case "killUnitAtLocation":
        return `Kill ${a.count === 0 ? "all" : a.count} ${a.unitDefId} of ${pName(a.playerId)} at "${locName(a.locationId)}"`;
      case "orderUnits":
        return `Order ${pName(a.playerId)} ${a.unitDefId} at "${locName(a.fromLocationId)}" → ${a.order} "${locName(a.toLocationId)}"`;
      case "setResources":
        return `${a.op} ${a.amount} ${a.resource} for ${pName(a.playerId)}`;
      case "setSwitch":
        return `${a.op} Switch ${a.switchIndex}`;
      case "victory":
        return `Victory for ${pName(a.playerId)}`;
      case "defeat":
        return `Defeat for ${pName(a.playerId)}`;
      case "centerView":
        return `Center camera on "${locName(a.locationId)}"`;
      case "preserveTrigger":
        return `Preserve Trigger`;
      case "comment":
        return `// ${a.text}`;
    }
  });

  return `IF ${conds.length ? conds.join(" AND ") : "(no conditions)"}\nTHEN ${acts.length ? acts.join("; ") : "(no actions)"}`;
}

function makeSelect(
  options: Array<{ value: string; label: string }>,
  current: string,
  onChange: (val: string) => void,
): HTMLSelectElement {
  const sel = document.createElement("select");
  sel.className = "input-sm";
  for (const opt of options) {
    const o = document.createElement("option");
    o.value = opt.value;
    o.textContent = opt.label;
    if (opt.value === current) o.selected = true;
    sel.appendChild(o);
  }
  sel.addEventListener("change", () => onChange(sel.value));
  return sel;
}

function makeNumberInput(
  val: number,
  min: number,
  max: number,
  onChange: (n: number) => void,
  widthPx = 68,
): HTMLInputElement {
  const inp = document.createElement("input");
  inp.type = "number";
  inp.className = "input-sm";
  inp.min = String(min);
  inp.max = String(max);
  inp.value = String(val);
  inp.style.width = `${widthPx}px`;
  inp.addEventListener("change", () => {
    const n = Number(inp.value);
    if (!Number.isNaN(n)) onChange(Math.max(min, Math.min(max, Math.floor(n))));
  });
  return inp;
}

export class TriggerModalController {
  private readonly modalEl = document.getElementById("trigger-modal")!;
  private readonly listEl = document.getElementById("trigger-list")!;
  private readonly detailEl = document.getElementById("trigger-detail")!;
  private readonly templateSelect = document.getElementById(
    "trigger-template-select",
  ) as HTMLSelectElement;

  private selectedIdx = 0;

  constructor(
    private readonly state: EditorState,
    private readonly onChanged: () => void,
  ) {
    document.getElementById("btn-close-triggers")!.addEventListener("click", () => this.close());
    document.getElementById("btn-add-trigger")!.addEventListener("click", () => {
      this.state.pushUndo();
      const idx = this.state.map.triggers!.length + 1;
      this.state.map.triggers!.push({
        id: `trig_${Date.now()}_${idx}`,
        name: `Trigger ${idx}`,
        enabled: true,
        players: [0],
        conditions: [{ kind: "elapsedTime", compare: "atLeast", seconds: 5 }],
        actions: [{ kind: "displayText", text: "Trigger fired!", durationSeconds: 6 }],
      });
      this.selectedIdx = this.state.map.triggers!.length - 1;
      this.render();
      this.onChanged();
    });

    this.templateSelect.addEventListener("change", () => {
      const tpl = this.templateSelect.value;
      this.templateSelect.value = "";
      if (!tpl) return;
      const created = createTemplateTrigger(tpl, this.state);
      if (!created) return;
      this.state.pushUndo();
      this.state.map.triggers!.push(created);
      this.selectedIdx = this.state.map.triggers!.length - 1;
      this.render();
      this.onChanged();
    });

    this.modalEl.addEventListener("click", (e) => {
      if (e.target === this.modalEl) this.close();
    });
  }

  open(): void {
    const triggers = this.state.map.triggers!;
    if (this.selectedIdx >= triggers.length) {
      this.selectedIdx = Math.max(0, triggers.length - 1);
    }
    this.modalEl.classList.remove("hidden");
    this.render();
  }

  close(): void {
    this.modalEl.classList.add("hidden");
    this.onChanged();
  }

  private render(): void {
    const triggers = this.state.map.triggers!;
    this.listEl.innerHTML = "";

    if (triggers.length === 0) {
      const empty = document.createElement("div");
      empty.className = "hint-box";
      empty.textContent = "No triggers yet. Click + New or pick a preset template above.";
      this.listEl.appendChild(empty);
      this.detailEl.innerHTML = `<div class="hint-box">Create a trigger to define Brood War-style conditions (Elapsed Time, Bring Units, Deaths, Switches) and actions (Display Text, Spawn Units, Order Units, Victory/Defeat).</div>`;
      return;
    }

    if (this.selectedIdx < 0 || this.selectedIdx >= triggers.length) {
      this.selectedIdx = 0;
    }

    triggers.forEach((trig, i) => {
      const row = document.createElement("div");
      row.className = `trig-item${i === this.selectedIdx ? " active" : ""}${trig.enabled ? "" : " disabled"}`;
      const name = document.createElement("span");
      name.className = "trig-item-name";
      name.textContent = `${trig.enabled ? "" : "[OFF] "}${trig.name}`;
      row.appendChild(name);

      const del = document.createElement("button");
      del.className = "btn btn-xs btn-danger";
      del.type = "button";
      del.textContent = "×";
      del.title = "Delete trigger";
      del.addEventListener("click", (e) => {
        e.stopPropagation();
        this.state.pushUndo();
        triggers.splice(i, 1);
        this.selectedIdx = Math.max(0, Math.min(this.selectedIdx, triggers.length - 1));
        this.render();
        this.onChanged();
      });
      row.appendChild(del);

      row.addEventListener("click", () => {
        this.selectedIdx = i;
        this.render();
      });
      this.listEl.appendChild(row);
    });

    this.renderDetail(triggers[this.selectedIdx]!);
  }

  private renderDetail(trig: MapTrigger): void {
    this.detailEl.innerHTML = "";

    const playerOpts = [
      { value: "0", label: "Player 1" },
      { value: "1", label: "Player 2" },
    ];
    const compareOpts = (Object.keys(COMPARE_LABELS) as TriggerCompareOp[]).map((k) => ({
      value: k,
      label: COMPARE_LABELS[k],
    }));
    const locOpts =
      (this.state.map.locations ?? []).length > 0
        ? this.state.map.locations!.map((l) => ({ value: l.id, label: l.name }))
        : [{ value: "", label: "(Draw a Location first)" }];
    const unitOpts = [
      { value: "any", label: "Any Unit" },
      ...getAllUnitDefs().map((u) => ({ value: u.id, label: `${u.name} (${u.faction})` })),
    ];
    const entityOpts = [
      { value: "any_unit", label: "Any Unit" },
      { value: "any_building", label: "Any Building" },
      ...getAllUnitDefs().map((u) => ({ value: u.id, label: `Unit: ${u.name}` })),
      ...getAllBuildingDefs().map((b) => ({ value: b.id, label: `Bldg: ${b.name}` })),
    ];
    const resOpts: Array<{ value: ResourceType; label: string }> = [
      { value: "food", label: "Food" },
      { value: "timber", label: "Timber" },
      { value: "flint", label: "Flint" },
    ];
    const switchOpts = Array.from({ length: 16 }, (_, idx) => ({
      value: String(idx + 1),
      label: this.state.map.switchNames?.[idx + 1] || `Switch ${idx + 1}`,
    }));

    // Header row: Name, Enabled, Cooldown
    const meta = document.createElement("div");
    meta.className = "field-row";

    const nameInput = document.createElement("input");
    nameInput.type = "text";
    nameInput.value = trig.name;
    nameInput.style.flex = "1";
    nameInput.addEventListener("input", () => {
      trig.name = nameInput.value;
      const activeItem = this.listEl.querySelector(".trig-item.active .trig-item-name");
      if (activeItem) activeItem.textContent = `${trig.enabled ? "" : "[OFF] "}${trig.name}`;
      this.onChanged();
    });
    meta.appendChild(nameInput);

    const enabledLbl = document.createElement("label");
    enabledLbl.className = "checkbox-label";
    const enabledCb = document.createElement("input");
    enabledCb.type = "checkbox";
    enabledCb.checked = trig.enabled;
    enabledCb.addEventListener("change", () => {
      trig.enabled = enabledCb.checked;
      this.render();
      this.onChanged();
    });
    enabledLbl.append(enabledCb, "Enabled");
    meta.appendChild(enabledLbl);

    const cdSpan = document.createElement("span");
    cdSpan.className = "mono";
    cdSpan.textContent = "Cooldown(s):";
    const cdInp = makeNumberInput(trig.cooldownSeconds ?? 0, 0, 3600, (n) => {
      trig.cooldownSeconds = n > 0 ? n : undefined;
      this.onChanged();
    }, 58);
    meta.append(cdSpan, cdInp);
    this.detailEl.appendChild(meta);

    // Conditions section
    const condSec = document.createElement("div");
    condSec.className = "trig-section";
    const condHead = document.createElement("div");
    condHead.className = "trig-section-head";
    condHead.innerHTML = `<span>Conditions (ALL must be true)</span>`;
    const addCondBtn = document.createElement("button");
    addCondBtn.className = "btn btn-xs btn-accent";
    addCondBtn.type = "button";
    addCondBtn.textContent = "+ Add Condition";
    addCondBtn.addEventListener("click", () => {
      this.state.pushUndo();
      trig.conditions.push(makeDefaultCondition("elapsedTime", this.state));
      this.render();
      this.onChanged();
    });
    condHead.appendChild(addCondBtn);
    condSec.appendChild(condHead);

    trig.conditions.forEach((cond, ci) => {
      const row = document.createElement("div");
      row.className = "trig-rule-row";

      row.appendChild(
        makeSelect(
          CONDITION_TYPES.map((c) => ({ value: c.kind, label: c.label })),
          cond.kind,
          (newKind) => {
            this.state.pushUndo();
            trig.conditions[ci] = makeDefaultCondition(
              newKind as TriggerCondition["kind"],
              this.state,
            );
            this.render();
            this.onChanged();
          },
        ),
      );

      if (cond.kind === "elapsedTime") {
        row.appendChild(
          makeSelect(compareOpts, cond.compare, (v) => {
            cond.compare = v as TriggerCompareOp;
            this.renderSummary();
          }),
        );
        row.appendChild(
          makeNumberInput(cond.seconds, 0, 9999, (n) => {
            cond.seconds = n;
            this.renderSummary();
          }),
        );
        row.append("sec");
      } else if (cond.kind === "bring") {
        row.appendChild(
          makeSelect(playerOpts, String(cond.playerId), (v) => {
            cond.playerId = Number(v);
            this.renderSummary();
          }),
        );
        row.appendChild(
          makeSelect(compareOpts, cond.compare, (v) => {
            cond.compare = v as TriggerCompareOp;
            this.renderSummary();
          }),
        );
        row.appendChild(
          makeNumberInput(cond.count, 0, 200, (n) => {
            cond.count = n;
            this.renderSummary();
          }, 56),
        );
        row.appendChild(
          makeSelect(unitOpts, cond.unitDefId, (v) => {
            cond.unitDefId = v;
            this.renderSummary();
          }),
        );
        row.append("in");
        row.appendChild(
          makeSelect(locOpts, cond.locationId, (v) => {
            cond.locationId = v;
            this.renderSummary();
          }),
        );
      } else if (cond.kind === "command") {
        row.appendChild(
          makeSelect(playerOpts, String(cond.playerId), (v) => {
            cond.playerId = Number(v);
            this.renderSummary();
          }),
        );
        row.appendChild(
          makeSelect(compareOpts, cond.compare, (v) => {
            cond.compare = v as TriggerCompareOp;
            this.renderSummary();
          }),
        );
        row.appendChild(
          makeNumberInput(cond.count, 0, 200, (n) => {
            cond.count = n;
            this.renderSummary();
          }, 56),
        );
        row.appendChild(
          makeSelect(entityOpts, cond.entityDefId, (v) => {
            cond.entityDefId = v;
            this.renderSummary();
          }),
        );
      } else if (cond.kind === "accumulate") {
        row.appendChild(
          makeSelect(playerOpts, String(cond.playerId), (v) => {
            cond.playerId = Number(v);
            this.renderSummary();
          }),
        );
        row.appendChild(
          makeSelect(compareOpts, cond.compare, (v) => {
            cond.compare = v as TriggerCompareOp;
            this.renderSummary();
          }),
        );
        row.appendChild(
          makeNumberInput(cond.amount, 0, 99999, (n) => {
            cond.amount = n;
            this.renderSummary();
          }),
        );
        row.appendChild(
          makeSelect(resOpts, cond.resource, (v) => {
            cond.resource = v as ResourceType;
            this.renderSummary();
          }),
        );
      } else if (cond.kind === "deaths") {
        row.appendChild(
          makeSelect(playerOpts, String(cond.playerId), (v) => {
            cond.playerId = Number(v);
            this.renderSummary();
          }),
        );
        row.appendChild(
          makeSelect(compareOpts, cond.compare, (v) => {
            cond.compare = v as TriggerCompareOp;
            this.renderSummary();
          }),
        );
        row.appendChild(
          makeNumberInput(cond.count, 0, 999, (n) => {
            cond.count = n;
            this.renderSummary();
          }, 56),
        );
        row.appendChild(
          makeSelect(unitOpts, cond.unitDefId, (v) => {
            cond.unitDefId = v;
            this.renderSummary();
          }),
        );
      } else if (cond.kind === "switchIs") {
        row.appendChild(
          makeSelect(switchOpts, String(cond.switchIndex), (v) => {
            cond.switchIndex = Number(v);
            this.renderSummary();
          }),
        );
        row.appendChild(
          makeSelect(
            [
              { value: "set", label: "is Set" },
              { value: "cleared", label: "is Cleared" },
            ],
            cond.state,
            (v) => {
              cond.state = v as "set" | "cleared";
              this.renderSummary();
            },
          ),
        );
      } else if (cond.kind === "seasonIs") {
        row.appendChild(
          makeSelect(
            [
              { value: "spring", label: "Spring" },
              { value: "summer", label: "Summer" },
              { value: "autumn", label: "Autumn" },
              { value: "winter", label: "Winter" },
            ],
            cond.seasonId,
            (v) => {
              cond.seasonId = v as "spring" | "summer" | "autumn" | "winter";
              this.renderSummary();
            },
          ),
        );
      }

      const delBtn = document.createElement("button");
      delBtn.className = "btn btn-xs btn-danger rule-del";
      delBtn.type = "button";
      delBtn.textContent = "×";
      delBtn.addEventListener("click", () => {
        this.state.pushUndo();
        trig.conditions.splice(ci, 1);
        this.render();
        this.onChanged();
      });
      row.appendChild(delBtn);
      condSec.appendChild(row);
    });
    this.detailEl.appendChild(condSec);

    // Actions section
    const actSec = document.createElement("div");
    actSec.className = "trig-section";
    const actHead = document.createElement("div");
    actHead.className = "trig-section-head";
    actHead.innerHTML = `<span>Actions (Executed in order)</span>`;
    const addActBtn = document.createElement("button");
    addActBtn.className = "btn btn-xs btn-accent";
    addActBtn.type = "button";
    addActBtn.textContent = "+ Add Action";
    addActBtn.addEventListener("click", () => {
      this.state.pushUndo();
      trig.actions.push(makeDefaultAction("displayText", this.state));
      this.render();
      this.onChanged();
    });
    actHead.appendChild(addActBtn);
    actSec.appendChild(actHead);

    const concreteUnitOpts = getAllUnitDefs().map((u) => ({
      value: u.id,
      label: `${u.name} (${u.faction})`,
    }));

    trig.actions.forEach((act, ai) => {
      const row = document.createElement("div");
      row.className = "trig-rule-row";

      row.appendChild(
        makeSelect(
          ACTION_TYPES.map((a) => ({ value: a.kind, label: a.label })),
          act.kind,
          (newKind) => {
            this.state.pushUndo();
            trig.actions[ai] = makeDefaultAction(
              newKind as TriggerAction["kind"],
              this.state,
            );
            this.render();
            this.onChanged();
          },
        ),
      );

      if (act.kind === "displayText") {
        const txt = document.createElement("input");
        txt.type = "text";
        txt.className = "input-sm";
        txt.value = act.text;
        txt.style.flex = "1";
        txt.style.minWidth = "180px";
        txt.addEventListener("input", () => {
          act.text = txt.value;
          this.renderSummary();
        });
        row.appendChild(txt);
        row.appendChild(
          makeNumberInput(act.durationSeconds ?? 8, 1, 60, (n) => {
            act.durationSeconds = n;
          }, 50),
        );
        row.append("s");
      } else if (act.kind === "createUnit") {
        row.appendChild(
          makeNumberInput(act.count, 1, 50, (n) => {
            act.count = n;
            this.renderSummary();
          }, 52),
        );
        row.appendChild(
          makeSelect(concreteUnitOpts, act.unitDefId, (v) => {
            act.unitDefId = v;
            this.renderSummary();
          }),
        );
        row.append("for");
        row.appendChild(
          makeSelect(playerOpts, String(act.playerId), (v) => {
            act.playerId = Number(v);
            this.renderSummary();
          }),
        );
        row.append("at");
        row.appendChild(
          makeSelect(locOpts, act.locationId, (v) => {
            act.locationId = v;
            this.renderSummary();
          }),
        );
      } else if (act.kind === "removeUnitAtLocation" || act.kind === "killUnitAtLocation") {
        row.appendChild(
          makeSelect(playerOpts, String(act.playerId), (v) => {
            act.playerId = Number(v);
            this.renderSummary();
          }),
        );
        row.appendChild(
          makeSelect(unitOpts, act.unitDefId, (v) => {
            act.unitDefId = v;
            this.renderSummary();
          }),
        );
        row.append("at");
        row.appendChild(
          makeSelect(locOpts, act.locationId, (v) => {
            act.locationId = v;
            this.renderSummary();
          }),
        );
        row.append("qty(0=all):");
        row.appendChild(
          makeNumberInput(act.count, 0, 100, (n) => {
            act.count = n;
            this.renderSummary();
          }, 52),
        );
      } else if (act.kind === "orderUnits") {
        row.appendChild(
          makeSelect(playerOpts, String(act.playerId), (v) => {
            act.playerId = Number(v);
            this.renderSummary();
          }),
        );
        row.appendChild(
          makeSelect(unitOpts, act.unitDefId, (v) => {
            act.unitDefId = v;
            this.renderSummary();
          }),
        );
        row.append("from");
        row.appendChild(
          makeSelect(locOpts, act.fromLocationId, (v) => {
            act.fromLocationId = v;
            this.renderSummary();
          }),
        );
        row.appendChild(
          makeSelect(
            [
              { value: "move", label: "Move to" },
              { value: "attackMove", label: "Attack-Move to" },
              { value: "patrol", label: "Patrol to" },
            ],
            act.order,
            (v) => {
              act.order = v as "move" | "attackMove" | "patrol";
              this.renderSummary();
            },
          ),
        );
        row.appendChild(
          makeSelect(locOpts, act.toLocationId, (v) => {
            act.toLocationId = v;
            this.renderSummary();
          }),
        );
      } else if (act.kind === "setResources") {
        row.appendChild(
          makeSelect(playerOpts, String(act.playerId), (v) => {
            act.playerId = Number(v);
            this.renderSummary();
          }),
        );
        row.appendChild(
          makeSelect(
            [
              { value: "add", label: "Add" },
              { value: "subtract", label: "Subtract" },
              { value: "set", label: "Set to" },
            ],
            act.op,
            (v) => {
              act.op = v as "set" | "add" | "subtract";
              this.renderSummary();
            },
          ),
        );
        row.appendChild(
          makeNumberInput(act.amount, 0, 99999, (n) => {
            act.amount = n;
            this.renderSummary();
          }),
        );
        row.appendChild(
          makeSelect(resOpts, act.resource, (v) => {
            act.resource = v as ResourceType;
            this.renderSummary();
          }),
        );
      } else if (act.kind === "setSwitch") {
        row.appendChild(
          makeSelect(
            [
              { value: "set", label: "Set" },
              { value: "clear", label: "Clear" },
              { value: "toggle", label: "Toggle" },
            ],
            act.op,
            (v) => {
              act.op = v as "set" | "clear" | "toggle";
              this.renderSummary();
            },
          ),
        );
        row.appendChild(
          makeSelect(switchOpts, String(act.switchIndex), (v) => {
            act.switchIndex = Number(v);
            this.renderSummary();
          }),
        );
      } else if (act.kind === "victory" || act.kind === "defeat") {
        row.appendChild(
          makeSelect(playerOpts, String(act.playerId), (v) => {
            act.playerId = Number(v);
            this.renderSummary();
          }),
        );
      } else if (act.kind === "centerView") {
        row.appendChild(
          makeSelect(locOpts, act.locationId, (v) => {
            act.locationId = v;
            this.renderSummary();
          }),
        );
      } else if (act.kind === "comment") {
        const txt = document.createElement("input");
        txt.type = "text";
        txt.className = "input-sm";
        txt.value = act.text;
        txt.style.flex = "1";
        txt.addEventListener("input", () => {
          act.text = txt.value;
          this.renderSummary();
        });
        row.appendChild(txt);
      }

      const delBtn = document.createElement("button");
      delBtn.className = "btn btn-xs btn-danger rule-del";
      delBtn.type = "button";
      delBtn.textContent = "×";
      delBtn.addEventListener("click", () => {
        this.state.pushUndo();
        trig.actions.splice(ai, 1);
        this.render();
        this.onChanged();
      });
      row.appendChild(delBtn);
      actSec.appendChild(row);
    });
    this.detailEl.appendChild(actSec);

    // Summary preview
    const sum = document.createElement("div");
    sum.id = "trig-summary-box";
    sum.className = "trig-summary";
    sum.textContent = summarizeTrigger(trig, this.state);
    this.detailEl.appendChild(sum);
  }

  private renderSummary(): void {
    const trig = this.state.map.triggers?.[this.selectedIdx];
    const box = document.getElementById("trig-summary-box");
    if (trig && box) {
      box.textContent = summarizeTrigger(trig, this.state);
    }
    this.onChanged();
  }
}

export class ScenarioModalController {
  private readonly modalEl = document.getElementById("scenario-modal")!;
  private readonly bodyEl = document.getElementById("scenario-body")!;

  constructor(
    private readonly state: EditorState,
    private readonly onChanged: () => void,
  ) {
    document.getElementById("btn-close-scenario")!.addEventListener("click", () => this.close());
    this.modalEl.addEventListener("click", (e) => {
      if (e.target === this.modalEl) this.close();
    });
  }

  open(): void {
    this.modalEl.classList.remove("hidden");
    this.render();
  }

  close(): void {
    this.modalEl.classList.add("hidden");
    this.onChanged();
  }

  private render(): void {
    const map = this.state.map;
    this.bodyEl.innerHTML = "";
    const wrap = document.createElement("div");
    wrap.className = "form-stack";

    // Map Name
    const nameField = document.createElement("label");
    nameField.className = "field";
    nameField.innerHTML = `<span>Scenario Name</span>`;
    const nameInp = document.createElement("input");
    nameInp.type = "text";
    nameInp.value = map.name;
    nameInp.addEventListener("input", () => {
      map.name = nameInp.value;
      this.onChanged();
    });
    nameField.appendChild(nameInp);
    wrap.appendChild(nameField);

    // Description
    const descField = document.createElement("label");
    descField.className = "field";
    descField.innerHTML = `<span>Description</span>`;
    const descInp = document.createElement("textarea");
    descInp.rows = 2;
    descInp.value = map.description ?? "";
    descInp.addEventListener("input", () => {
      map.description = descInp.value;
    });
    descField.appendChild(descInp);
    wrap.appendChild(descField);

    // Custom Victory checkbox
    const vicLbl = document.createElement("label");
    vicLbl.className = "checkbox-label";
    const vicCb = document.createElement("input");
    vicCb.type = "checkbox";
    vicCb.checked = map.useCustomVictory === true;
    vicCb.addEventListener("change", () => {
      map.useCustomVictory = vicCb.checked;
    });
    vicLbl.append(vicCb, "Use Custom Trigger Victory Only (disable default melee elimination)");
    wrap.appendChild(vicLbl);

    // Players
    for (const p of map.players!) {
      const card = document.createElement("div");
      card.className = "player-card";
      const sw = p.id === 0 ? "swatch-p0" : "swatch-p1";
      card.innerHTML = `<h3><span class="swatch ${sw}"></span> Player ${p.id + 1}</h3>`;

      const row = document.createElement("div");
      row.className = "field-row";

      const facSel = makeSelect(
        [
          { value: "sapiens", label: "Homo sapiens" },
          { value: "neanderthal", label: "Homo neanderthalensis" },
          { value: "denisovan", label: "Denisovans" },
        ],
        p.faction,
        (v) => {
          p.faction = v as FactionId;
        },
      );
      row.append("Clan:", facSel);

      const ctrlSel = makeSelect(
        [
          { value: "human", label: "Human" },
          { value: "ai", label: "Computer AI" },
        ],
        p.isAI ? "ai" : "human",
        (v) => {
          p.isAI = v === "ai";
        },
      );
      row.append("Control:", ctrlSel);

      const baseLbl = document.createElement("label");
      baseLbl.className = "checkbox-label";
      const baseCb = document.createElement("input");
      baseCb.type = "checkbox";
      baseCb.checked = p.spawnDefaultBase ?? true;
      baseCb.addEventListener("change", () => {
        p.spawnDefaultBase = baseCb.checked;
      });
      baseLbl.append(baseCb, "Spawn Default Hearth + Workers");
      row.appendChild(baseLbl);
      card.appendChild(row);

      const resGrid = document.createElement("div");
      resGrid.className = "res-inputs";
      const sr = (p.startingResources ??= { food: 160, timber: 160, flint: 60 });
      for (const rk of ["food", "timber", "flint"] as ResourceType[]) {
        const rf = document.createElement("label");
        rf.className = "field";
        rf.innerHTML = `<span>Start ${rk[0]!.toUpperCase() + rk.slice(1)}</span>`;
        const ri = makeNumberInput(sr[rk], 0, 99999, (n) => {
          sr[rk] = n;
        }, 100);
        rf.appendChild(ri);
        resGrid.appendChild(rf);
      }
      card.appendChild(resGrid);
      wrap.appendChild(card);
    }

    this.bodyEl.appendChild(wrap);
  }
}
