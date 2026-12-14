import type { InputController, Modifiers } from "../input/controller.ts";
import type { Camera } from "../render/camera.ts";
import type { SimCommand } from "../sim/types.ts";
import type { World } from "../sim/world.ts";

export interface InputBridgeCallbacks {
  getWorld: () => World;
  getInput: () => InputController;
  getCamera: () => Camera;
  enqueueCommands: (cmds: SimCommand[]) => void;
  onKeyEvent?: (code: string, mods: Modifiers, cmds: SimCommand[], phase: "down" | "up") => void;
}

function getMods(ev: KeyboardEvent | MouseEvent): Modifiers {
  return {
    shift: ev.shiftKey,
    ctrl: ev.ctrlKey || ev.metaKey,
    alt: ev.altKey,
  };
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

function domButtonToSimButton(button: number): number {
  if (button === 0) return 1; // Left
  if (button === 2) return 3; // Right
  if (button === 1) return 2; // Middle
  return 0;
}

/**
 * Bridges browser DOM keyboard/mouse events on the world and minimap canvases
 * into Clanfire's click-optional InputController + camera panning.
 */
export class BrowserInputBridge {
  readonly heldKeys: Set<string> = new Set();
  private middlePanning = false;
  private minimapDragging = false;
  private lastPanX = 0;
  private lastPanY = 0;
  private lastMouseClientX = -1;
  private lastMouseClientY = -1;
  private pointerInsideWorld = false;

  constructor(
    private readonly worldCanvas: HTMLCanvasElement,
    private readonly minimapCanvas: HTMLCanvasElement,
    private readonly cb: InputBridgeCallbacks,
  ) {
    this.bindEvents();
  }

  private updateWorldCursor(clientX: number, clientY: number, nowMs: number): void {
    const rect = this.worldCanvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const mapped = this.cb.getCamera().screenToWorldSub(sx, sy);
    this.cb.getInput().updateCursor(
      {
        worldX: mapped.worldX,
        worldY: mapped.worldY,
        screenX: sx,
        screenY: sy,
        overMinimap: false,
      },
      nowMs,
    );
  }

  private updateMinimapCursor(clientX: number, clientY: number, nowMs: number): void {
    const rect = this.minimapCanvas.getBoundingClientRect();
    const u = (clientX - rect.left) / Math.max(1, rect.width);
    const v = (clientY - rect.top) / Math.max(1, rect.height);
    const mapped = this.cb.getCamera().minimapUvToWorldSub(u, v);
    this.cb.getInput().updateCursor(
      {
        worldX: mapped.worldX,
        worldY: mapped.worldY,
        screenX: clientX - rect.left,
        screenY: clientY - rect.top,
        overMinimap: true,
      },
      nowMs,
    );
  }

  private bindEvents(): void {
    const wc = this.worldCanvas;
    const mc = this.minimapCanvas;

    wc.addEventListener("contextmenu", (ev) => ev.preventDefault());
    mc.addEventListener("contextmenu", (ev) => ev.preventDefault());

    wc.addEventListener("mouseenter", () => {
      this.pointerInsideWorld = true;
    });
    wc.addEventListener("mouseleave", () => {
      this.pointerInsideWorld = false;
    });

    wc.addEventListener("mousemove", (ev) => {
      this.lastMouseClientX = ev.clientX;
      this.lastMouseClientY = ev.clientY;
      if (this.middlePanning) {
        const dx = this.lastPanX - ev.clientX;
        const dy = this.lastPanY - ev.clientY;
        this.lastPanX = ev.clientX;
        this.lastPanY = ev.clientY;
        this.cb.getCamera().pan(dx, dy);
        return;
      }
      this.updateWorldCursor(ev.clientX, ev.clientY, performance.now());
    });

    wc.addEventListener("mousedown", (ev) => {
      ev.preventDefault();
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      if (ev.button === 1) {
        this.middlePanning = true;
        this.lastPanX = ev.clientX;
        this.lastPanY = ev.clientY;
        return;
      }
      const nowMs = performance.now();
      this.updateWorldCursor(ev.clientX, ev.clientY, nowMs);
      const btn = domButtonToSimButton(ev.button);
      if (btn !== 0) {
        const cmds = this.cb.getInput().onMouseDown(btn, getMods(ev), this.cb.getWorld(), nowMs);
        if (cmds.length > 0) this.cb.enqueueCommands(cmds);
      }
    });

    window.addEventListener("mouseup", (ev) => {
      if (ev.button === 1 && this.middlePanning) {
        this.middlePanning = false;
        return;
      }
      if (this.minimapDragging && ev.button === 0) {
        this.minimapDragging = false;
        return;
      }
      const btn = domButtonToSimButton(ev.button);
      if (btn !== 0) {
        const cmds = this.cb
          .getInput()
          .onMouseUp(btn, getMods(ev), this.cb.getWorld(), performance.now());
        if (cmds.length > 0) this.cb.enqueueCommands(cmds);
      }
    });

    // Mouse wheel scrolls camera vertically (Shift+wheel horizontally)
    wc.addEventListener(
      "wheel",
      (ev) => {
        ev.preventDefault();
        const speed = 0.65;
        if (ev.shiftKey) {
          this.cb.getCamera().pan(ev.deltaY * speed, 0);
        } else {
          this.cb.getCamera().pan(ev.deltaX * speed, ev.deltaY * speed);
        }
      },
      { passive: false },
    );

    // Minimap interactions (hover for cursor-targeted hotkeys, left-click/drag to jump camera, right-click smart command)
    mc.addEventListener("mousemove", (ev) => {
      const nowMs = performance.now();
      this.updateMinimapCursor(ev.clientX, ev.clientY, nowMs);
      if (this.minimapDragging) {
        const cur = this.cb.getInput().cursor;
        this.cb.getCamera().centerOnWorldSub(cur.worldX, cur.worldY);
      }
    });

    mc.addEventListener("mousedown", (ev) => {
      ev.preventDefault();
      const nowMs = performance.now();
      this.updateMinimapCursor(ev.clientX, ev.clientY, nowMs);
      if (ev.button === 0) {
        this.minimapDragging = true;
        const cur = this.cb.getInput().cursor;
        this.cb.getCamera().centerOnWorldSub(cur.worldX, cur.worldY);
        return;
      }
      const btn = domButtonToSimButton(ev.button);
      if (btn !== 0) {
        const cmds = this.cb.getInput().onMouseDown(btn, getMods(ev), this.cb.getWorld(), nowMs);
        if (cmds.length > 0) this.cb.enqueueCommands(cmds);
      }
    });

    // Global keyboard controls (click-optional hotkeys, Firefox-safe)
    window.addEventListener("keydown", (ev) => {
      if (isEditableTarget(ev.target)) return;

      const input = this.cb.getInput();
      const kb = input.keybinds;
      const isDigit = ev.code.startsWith("Digit") && ev.code.length === 6;
      const shouldPrevent =
        ev.code === kb.selection.selectOrBoxHold ||
        ev.code === kb.selection.cycleSubgroup ||
        ev.code === kb.selection.idleWorker ||
        ev.code === kb.selection.allCombat ||
        ev.code === "Slash" ||
        ev.code === "Quote" ||
        ev.code === kb.camera.panUp ||
        ev.code === kb.camera.panDown ||
        ev.code === kb.camera.panLeft ||
        ev.code === kb.camera.panRight ||
        ev.code === kb.commands.cancel ||
        (isDigit && (ev.ctrlKey || ev.altKey || ev.metaKey));
      if (shouldPrevent) ev.preventDefault();

      if (ev.repeat) return;
      this.heldKeys.add(ev.code);
      const mods = getMods(ev);
      const cmds = input.onKeyDown(ev.code, mods, this.cb.getWorld(), performance.now());
      if (cmds.length > 0) this.cb.enqueueCommands(cmds);
      this.cb.onKeyEvent?.(ev.code, mods, cmds, "down");
    });

    window.addEventListener("keyup", (ev) => {
      this.heldKeys.delete(ev.code);
      if (isEditableTarget(ev.target)) return;
      const mods = getMods(ev);
      const cmds = this.cb
        .getInput()
        .onKeyUp(ev.code, mods, this.cb.getWorld(), performance.now());
      if (cmds.length > 0) this.cb.enqueueCommands(cmds);
      this.cb.onKeyEvent?.(ev.code, mods, cmds, "up");
    });

    window.addEventListener("blur", () => {
      this.heldKeys.clear();
      this.middlePanning = false;
      this.minimapDragging = false;
    });
  }

  /** Updates keyboard camera panning each animation frame. */
  tickCameraPan(): void {
    const kb = this.cb.getInput().keybinds.camera;
    const cam = this.cb.getCamera();
    const panSpeed = 14;
    if (this.heldKeys.has(kb.panLeft)) cam.pan(-panSpeed, 0);
    if (this.heldKeys.has(kb.panRight)) cam.pan(panSpeed, 0);
    if (this.heldKeys.has(kb.panUp)) cam.pan(0, -panSpeed);
    if (this.heldKeys.has(kb.panDown)) cam.pan(0, panSpeed);

    // Gentle edge-scrolling when cursor is very close to viewport border
    if (this.pointerInsideWorld && !this.middlePanning && this.lastMouseClientX >= 0) {
      const rect = this.worldCanvas.getBoundingClientRect();
      const margin = 12;
      const edgeSpeed = 10;
      if (this.lastMouseClientX - rect.left < margin) cam.pan(-edgeSpeed, 0);
      else if (rect.right - this.lastMouseClientX < margin) cam.pan(edgeSpeed, 0);
      if (this.lastMouseClientY - rect.top < margin) cam.pan(0, -edgeSpeed);
      else if (rect.bottom - this.lastMouseClientY < margin) cam.pan(0, edgeSpeed);
    }

    const input = this.cb.getInput();
    if (input.pendingCameraFocus) {
      cam.centerOnWorldSub(input.pendingCameraFocus.worldX, input.pendingCameraFocus.worldY);
      input.pendingCameraFocus = null;
    }
  }
}
