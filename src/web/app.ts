import type { FactionId, MapDef } from "../data/schema.ts";
import { createRiverValleyMap } from "../data/maps/river_valley.ts";
import { InputController } from "../input/controller.ts";
import { loadKeybinds, type KeybindConfig } from "../input/keybinds.ts";
import { SpriteAtlas } from "../render/atlas.ts";
import { Camera } from "../render/camera.ts";
import { WorldRenderer } from "../render/renderer.ts";
import { SkirmishAI } from "../sim/ai.ts";
import { validateCustomMapDef } from "../sim/triggers.ts";
import { TICK_MS, type PlayerId, type SimCommand } from "../sim/types.ts";
import { World } from "../sim/world.ts";
import { attachDebugApi, type ClanfireSnapshot, type RestartOptions } from "./debugApi.ts";
import { WebHud } from "./hud.ts";
import { BrowserInputBridge } from "./inputBridge.ts";
import { MinimapRenderer } from "./minimap.ts";
import { TutorialManager, type TutorialMode } from "./tutorial.ts";
import { getBuildId, startVersionCheck } from "./versionCheck.ts";

export const EDITOR_MAP_STORAGE_KEY = "clanfire_editor_map";

class ClanfireWebApp {
  private worldCanvas = document.getElementById("world-canvas") as HTMLCanvasElement;
  private minimapCanvas = document.getElementById("minimap-canvas") as HTMLCanvasElement;
  private triggerMsgEl = document.getElementById("trigger-messages");
  private worldCtx = this.worldCanvas.getContext("2d")!;
  private minimapCtx = this.minimapCanvas.getContext("2d")!;

  private atlas = new SpriteAtlas();
  private worldRenderer = new WorldRenderer(this.atlas);
  private minimapRenderer = new MinimapRenderer();
  private hud = new WebHud(this.atlas);
  private tutorial = new TutorialManager();

  private keybinds!: KeybindConfig;
  private world!: World;
  private camera!: Camera;
  private input!: InputController;
  private ai0: SkirmishAI | null = null;
  private ai1: SkirmishAI | null = null;
  private inputBridge!: BrowserInputBridge;

  private pendingCmds: SimCommand[] = [];
  private faction: FactionId = "sapiens";
  private seed = 42;
  private paused = false;
  private speed = 1;
  private revealFog = false;
  private observerMode = false;
  private customMap: MapDef | null = null;
  private lastTutorialRenderSig = "";
  private lastTriggerMsgSig = "";

  private lastMs = performance.now();
  private accumulator = 0;

  async start(): Promise<void> {
    startVersionCheck({
      containerSelector: ".top-meta",
      isMidSession: () => this.world !== undefined && this.world.tick > 40,
    });
    this.keybinds = await loadKeybinds(`./config/keybinds.json?v=${getBuildId()}`);
    this.parseUrlParams();
    this.initMatch();
    this.resizeCanvas();

    window.addEventListener("resize", () => this.resizeCanvas());

    this.inputBridge = new BrowserInputBridge(this.worldCanvas, this.minimapCanvas, {
      getWorld: () => this.world,
      getInput: () => this.input,
      getCamera: () => this.camera,
      enqueueCommands: (cmds) => this.pendingCmds.push(...cmds),
      onKeyEvent: (code, mods, cmds, phase) =>
        this.tutorial.recordKeyEvent(code, mods, cmds, phase),
    });

    this.bindDebugToolbar();
    this.exposeDebugApi();

    this.lastMs = performance.now();
    requestAnimationFrame((now) => this.frame(now));
  }

  private parseUrlParams(): void {
    const params = new URLSearchParams(window.location.search);
    const f = params.get("faction");
    if (f === "sapiens" || f === "neanderthal" || f === "denisovan") this.faction = f;
    const s = Number(params.get("seed"));
    if (!Number.isNaN(s) && s > 0) this.seed = Math.floor(s);
    if (params.get("fog") === "0" || params.get("reveal") === "1") this.revealFog = true;
    if (params.get("observer") === "1") this.observerMode = true;
    if (params.get("customMap") === "editor") {
      try {
        const raw = localStorage.getItem(EDITOR_MAP_STORAGE_KEY);
        if (raw) {
          const parsed = validateCustomMapDef(JSON.parse(raw));
          if (parsed) {
            this.customMap = parsed;
            const p0 = parsed.players?.find((p) => p.id === 0);
            if (
              p0 &&
              (p0.faction === "sapiens" ||
                p0.faction === "neanderthal" ||
                p0.faction === "denisovan")
            ) {
              this.faction = p0.faction;
            }
          }
        }
      } catch {
        // Ignore corrupt localStorage map
      }
    }
    const tut = params.get("tutorial");
    if (tut === "hotkeys") {
      this.faction = "sapiens";
      this.observerMode = false;
      this.tutorial.start("hotkeys");
    } else if (tut === "1" || tut === "sapiens") {
      this.faction = "sapiens";
      this.observerMode = false;
      this.tutorial.start("sapiens");
    }
  }

  private setupHotkeySandbox(): void {
    const p0 = this.world.players.get(0);
    if (!p0) return;
    p0.resources.food = 500;
    p0.resources.timber = 500;
    p0.resources.flint = 500;

    // Pre-built Hunter's Lodge, extra Hide Tent, and mixed combat squad so every hotkey works immediately
    this.world.spawnBuilding(0, "sapiens_lodge", 12, 11, true);
    this.world.spawnBuilding(0, "sapiens_tent", 6, 12, true);
    this.world.spawnBuilding(0, "sapiens_tent", 9, 12, true);

    const sr1 = this.world.spawnUnit(0, "sapiens_spear_runner", 11500, 10500);
    sr1.hp = 52; // Partially injured so damage bar & tint are immediately visible in the unit tray
    this.world.spawnUnit(0, "sapiens_spear_runner", 12300, 10500);
    this.world.spawnUnit(0, "sapiens_atlatl", 11900, 9800);
    this.world.spawnUnit(0, "sapiens_fire_bearer", 12700, 9800);
    this.world.updateFog();
  }

  private initMatch(): void {
    const map = this.customMap ?? createRiverValleyMap();
    const p0Cfg = map.players?.find((p) => p.id === 0);
    const p1Cfg = map.players?.find((p) => p.id === 1);
    const p0Faction: FactionId = this.customMap && p0Cfg ? p0Cfg.faction : this.faction;
    const p1Faction: FactionId =
      this.customMap && p1Cfg
        ? p1Cfg.faction
        : p0Faction === "sapiens"
          ? "neanderthal"
          : "sapiens";
    const p0IsAI = this.observerMode || (this.customMap ? p0Cfg?.isAI === true : false);
    const p1IsAI = this.customMap ? (p1Cfg?.isAI ?? true) : true;

    this.world = new World({
      seed: this.seed,
      map,
      players: [
        { id: 0, faction: p0Faction, isAI: p0IsAI },
        { id: 1, faction: p1Faction, isAI: p1IsAI },
      ],
    });
    if (this.tutorial.active && this.tutorial.mode === "hotkeys") {
      this.setupHotkeySandbox();
    }
    this.ai0 = p0IsAI ? new SkirmishAI(0) : null;
    this.ai1 = p1IsAI ? new SkirmishAI(1) : null;
    this.input = new InputController(0, this.keybinds);
    this.pendingCmds = [];
    this.accumulator = 0;
    this.lastTriggerMsgSig = "";

    const w = this.worldCanvas.clientWidth || 1280;
    const h = this.worldCanvas.clientHeight || 600;
    this.camera = new Camera(w, h, map.width, map.height);
    this.centerCameraOnPlayer(0);
    this.syncDebugControls();
    this.syncTutorialUi();
    this.syncTriggerMessages();
  }

  private resizeCanvas(): void {
    const rect = this.worldCanvas.getBoundingClientRect();
    const w = Math.max(1, Math.floor(rect.width));
    const h = Math.max(1, Math.floor(rect.height));
    if (this.worldCanvas.width !== w || this.worldCanvas.height !== h) {
      this.worldCanvas.width = w;
      this.worldCanvas.height = h;
    }
    this.camera.resize(w, h);
  }

  private centerCameraOnPlayer(playerId: PlayerId): void {
    const hearth = Array.from(this.world.buildings.values()).find((b) => b.owner === playerId);
    if (hearth) {
      const c = this.world.getBuildingCenterSub(hearth);
      this.camera.centerOnWorldSub(c.x, c.y);
      return;
    }
    const unit = Array.from(this.world.units.values()).find((u) => u.owner === playerId);
    if (unit) {
      this.camera.centerOnWorldSub(unit.x, unit.y);
    }
  }

  private stepTicks(count: number): void {
    const n = Math.max(1, Math.floor(count));
    const pauseEnemyAI = this.tutorial.active && !this.tutorial.completed;
    for (let i = 0; i < n; i++) {
      const cmds = this.pendingCmds.splice(0);
      if (this.ai0) cmds.push(...this.ai0.think(this.world));
      if (!pauseEnemyAI && this.ai1) cmds.push(...this.ai1.think(this.world));
      this.world.step(cmds);
    }
  }

  private getSnapshot(): ClanfireSnapshot {
    const players = Array.from(this.world.players.values()).map((p) => {
      let units = 0;
      let buildings = 0;
      for (const u of this.world.units.values()) {
        if (u.owner === p.id) units++;
      }
      for (const b of this.world.buildings.values()) {
        if (b.owner === p.id) buildings++;
      }
      return {
        id: p.id,
        faction: p.faction,
        isAI: p.isAI,
        resources: { ...p.resources },
        supplyUsed: p.supplyUsed,
        supplyCap: p.supplyCap,
        units,
        buildings,
        researchedTechs: Array.from(p.researchedTechs),
        defeated: p.defeated,
      };
    });

    const sState = this.world.getSeasonState();
    return {
      tick: this.world.tick,
      paused: this.paused,
      speed: this.speed,
      revealFog: this.revealFog,
      observerMode: this.observerMode,
      winner: this.world.winner,
      stateHash: `0x${this.world.computeStateHash().toString(16)}`,
      players,
      selection: this.input.selection.getIds(),
      season: {
        id: sState.season.id,
        name: sState.season.name,
        ticksRemaining: sState.ticksRemaining,
        multipliers: { ...sState.season.multipliers },
      },
      tutorial: this.tutorial.getSnapshot(),
    };
  }

  private bindDebugToolbar(): void {
    const debugBar = document.getElementById("debug-bar")!;
    const btnToggleDebug = document.getElementById("btn-toggle-debug")!;
    const btnTutorial = document.getElementById("btn-tutorial")!;
    const btnHotkeyTutorial = document.getElementById("btn-hotkey-tutorial")!;
    const btnTutSkip = document.getElementById("tut-skip")!;
    const btnTutExit = document.getElementById("tut-exit")!;
    const btnPause = document.getElementById("dbg-pause")!;
    const btnStep1 = document.getElementById("dbg-step-1")!;
    const btnStep20 = document.getElementById("dbg-step-20")!;
    const btnFog = document.getElementById("dbg-fog")!;
    const btnRes = document.getElementById("dbg-resources")!;
    const btnObserver = document.getElementById("dbg-observer")!;
    const selFaction = document.getElementById("dbg-faction") as HTMLSelectElement;
    const inpSeed = document.getElementById("dbg-seed") as HTMLInputElement;
    const btnRestart = document.getElementById("dbg-restart")!;
    const btnOverlayRestart = document.getElementById("overlay-restart")!;

    btnToggleDebug.addEventListener("click", () => {
      const hidden = debugBar.classList.toggle("hidden");
      btnToggleDebug.classList.toggle("active", !hidden);
      this.resizeCanvas();
    });

    btnTutorial.addEventListener("click", () => {
      this.startTutorial("sapiens");
    });

    btnHotkeyTutorial.addEventListener("click", () => {
      this.startTutorial("hotkeys");
    });

    btnTutSkip.addEventListener("click", () => {
      this.tutorial.skipStep();
      this.syncTutorialUi();
    });

    btnTutExit.addEventListener("click", () => {
      const wasCompleted = this.tutorial.completed;
      const wasHotkeys = this.tutorial.mode === "hotkeys";
      this.tutorial.stop();
      this.syncTutorialUi();
      if (wasCompleted || wasHotkeys) {
        this.restart({ faction: "sapiens", seed: this.seed, observer: false });
      }
    });

    btnPause.addEventListener("click", () => {
      this.paused = !this.paused;
      this.syncDebugControls();
    });

    btnStep1.addEventListener("click", () => {
      this.paused = true;
      this.stepTicks(1);
      this.syncDebugControls();
    });

    btnStep20.addEventListener("click", () => {
      this.paused = true;
      this.stepTicks(20);
      this.syncDebugControls();
    });

    document.querySelectorAll<HTMLButtonElement>(".dbg-speed").forEach((btn) => {
      btn.addEventListener("click", () => {
        const s = Number(btn.dataset.speed);
        if (!Number.isNaN(s) && s > 0) {
          this.speed = s;
          this.syncDebugControls();
        }
      });
    });

    btnFog.addEventListener("click", () => {
      this.revealFog = !this.revealFog;
      this.syncDebugControls();
    });

    btnRes.addEventListener("click", () => {
      this.addResources(0, 500);
    });

    btnObserver.addEventListener("click", () => {
      this.setObserverMode(!this.observerMode);
    });

    const doRestart = () => {
      const val = selFaction.value;
      const f: FactionId =
        val === "neanderthal" || val === "denisovan" ? val : "sapiens";
      const s = Number(inpSeed.value) || 42;
      this.tutorial.stop();
      this.restart({ faction: f, seed: s, observer: this.observerMode });
    };
    btnRestart.addEventListener("click", doRestart);
    btnOverlayRestart.addEventListener("click", doRestart);
  }

  private startTutorial(mode: TutorialMode = "sapiens"): void {
    this.tutorial.start(mode);
    this.faction = "sapiens";
    this.observerMode = false;
    this.paused = false;
    this.initMatch();
    this.syncTutorialUi();
  }

  private syncTutorialUi(): void {
    const snap = this.tutorial.getSnapshot();
    const sig = `${snap.active}:${snap.mode}:${snap.completed}:${snap.stepIndex}`;
    if (sig === this.lastTutorialRenderSig) return;
    this.lastTutorialRenderSig = sig;

    const panel = document.getElementById("tutorial-panel");
    const btnTutorial = document.getElementById("btn-tutorial");
    const btnHotkeyTutorial = document.getElementById("btn-hotkey-tutorial");
    if (btnTutorial) {
      btnTutorial.classList.toggle("active", snap.active && snap.mode === "sapiens");
    }
    if (btnHotkeyTutorial) {
      btnHotkeyTutorial.classList.toggle("active", snap.active && snap.mode === "hotkeys");
    }
    if (!panel) return;

    if (!snap.active) {
      panel.classList.add("hidden");
      return;
    }

    panel.classList.remove("hidden");
    const elKicker = panel.querySelector(".tut-kicker");
    if (elKicker) {
      elKicker.textContent =
        snap.mode === "hotkeys" ? "Hotkeys Tutorial (Firefox-Safe)" : "Homo sapiens Tutorial";
    }
    const elProg = document.getElementById("tut-progress")!;
    const elFill = document.getElementById("tut-bar-fill") as HTMLElement;
    const elTitle = document.getElementById("tut-title")!;
    const elObj = document.getElementById("tut-objective")!;
    const elHint = document.getElementById("tut-hint")!;
    const btnSkip = document.getElementById("tut-skip")!;
    const btnExit = document.getElementById("tut-exit")!;

    if (snap.completed) {
      elProg.textContent = `${snap.totalSteps} / ${snap.totalSteps}`;
      elFill.style.width = "100%";
      elTitle.textContent =
        snap.mode === "hotkeys" ? "Hotkeys Mastered!" : "Tutorial Complete!";
      elObj.textContent =
        snap.mode === "hotkeys"
          ? "You've practiced every click-optional hotkey: Space box-select, E smart command, Shift+Q/E queueing, control groups, Tab subgroups, abilities, build grid, and smart rally."
          : "You've mastered the Painted Clans: gathering, forests, supply, Spear-Runners, Atlatl Throwers, and Fire-Bearer abilities.";
      elHint.textContent =
        "Click below to start a fresh skirmish against the Ridge Kin AI.";
      btnSkip.classList.add("hidden");
      btnExit.textContent = "Start Full Skirmish";
      btnExit.classList.add("btn-accent");
    } else if (snap.currentStep) {
      const displayStep = snap.stepIndex + 1;
      elProg.textContent = `${displayStep} / ${snap.totalSteps}`;
      elFill.style.width = `${Math.round((snap.stepIndex / snap.totalSteps) * 100)}%`;
      elTitle.textContent = snap.currentStep.title;
      elObj.textContent = snap.currentStep.objective;
      elHint.textContent = snap.currentStep.hint;
      btnSkip.classList.remove("hidden");
      btnExit.textContent = "Exit Tutorial";
      btnExit.classList.remove("btn-accent");
    }
  }

  private syncDebugControls(): void {
    const btnPause = document.getElementById("dbg-pause");
    if (btnPause) {
      btnPause.textContent = this.paused ? "Resume" : "Pause";
      btnPause.classList.toggle("active", this.paused);
    }
    const btnFog = document.getElementById("dbg-fog");
    if (btnFog) {
      btnFog.classList.toggle("active", this.revealFog);
    }
    const btnObserver = document.getElementById("dbg-observer");
    if (btnObserver) {
      btnObserver.classList.toggle("active", this.observerMode);
    }
    document.querySelectorAll<HTMLButtonElement>(".dbg-speed").forEach((btn) => {
      btn.classList.toggle("active", Number(btn.dataset.speed) === this.speed);
    });
    const selFaction = document.getElementById("dbg-faction") as HTMLSelectElement | null;
    if (selFaction) selFaction.value = this.faction;
    const inpSeed = document.getElementById("dbg-seed") as HTMLInputElement | null;
    if (inpSeed) inpSeed.value = String(this.seed);
  }

  private addResources(playerId: PlayerId, amount: number): void {
    const p = this.world.players.get(playerId);
    if (!p) return;
    p.resources.food += amount;
    p.resources.timber += amount;
    p.resources.flint += amount;
  }

  private setObserverMode(enabled: boolean): void {
    this.observerMode = enabled;
    const p0 = this.world.players.get(0);
    if (p0) p0.isAI = enabled;
    this.ai0 = enabled ? new SkirmishAI(0) : null;
    this.syncDebugControls();
  }

  private restart(opts: RestartOptions = {}): ClanfireSnapshot {
    if (
      opts.faction === "sapiens" ||
      opts.faction === "neanderthal" ||
      opts.faction === "denisovan"
    ) {
      this.faction = opts.faction;
    }
    if (typeof opts.seed === "number" && !Number.isNaN(opts.seed)) {
      this.seed = Math.floor(opts.seed);
    }
    if (typeof opts.observer === "boolean") {
      this.observerMode = opts.observer;
    }
    this.paused = false;
    this.initMatch();
    return this.getSnapshot();
  }

  private exposeDebugApi(): void {
    const self = this;
    attachDebugApi({
      get world() {
        return self.world;
      },
      get camera() {
        return self.camera;
      },
      get input() {
        return self.input;
      },
      getStateHash: () => `0x${self.world.computeStateHash().toString(16)}`,
      getSnapshot: () => self.getSnapshot(),
      step: (ticks = 1) => {
        self.stepTicks(ticks);
        return self.getSnapshot();
      },
      setPaused: (paused) => {
        self.paused = paused;
        self.syncDebugControls();
      },
      setSpeed: (mult) => {
        self.speed = Math.max(0.25, Math.min(16, mult));
        self.syncDebugControls();
      },
      setRevealFog: (reveal) => {
        self.revealFog = reveal;
        self.syncDebugControls();
      },
      setObserverMode: (enabled) => self.setObserverMode(enabled),
      addResources: (playerId = 0, amount = 500) => self.addResources(playerId, amount),
      restart: (opts) => self.restart(opts),
      issueCommand: (cmd) => {
        self.pendingCmds.push(cmd);
      },
      centerCameraOnPlayer: (playerId = 0) => self.centerCameraOnPlayer(playerId),
      startTutorial: (mode: TutorialMode = "sapiens") => {
        self.startTutorial(mode);
        return self.tutorial.getSnapshot();
      },
      startHotkeyTutorial: () => {
        self.startTutorial("hotkeys");
        return self.tutorial.getSnapshot();
      },
      skipTutorialStep: () => {
        self.tutorial.skipStep();
        self.syncTutorialUi();
        return self.tutorial.getSnapshot();
      },
      exitTutorial: () => {
        self.tutorial.stop();
        self.syncTutorialUi();
      },
      getTutorialState: () => self.tutorial.getSnapshot(),
    });
  }

  private syncTriggerMessages(): void {
    if (!this.triggerMsgEl) return;
    const msgs = this.world.triggers.getActiveMessages(this.world.tick);
    const sig = msgs.map((m) => `${m.id}`).join(",");
    if (sig === this.lastTriggerMsgSig) return;
    this.lastTriggerMsgSig = sig;
    this.triggerMsgEl.innerHTML = "";
    for (const m of msgs) {
      const div = document.createElement("div");
      div.className = "trigger-msg";
      div.textContent = m.text;
      this.triggerMsgEl.appendChild(div);
    }
  }

  private frame(nowMs: number): void {
    const dtMs = Math.min(100, Math.max(0, nowMs - this.lastMs));
    this.lastMs = nowMs;

    this.inputBridge.tickCameraPan();

    if (!this.paused) {
      this.accumulator += dtMs * this.speed;
      let steps = 0;
      const maxStepsPerFrame = 8;
      while (this.accumulator >= TICK_MS && steps < maxStepsPerFrame) {
        this.stepTicks(1);
        this.accumulator -= TICK_MS;
        steps++;
      }
      if (steps === maxStepsPerFrame) {
        this.accumulator = 0;
      }
    }

    if (this.tutorial.active) {
      this.tutorial.update(this.world, this.input, 0);
      this.syncTutorialUi();
    }

    const camCenter = this.world.triggers.consumeCameraCenter();
    if (camCenter) {
      this.camera.centerOnWorldSub(camCenter.x, camCenter.y);
    }
    this.syncTriggerMessages();

    this.worldRenderer.render(this.worldCtx, this.world, this.camera, this.input, 0, {
      revealAllFog: this.revealFog,
    });
    this.minimapRenderer.render(
      this.minimapCtx,
      this.minimapCanvas.width,
      this.minimapCanvas.height,
      this.world,
      this.camera,
      0,
      this.revealFog,
    );
    this.hud.update(
      this.world,
      this.input,
      0,
      (cmd) => this.pendingCmds.push(cmd),
      (code) => {
        const cmds = this.input.onKeyDown(
          code,
          { shift: false, ctrl: false, alt: false },
          this.world,
          performance.now(),
        );
        if (cmds.length > 0) this.pendingCmds.push(...cmds);
      },
    );

    requestAnimationFrame((next) => this.frame(next));
  }
}

const app = new ClanfireWebApp();
await app.start();
