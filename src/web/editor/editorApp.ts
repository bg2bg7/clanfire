import type { TerrainType } from "../../data/schema.ts";
import { SpriteAtlas } from "../../render/atlas.ts";
import { TILE_PX } from "../../render/camera.ts";
import { validateCustomMapDef } from "../../sim/triggers.ts";
import { EditorCanvasRenderer, type EditorViewport } from "./editorCanvas.ts";
import {
  ALL_TERRAINS,
  EDITOR_STORAGE_KEY,
  EditorState,
  createBlankMap,
  createRiverValleyTemplate,
  findBuildingDef,
  findUnitDef,
  getAllBuildingDefs,
  getAllUnitDefs,
  type BrushSize,
  type EditorLayer,
} from "./editorState.ts";
import { ScenarioModalController, TriggerModalController } from "./triggerEditor.ts";
import { startVersionCheck } from "../versionCheck.ts";

class ClanfireEditorApp {
  private readonly canvas = document.getElementById("editor-canvas") as HTMLCanvasElement;
  private readonly ctx = this.canvas.getContext("2d")!;
  private readonly minimapCanvas = document.getElementById("editor-minimap") as HTMLCanvasElement;
  private readonly minimapCtx = this.minimapCanvas.getContext("2d")!;

  private readonly paletteTitle = document.getElementById("palette-title")!;
  private readonly paletteHint = document.getElementById("palette-hint")!;
  private readonly paletteBody = document.getElementById("palette-body")!;
  private readonly inspectorWrap = document.getElementById("inspector-wrap")!;
  private readonly inspectorBody = document.getElementById("inspector-body")!;
  private readonly toastEl = document.getElementById("toast-banner")!;

  private readonly atlas = new SpriteAtlas();
  private readonly renderer = new EditorCanvasRenderer(this.atlas);
  private readonly state: EditorState;
  private readonly triggerModal: TriggerModalController;
  private readonly scenarioModal: ScenarioModalController;

  private readonly vp: EditorViewport = {
    camX: 0,
    camY: 0,
    hoverTx: 0,
    hoverTy: 0,
    hoverInside: false,
    locDragStart: null,
  };

  private isPainting = false;
  private isPanning = false;
  private isMinimapDragging = false;
  private panStartClientX = 0;
  private panStartClientY = 0;
  private panStartCamX = 0;
  private panStartCamY = 0;
  private lastPaintTile = "";
  private toastTimer: number | null = null;
  private readonly keysDown = new Set<string>();

  constructor() {
    startVersionCheck({
      containerSelector: ".tb-actions",
      isMidSession: () => true,
    });
    let initialMap = createRiverValleyTemplate();
    try {
      const saved = localStorage.getItem(EDITOR_STORAGE_KEY);
      if (saved) {
        const parsed = validateCustomMapDef(JSON.parse(saved));
        if (parsed) initialMap = parsed;
      }
    } catch {
      // Fallback to template
    }

    this.state = new EditorState(initialMap);
    this.triggerModal = new TriggerModalController(this.state, () => this.onStateChanged());
    this.scenarioModal = new ScenarioModalController(this.state, () => this.onStateChanged());

    this.bindTopBar();
    this.bindToolbar();
    this.bindCanvasEvents();
    this.bindMinimapEvents();
    this.bindKeyboard();

    this.resizeCanvas();
    window.addEventListener("resize", () => this.resizeCanvas());

    this.renderPalette();
    this.renderInspector();
    this.syncHeaderAndStatus();

    requestAnimationFrame(() => this.frame());
  }

  private showToast(msg: string): void {
    this.toastEl.textContent = msg;
    this.toastEl.classList.remove("hidden");
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.add("hidden");
    }, 2400);
  }

  private saveToStorage(): void {
    try {
      localStorage.setItem(EDITOR_STORAGE_KEY, JSON.stringify(this.state.map));
    } catch {
      // Ignore storage quota errors
    }
  }

  private onStateChanged(): void {
    this.saveToStorage();
    this.renderPalette();
    this.renderInspector();
    this.syncHeaderAndStatus();
  }

  private makeSpriteThumb(spriteKey: string): HTMLCanvasElement {
    const c = document.createElement("canvas");
    c.width = 24;
    c.height = 24;
    const ctx = c.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;
    const region = this.atlas.getRegion(spriteKey);
    if (region) {
      ctx.drawImage(this.atlas.canvas, region.x, region.y, region.w, region.h, 0, 0, 24, 24);
    }
    return c;
  }

  private bindTopBar(): void {
    const newMapModal = document.getElementById("newmap-modal")!;
    document.getElementById("btn-new-map")!.addEventListener("click", () => {
      newMapModal.classList.remove("hidden");
    });
    document.getElementById("btn-close-newmap")!.addEventListener("click", () => {
      newMapModal.classList.add("hidden");
    });
    newMapModal.addEventListener("click", (e) => {
      if (e.target === newMapModal) newMapModal.classList.add("hidden");
    });
    document.getElementById("btn-confirm-newmap")!.addEventListener("click", () => {
      const name = (document.getElementById("newmap-name") as HTMLInputElement).value;
      const size = Number((document.getElementById("newmap-size") as HTMLSelectElement).value) || 64;
      const baseTerrain = (document.getElementById("newmap-terrain") as HTMLSelectElement)
        .value as TerrainType;
      this.state.pushUndo();
      this.state.map = createBlankMap(name, size, baseTerrain);
      this.state.selected = null;
      this.vp.camX = 0;
      this.vp.camY = 0;
      newMapModal.classList.add("hidden");
      this.onStateChanged();
      this.showToast(`Created ${size}×${size} map "${this.state.map.name}"`);
    });

    document.getElementById("btn-load-template")!.addEventListener("click", () => {
      this.state.pushUndo();
      this.state.map = createRiverValleyTemplate();
      this.state.selected = null;
      this.vp.camX = 0;
      this.vp.camY = 0;
      this.onStateChanged();
      this.showToast("Loaded River Valley template");
    });

    const fileInput = document.getElementById("file-import") as HTMLInputElement;
    document.getElementById("btn-import")!.addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("change", async () => {
      const file = fileInput.files?.[0];
      fileInput.value = "";
      if (!file) return;
      const text = await file.text();
      if (this.state.importJson(text)) {
        this.vp.camX = 0;
        this.vp.camY = 0;
        this.onStateChanged();
        this.showToast(`Imported "${this.state.map.name}"`);
      } else {
        this.showToast("Invalid Clanfire map JSON file");
      }
    });

    document.getElementById("btn-export")!.addEventListener("click", () => {
      const blob = new Blob([this.state.exportJson()], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const safeName = this.state.map.name.toLowerCase().replace(/[^a-z0-9]+/g, "_") || "clanfire_map";
      a.href = url;
      a.download = `${safeName}.clanmap.json`;
      a.click();
      URL.revokeObjectURL(url);
      this.showToast(`Exported ${safeName}.clanmap.json`);
    });

    document.getElementById("btn-undo")!.addEventListener("click", () => {
      if (this.state.undo()) {
        this.onStateChanged();
        this.showToast("Undone");
      }
    });
    document.getElementById("btn-redo")!.addEventListener("click", () => {
      if (this.state.redo()) {
        this.onStateChanged();
        this.showToast("Redone");
      }
    });

    document.getElementById("btn-scenario")!.addEventListener("click", () => {
      this.scenarioModal.open();
    });
    document.getElementById("btn-triggers")!.addEventListener("click", () => {
      this.triggerModal.open();
    });
    document.getElementById("btn-play-map")!.addEventListener("click", () => {
      this.saveToStorage();
      window.location.href = "./?customMap=editor";
    });
    document.getElementById("btn-delete-selected")!.addEventListener("click", () => {
      if (this.state.deleteSelected()) {
        this.onStateChanged();
      }
    });
  }

  private bindToolbar(): void {
    document.querySelectorAll<HTMLButtonElement>(".layer-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const layer = btn.dataset.layer as EditorLayer;
        this.setLayer(layer);
      });
    });

    document.querySelectorAll<HTMLButtonElement>(".owner-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.state.owner = Number(btn.dataset.owner) || 0;
        document.querySelectorAll<HTMLButtonElement>(".owner-btn").forEach((b) => {
          b.classList.toggle("active", Number(b.dataset.owner) === this.state.owner);
        });
      });
    });

    const btnGrid = document.getElementById("btn-grid")!;
    btnGrid.addEventListener("click", () => {
      this.state.showGrid = !this.state.showGrid;
      btnGrid.classList.toggle("active", this.state.showGrid);
    });

    const btnLocs = document.getElementById("btn-locs-vis")!;
    btnLocs.addEventListener("click", () => {
      this.state.showLocations = !this.state.showLocations;
      btnLocs.classList.toggle("active", this.state.showLocations);
    });

    document.getElementById("btn-zoom-out")!.addEventListener("click", () => this.adjustZoom(-0.25));
    document.getElementById("btn-zoom-in")!.addEventListener("click", () => this.adjustZoom(0.25));
  }

  private setLayer(layer: EditorLayer): void {
    this.state.layer = layer;
    this.vp.locDragStart = null;
    document.querySelectorAll<HTMLButtonElement>(".layer-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.layer === layer);
    });
    this.renderPalette();
  }

  private adjustZoom(delta: number): void {
    const next = Math.max(0.5, Math.min(2, Math.round((this.state.zoom + delta) * 4) / 4));
    this.state.zoom = next;
    this.clampCamera();
    document.getElementById("zoom-label")!.textContent = `${Math.round(next * 100)}%`;
  }

  private renderPalette(): void {
    this.paletteBody.innerHTML = "";
    const layer = this.state.layer;

    if (layer === "terrain") {
      this.paletteTitle.textContent = "Terrain Brush";
      this.paletteHint.textContent = "Click / Drag";

      const brushTitle = document.createElement("div");
      brushTitle.className = "palette-section-title";
      brushTitle.textContent = "Brush Size";
      this.paletteBody.appendChild(brushTitle);

      const brushRow = document.createElement("div");
      brushRow.className = "brush-row";
      const sizes: Array<{ val: BrushSize; label: string }> = [
        { val: 1, label: "1×1" },
        { val: 2, label: "2×2" },
        { val: 3, label: "3×3" },
        { val: 5, label: "5×5" },
        { val: "fill", label: "Fill" },
      ];
      for (const s of sizes) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = `btn btn-xs${this.state.brushSize === s.val ? " active" : ""}`;
        b.textContent = s.label;
        b.addEventListener("click", () => {
          this.state.brushSize = s.val;
          this.renderPalette();
        });
        brushRow.appendChild(b);
      }
      this.paletteBody.appendChild(brushRow);

      const tileTitle = document.createElement("div");
      tileTitle.className = "palette-section-title";
      tileTitle.textContent = "Terrain Tiles";
      this.paletteBody.appendChild(tileTitle);

      const grid = document.createElement("div");
      grid.className = "palette-grid";
      for (const t of ALL_TERRAINS) {
        const item = document.createElement("button");
        item.type = "button";
        item.className = `palette-item${this.state.terrainBrush === t.id ? " active" : ""}`;
        item.appendChild(this.makeSpriteThumb(t.spriteKey));
        const meta = document.createElement("span");
        meta.className = "palette-item-meta";
        meta.innerHTML = `<span class="palette-item-name">${t.label}</span>`;
        item.appendChild(meta);
        item.addEventListener("click", () => {
          this.state.terrainBrush = t.id;
          this.renderPalette();
        });
        grid.appendChild(item);
      }
      this.paletteBody.appendChild(grid);
      return;
    }

    if (layer === "resources") {
      this.paletteTitle.textContent = "Resource Nodes";
      this.paletteHint.textContent = "Click to place";

      const grid = document.createElement("div");
      grid.className = "palette-grid";
      const nodes: Array<{ id: "food" | "flint"; label: string; sprite: string }> = [
        { id: "food", label: "Food Patch", sprite: "res_food" },
        { id: "flint", label: "Flint Outcrop", sprite: "res_flint" },
      ];
      for (const n of nodes) {
        const item = document.createElement("button");
        item.type = "button";
        item.className = `palette-item${this.state.resourceType === n.id ? " active" : ""}`;
        item.appendChild(this.makeSpriteThumb(n.sprite));
        const meta = document.createElement("span");
        meta.className = "palette-item-meta";
        meta.innerHTML = `<span class="palette-item-name">${n.label}</span>`;
        item.appendChild(meta);
        item.addEventListener("click", () => {
          this.state.resourceType = n.id;
          this.renderPalette();
        });
        grid.appendChild(item);
      }
      this.paletteBody.appendChild(grid);

      const amtField = document.createElement("label");
      amtField.className = "field";
      amtField.innerHTML = `<span>Richness Amount</span>`;
      const amtInp = document.createElement("input");
      amtInp.type = "number";
      amtInp.min = "50";
      amtInp.max = "5000";
      amtInp.step = "50";
      amtInp.value = String(this.state.resourceAmount);
      amtInp.addEventListener("change", () => {
        const n = Number(amtInp.value);
        if (!Number.isNaN(n) && n >= 50) this.state.resourceAmount = Math.floor(n);
      });
      amtField.appendChild(amtInp);
      this.paletteBody.appendChild(amtField);
      return;
    }

    if (layer === "units") {
      this.paletteTitle.textContent = "Place Units";
      this.paletteHint.textContent = "Click map";

      const factionLabels: Array<{ id: "sapiens" | "neanderthal" | "denisovan"; label: string }> = [
        { id: "sapiens", label: "Homo sapiens" },
        { id: "neanderthal", label: "Homo neanderthalensis" },
        { id: "denisovan", label: "Denisovans" },
      ];
      for (const fac of factionLabels) {
        const title = document.createElement("div");
        title.className = "palette-section-title";
        title.textContent = fac.label;
        this.paletteBody.appendChild(title);

        const list = document.createElement("div");
        list.className = "palette-list";
        for (const u of getAllUnitDefs().filter((d) => d.faction === fac.id)) {
          const item = document.createElement("button");
          item.type = "button";
          item.className = `palette-item${this.state.unitDefId === u.id ? " active" : ""}`;
          item.appendChild(this.makeSpriteThumb(u.spriteKey));
          const meta = document.createElement("span");
          meta.className = "palette-item-meta";
          meta.innerHTML = `<span class="palette-item-name">${u.name}</span><span class="palette-item-sub">HP ${u.maxHp} · DMG ${u.damage}</span>`;
          item.appendChild(meta);
          item.addEventListener("click", () => {
            this.state.unitDefId = u.id;
            this.renderPalette();
          });
          list.appendChild(item);
        }
        this.paletteBody.appendChild(list);
      }
      return;
    }

    if (layer === "buildings") {
      this.paletteTitle.textContent = "Place Buildings";
      this.paletteHint.textContent = "Click valid ground";

      const factionLabels: Array<{ id: "sapiens" | "neanderthal" | "denisovan"; label: string }> = [
        { id: "sapiens", label: "Homo sapiens" },
        { id: "neanderthal", label: "Homo neanderthalensis" },
        { id: "denisovan", label: "Denisovans" },
      ];
      for (const fac of factionLabels) {
        const title = document.createElement("div");
        title.className = "palette-section-title";
        title.textContent = fac.label;
        this.paletteBody.appendChild(title);

        const list = document.createElement("div");
        list.className = "palette-list";
        for (const b of getAllBuildingDefs().filter((d) => d.faction === fac.id)) {
          const item = document.createElement("button");
          item.type = "button";
          item.className = `palette-item${this.state.buildingDefId === b.id ? " active" : ""}`;
          item.appendChild(this.makeSpriteThumb(b.spriteKey));
          const meta = document.createElement("span");
          meta.className = "palette-item-meta";
          meta.innerHTML = `<span class="palette-item-name">${b.name}</span><span class="palette-item-sub">${b.footprintW}×${b.footprintH} · HP ${b.maxHp}</span>`;
          item.appendChild(meta);
          item.addEventListener("click", () => {
            this.state.buildingDefId = b.id;
            this.renderPalette();
          });
          list.appendChild(item);
        }
        this.paletteBody.appendChild(list);
      }
      return;
    }

    if (layer === "locations") {
      this.paletteTitle.textContent = "Trigger Locations";
      this.paletteHint.textContent = "Drag on map";

      const hint = document.createElement("div");
      hint.className = "hint-box";
      hint.textContent =
        "Click and drag on the map to create a named Location region for Brood War-style triggers (Bring, Create Unit, Order, Center View).";
      this.paletteBody.appendChild(hint);

      const list = document.createElement("div");
      list.className = "palette-list";
      const locs = this.state.map.locations ?? [];
      locs.forEach((loc, i) => {
        const row = document.createElement("div");
        const isSel = this.state.selected?.kind === "location" && this.state.selected.index === i;
        row.className = `loc-row${isSel ? " active" : ""}`;
        const name = document.createElement("span");
        name.className = "loc-row-name";
        name.textContent = loc.name;
        const dims = document.createElement("span");
        dims.className = "mono";
        dims.textContent = `${Math.abs(loc.x2 - loc.x1) + 1}×${Math.abs(loc.y2 - loc.y1) + 1}`;
        row.append(name, dims);
        row.addEventListener("click", () => {
          this.state.selected = { kind: "location", index: i };
          this.centerCameraOnTile(
            Math.floor((loc.x1 + loc.x2) / 2),
            Math.floor((loc.y1 + loc.y2) / 2),
          );
          this.renderPalette();
          this.renderInspector();
        });
        list.appendChild(row);
      });
      this.paletteBody.appendChild(list);
      return;
    }

    if (layer === "starts") {
      this.paletteTitle.textContent = "Start Locations";
      this.paletteHint.textContent = "Click to move";
      const hint = document.createElement("div");
      hint.className = "hint-box";
      hint.textContent =
        "Choose P1 or P2 in the Owner bar above, then click the map to place their starting Hearth & worker spawn point (3×3).";
      this.paletteBody.appendChild(hint);
      return;
    }

    // select layer
    this.paletteTitle.textContent = "Select / Erase";
    this.paletteHint.textContent = "Click object";
    const hint = document.createElement("div");
    hint.className = "hint-box";
    hint.textContent =
      "Click any placed unit, building, resource, start location, or trigger location to inspect or edit it. Press Delete (or Shift+Click) to remove.";
    this.paletteBody.appendChild(hint);
  }

  private renderInspector(): void {
    const sel = this.state.selected;
    if (!sel) {
      this.inspectorWrap.classList.add("hidden");
      return;
    }
    this.inspectorWrap.classList.remove("hidden");
    this.inspectorBody.innerHTML = "";

    if (sel.kind === "unit") {
      const u = this.state.map.placedUnits?.[sel.index];
      if (!u) return;
      const def = findUnitDef(u.defId);
      const title = document.createElement("div");
      title.innerHTML = `<strong>${def?.name ?? u.defId}</strong> <span class="mono">(${u.tileX}, ${u.tileY})</span>`;
      this.inspectorBody.appendChild(title);

      const ownerField = document.createElement("label");
      ownerField.className = "field";
      ownerField.innerHTML = `<span>Owner</span>`;
      const selOwner = document.createElement("select");
      selOwner.innerHTML = `<option value="0">Player 1</option><option value="1">Player 2</option>`;
      selOwner.value = String(u.owner);
      selOwner.addEventListener("change", () => {
        u.owner = Number(selOwner.value);
        this.saveToStorage();
      });
      ownerField.appendChild(selOwner);
      this.inspectorBody.appendChild(ownerField);

      const hpField = document.createElement("label");
      hpField.className = "field";
      hpField.innerHTML = `<span>Starting HP (max ${def?.maxHp ?? 100})</span>`;
      const hpInp = document.createElement("input");
      hpInp.type = "number";
      hpInp.min = "1";
      hpInp.max = String(def?.maxHp ?? 100);
      hpInp.value = String(u.hp ?? def?.maxHp ?? 100);
      hpInp.addEventListener("change", () => {
        const n = Number(hpInp.value);
        if (!Number.isNaN(n) && n > 0) {
          u.hp = Math.min(def?.maxHp ?? 999, Math.floor(n));
          this.saveToStorage();
        }
      });
      hpField.appendChild(hpInp);
      this.inspectorBody.appendChild(hpField);
      return;
    }

    if (sel.kind === "building") {
      const b = this.state.map.placedBuildings?.[sel.index];
      if (!b) return;
      const def = findBuildingDef(b.defId);
      const title = document.createElement("div");
      title.innerHTML = `<strong>${def?.name ?? b.defId}</strong> <span class="mono">(${b.tileX}, ${b.tileY})</span>`;
      this.inspectorBody.appendChild(title);

      const ownerField = document.createElement("label");
      ownerField.className = "field";
      ownerField.innerHTML = `<span>Owner</span>`;
      const selOwner = document.createElement("select");
      selOwner.innerHTML = `<option value="0">Player 1</option><option value="1">Player 2</option>`;
      selOwner.value = String(b.owner);
      selOwner.addEventListener("change", () => {
        b.owner = Number(selOwner.value);
        this.saveToStorage();
      });
      ownerField.appendChild(selOwner);
      this.inspectorBody.appendChild(ownerField);
      return;
    }

    if (sel.kind === "resource") {
      const r = this.state.map.resources[sel.index];
      if (!r) return;
      const title = document.createElement("div");
      title.innerHTML = `<strong>${r.type === "flint" ? "Flint Outcrop" : "Food Patch"}</strong> <span class="mono">(${r.tileX}, ${r.tileY})</span>`;
      this.inspectorBody.appendChild(title);

      const amtField = document.createElement("label");
      amtField.className = "field";
      amtField.innerHTML = `<span>Amount</span>`;
      const amtInp = document.createElement("input");
      amtInp.type = "number";
      amtInp.min = "50";
      amtInp.max = "5000";
      amtInp.value = String(r.amount);
      amtInp.addEventListener("change", () => {
        const n = Number(amtInp.value);
        if (!Number.isNaN(n) && n >= 50) {
          r.amount = Math.floor(n);
          this.saveToStorage();
        }
      });
      amtField.appendChild(amtInp);
      this.inspectorBody.appendChild(amtField);
      return;
    }

    if (sel.kind === "location") {
      const loc = this.state.map.locations?.[sel.index];
      if (!loc) return;
      const nameField = document.createElement("label");
      nameField.className = "field";
      nameField.innerHTML = `<span>Location Name</span>`;
      const nameInp = document.createElement("input");
      nameInp.type = "text";
      nameInp.value = loc.name;
      nameInp.addEventListener("input", () => {
        loc.name = nameInp.value;
        this.renderPalette();
        this.saveToStorage();
      });
      nameField.appendChild(nameInp);
      this.inspectorBody.appendChild(nameField);

      const bounds = document.createElement("div");
      bounds.className = "mono";
      bounds.textContent = `Tiles: (${loc.x1},${loc.y1}) → (${loc.x2},${loc.y2})`;
      this.inspectorBody.appendChild(bounds);
      return;
    }

    if (sel.kind === "start") {
      const s = this.state.map.starts[sel.index];
      if (!s) return;
      const title = document.createElement("div");
      title.innerHTML = `<strong>Player ${s.playerId + 1} Start</strong> <span class="mono">(${s.tileX}, ${s.tileY})</span>`;
      this.inspectorBody.appendChild(title);
    }
  }

  private syncHeaderAndStatus(): void {
    const map = this.state.map;
    document.getElementById("map-name-badge")!.textContent = map.name;
    document.getElementById("trigger-count")!.textContent = String(map.triggers?.length ?? 0);
    document.getElementById("status-size")!.textContent = `${map.width}×${map.height}`;
    document.getElementById("status-counts")!.textContent =
      `Units: ${map.placedUnits?.length ?? 0} · Bldgs: ${map.placedBuildings?.length ?? 0} · Res: ${map.resources.length} · Locs: ${map.locations?.length ?? 0}`;

    (document.getElementById("btn-undo") as HTMLButtonElement).disabled = !this.state.canUndo();
    (document.getElementById("btn-redo") as HTMLButtonElement).disabled = !this.state.canRedo();
  }

  private screenToTile(clientX: number, clientY: number): { tx: number; ty: number } {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const worldPxX = sx / this.state.zoom + this.vp.camX;
    const worldPxY = sy / this.state.zoom + this.vp.camY;
    return {
      tx: Math.floor(worldPxX / TILE_PX),
      ty: Math.floor(worldPxY / TILE_PX),
    };
  }

  private centerCameraOnTile(tx: number, ty: number): void {
    const viewWWorld = this.canvas.width / this.state.zoom;
    const viewHWorld = this.canvas.height / this.state.zoom;
    this.vp.camX = (tx + 0.5) * TILE_PX - viewWWorld / 2;
    this.vp.camY = (ty + 0.5) * TILE_PX - viewHWorld / 2;
    this.clampCamera();
  }

  private clampCamera(): void {
    const mapPxW = this.state.map.width * TILE_PX;
    const mapPxH = this.state.map.height * TILE_PX;
    const viewWWorld = this.canvas.width / this.state.zoom;
    const viewHWorld = this.canvas.height / this.state.zoom;
    const maxX = Math.max(0, mapPxW - viewWWorld);
    const maxY = Math.max(0, mapPxH - viewHWorld);
    this.vp.camX = Math.max(-64, Math.min(maxX + 64, this.vp.camX));
    this.vp.camY = Math.max(-64, Math.min(maxY + 64, this.vp.camY));
  }

  private applyToolAt(tx: number, ty: number, shiftKey: boolean, isDrag: boolean): void {
    if (!this.state.inBounds(tx, ty)) return;
    const tileKey = `${tx},${ty}`;
    if (isDrag && tileKey === this.lastPaintTile) return;
    this.lastPaintTile = tileKey;

    const layer = this.state.layer;
    if (layer === "terrain") {
      if (!isDrag) this.state.pushUndo();
      if (this.state.paintTerrain(tx, ty)) {
        this.saveToStorage();
        this.syncHeaderAndStatus();
      }
      return;
    }

    if (isDrag) return; // Non-terrain tools apply once per click

    if (layer === "resources") {
      this.state.pushUndo();
      this.state.placeResource(tx, ty);
      this.onStateChanged();
    } else if (layer === "units") {
      this.state.pushUndo();
      this.state.placeUnit(tx, ty);
      this.onStateChanged();
    } else if (layer === "buildings") {
      if (!this.state.canPlaceBuildingAt(this.state.buildingDefId, tx, ty)) {
        this.showToast("Cannot place building on that terrain/tile");
        return;
      }
      this.state.pushUndo();
      this.state.placeBuilding(tx, ty);
      this.onStateChanged();
    } else if (layer === "starts") {
      this.state.pushUndo();
      this.state.placeStartLocation(tx, ty);
      this.onStateChanged();
    } else if (layer === "select") {
      if (shiftKey) {
        if (this.state.eraseAt(tx, ty)) this.onStateChanged();
      } else {
        this.state.selectAt(tx, ty);
        this.renderPalette();
        this.renderInspector();
      }
    }
  }

  private bindCanvasEvents(): void {
    this.canvas.addEventListener("contextmenu", (e) => e.preventDefault());

    this.canvas.addEventListener("mousedown", (e) => {
      const { tx, ty } = this.screenToTile(e.clientX, e.clientY);
      this.vp.hoverTx = tx;
      this.vp.hoverTy = ty;
      this.vp.hoverInside = true;

      if (e.button === 1 || e.button === 2) {
        this.isPanning = true;
        this.panStartClientX = e.clientX;
        this.panStartClientY = e.clientY;
        this.panStartCamX = this.vp.camX;
        this.panStartCamY = this.vp.camY;
        return;
      }

      if (e.button === 0) {
        if (this.state.layer === "locations") {
          if (this.state.inBounds(tx, ty)) {
            this.vp.locDragStart = { tx, ty };
          }
          return;
        }
        this.isPainting = true;
        this.lastPaintTile = "";
        this.applyToolAt(tx, ty, e.shiftKey, false);
      }
    });

    window.addEventListener("mousemove", (e) => {
      if (this.isPanning) {
        const dx = (e.clientX - this.panStartClientX) / this.state.zoom;
        const dy = (e.clientY - this.panStartClientY) / this.state.zoom;
        this.vp.camX = this.panStartCamX - dx;
        this.vp.camY = this.panStartCamY - dy;
        this.clampCamera();
        return;
      }

      const rect = this.canvas.getBoundingClientRect();
      const inside =
        e.clientX >= rect.left &&
        e.clientX <= rect.right &&
        e.clientY >= rect.top &&
        e.clientY <= rect.bottom;
      this.vp.hoverInside = inside;
      if (!inside) return;

      const { tx, ty } = this.screenToTile(e.clientX, e.clientY);
      this.vp.hoverTx = tx;
      this.vp.hoverTy = ty;

      if (this.state.inBounds(tx, ty)) {
        document.getElementById("status-coords")!.textContent = `Tile: ${tx}, ${ty}`;
        document.getElementById("status-terrain")!.textContent =
          `Terrain: ${this.state.getTerrain(tx, ty)}`;
      }

      if (this.isPainting && this.state.layer === "terrain") {
        this.applyToolAt(tx, ty, e.shiftKey, true);
      }
    });

    window.addEventListener("mouseup", (e) => {
      if (this.isPanning) {
        this.isPanning = false;
      }
      if (this.isPainting) {
        this.isPainting = false;
        this.lastPaintTile = "";
      }
      if (this.vp.locDragStart && e.button === 0) {
        const start = this.vp.locDragStart;
        this.vp.locDragStart = null;
        const { tx, ty } = this.screenToTile(e.clientX, e.clientY);
        this.state.pushUndo();
        const loc = this.state.addLocation(start.tx, start.ty, tx, ty);
        this.onStateChanged();
        this.showToast(`Created location "${loc.name}"`);
      }
    });

    this.canvas.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        this.adjustZoom(e.deltaY < 0 ? 0.25 : -0.25);
      },
      { passive: false },
    );
  }

  private bindMinimapEvents(): void {
    const moveToMinimapEvent = (e: MouseEvent) => {
      const rect = this.minimapCanvas.getBoundingClientRect();
      const u = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      const v = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
      this.centerCameraOnTile(
        Math.floor(u * this.state.map.width),
        Math.floor(v * this.state.map.height),
      );
    };

    this.minimapCanvas.addEventListener("mousedown", (e) => {
      this.isMinimapDragging = true;
      moveToMinimapEvent(e);
    });
    window.addEventListener("mousemove", (e) => {
      if (this.isMinimapDragging) moveToMinimapEvent(e);
    });
    window.addEventListener("mouseup", () => {
      this.isMinimapDragging = false;
    });
  }

  private bindKeyboard(): void {
    window.addEventListener("keydown", (e) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey ? this.state.redo() : this.state.undo()) {
          this.onStateChanged();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        if (this.state.redo()) this.onStateChanged();
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        if (this.state.deleteSelected()) {
          e.preventDefault();
          this.onStateChanged();
        }
        return;
      }
      if (e.key.toLowerCase() === "g") {
        this.state.showGrid = !this.state.showGrid;
        document.getElementById("btn-grid")!.classList.toggle("active", this.state.showGrid);
        return;
      }
      if (e.key.toLowerCase() === "l") {
        this.state.showLocations = !this.state.showLocations;
        document
          .getElementById("btn-locs-vis")!
          .classList.toggle("active", this.state.showLocations);
        return;
      }

      this.keysDown.add(e.code);
    });

    window.addEventListener("keyup", (e) => {
      this.keysDown.delete(e.code);
    });
  }

  private resizeCanvas(): void {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.clampCamera();
  }

  private tickKeyboardPan(): void {
    const speed = 14 / this.state.zoom;
    let dx = 0;
    let dy = 0;
    if (this.keysDown.has("KeyW") || this.keysDown.has("ArrowUp")) dy -= speed;
    if (this.keysDown.has("KeyS") || this.keysDown.has("ArrowDown")) dy += speed;
    if (this.keysDown.has("KeyA") || this.keysDown.has("ArrowLeft")) dx -= speed;
    if (this.keysDown.has("KeyD") || this.keysDown.has("ArrowRight")) dx += speed;
    if (dx !== 0 || dy !== 0) {
      this.vp.camX += dx;
      this.vp.camY += dy;
      this.clampCamera();
    }
  }

  private frame(): void {
    this.tickKeyboardPan();
    this.renderer.renderMain(this.ctx, this.canvas.width, this.canvas.height, this.state, this.vp);
    this.renderer.renderMinimap(
      this.minimapCtx,
      this.minimapCanvas.width,
      this.minimapCanvas.height,
      this.canvas.width,
      this.canvas.height,
      this.state,
      this.vp,
    );
    requestAnimationFrame(() => this.frame());
  }
}

new ClanfireEditorApp();
