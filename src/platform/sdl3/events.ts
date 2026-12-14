import type { Modifiers } from "../../input/controller.ts";

export const SDL_EVENT_QUIT = 0x100;
export const SDL_EVENT_WINDOW_RESIZED = 0x206;
export const SDL_EVENT_WINDOW_PIXEL_SIZE_CHANGED = 0x207;
export const SDL_EVENT_KEY_DOWN = 0x300;
export const SDL_EVENT_KEY_UP = 0x301;
export const SDL_EVENT_MOUSE_MOTION = 0x400;
export const SDL_EVENT_MOUSE_BUTTON_DOWN = 0x401;
export const SDL_EVENT_MOUSE_BUTTON_UP = 0x402;

const KMOD_SHIFT = 0x0001 | 0x0002;
const KMOD_CTRL = 0x0040 | 0x0080;
const KMOD_ALT = 0x0100 | 0x0200;

export type DecodedSDLEvent =
  | { type: "quit" }
  | { type: "resize"; width: number; height: number }
  | { type: "keyDown"; code: string; repeat: boolean; mods: Modifiers }
  | { type: "keyUp"; code: string; mods: Modifiers }
  | { type: "mouseMotion"; x: number; y: number }
  | { type: "mouseDown"; button: number; x: number; y: number }
  | { type: "mouseUp"; button: number; x: number; y: number }
  | { type: "other" };

export function decodeKeymod(mod: number): Modifiers {
  return {
    shift: (mod & KMOD_SHIFT) !== 0,
    ctrl: (mod & KMOD_CTRL) !== 0,
    alt: (mod & KMOD_ALT) !== 0,
  };
}

/** Maps USB HID / SDL3 scancode integers to standard DOM-style key codes. */
export function scancodeToCode(sc: number): string {
  // Letters A (4) .. Z (29)
  if (sc >= 4 && sc <= 29) {
    return `Key${String.fromCharCode(65 + (sc - 4))}`;
  }
  // Digits 1 (30) .. 9 (38), 0 (39)
  if (sc >= 30 && sc <= 38) {
    return `Digit${sc - 29}`;
  }
  if (sc === 39) return "Digit0";

  switch (sc) {
    case 40: return "Enter";
    case 41: return "Escape";
    case 42: return "Backspace";
    case 43: return "Tab";
    case 44: return "Space";
    case 54: return "Comma";
    case 55: return "Period";
    case 79: return "ArrowRight";
    case 80: return "ArrowLeft";
    case 81: return "ArrowDown";
    case 82: return "ArrowUp";
    default: return `Scancode${sc}`;
  }
}

/**
 * Decodes a 128-byte SDL3 SDL_Event buffer using exact SDL3 struct field offsets.
 */
export function decodeSDLEvent(buf: Uint8Array): DecodedSDLEvent {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const type = view.getUint32(0, true);

  switch (type) {
    case SDL_EVENT_QUIT:
      return { type: "quit" };

    case SDL_EVENT_WINDOW_RESIZED:
    case SDL_EVENT_WINDOW_PIXEL_SIZE_CHANGED:
      return {
        type: "resize",
        width: view.getInt32(20, true),
        height: view.getInt32(24, true),
      };

    case SDL_EVENT_KEY_DOWN:
    case SDL_EVENT_KEY_UP: {
      const scancode = view.getInt32(24, true);
      const mod = view.getUint16(32, true);
      const repeat = view.getUint8(37) !== 0;
      return {
        type: type === SDL_EVENT_KEY_DOWN ? "keyDown" : "keyUp",
        code: scancodeToCode(scancode),
        repeat,
        mods: decodeKeymod(mod),
      };
    }

    case SDL_EVENT_MOUSE_MOTION:
      return {
        type: "mouseMotion",
        x: view.getFloat32(28, true),
        y: view.getFloat32(32, true),
      };

    case SDL_EVENT_MOUSE_BUTTON_DOWN:
    case SDL_EVENT_MOUSE_BUTTON_UP: {
      const button = view.getUint8(24);
      const x = view.getFloat32(28, true);
      const y = view.getFloat32(32, true);
      return {
        type: type === SDL_EVENT_MOUSE_BUTTON_DOWN ? "mouseDown" : "mouseUp",
        button,
        x,
        y,
      };
    }

    default:
      return { type: "other" };
  }
}
