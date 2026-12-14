import { dlopen, FFIType, ptr, type Pointer } from "bun:ffi";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";

export const SDL_INIT_VIDEO = 0x00000020;
export const SDL_WINDOW_RESIZABLE = 0x00000020n;
export const SDL_BLENDMODE_BLEND = 0x00000001;
export const SDL_SCALEMODE_NEAREST = 0;
export const SDL_TEXTUREACCESS_STATIC = 0;
export const SDL_TEXTUREACCESS_STREAMING = 1;
/** Little-endian RGBA8888 byte order ([R, G, B, A] in Uint8Array). */
export const SDL_PIXELFORMAT_RGBA32 = 0x16762004;

const SDL3_SYMBOLS = {
  SDL_Init: { args: [FFIType.u32], returns: FFIType.bool },
  SDL_Quit: { args: [], returns: FFIType.void },
  SDL_GetError: { args: [], returns: FFIType.cstring },
  SDL_CreateWindow: {
    args: [FFIType.cstring, FFIType.i32, FFIType.i32, FFIType.u64],
    returns: FFIType.ptr,
  },
  SDL_DestroyWindow: { args: [FFIType.ptr], returns: FFIType.void },
  SDL_CreateRenderer: {
    args: [FFIType.ptr, FFIType.ptr],
    returns: FFIType.ptr,
  },
  SDL_DestroyRenderer: { args: [FFIType.ptr], returns: FFIType.void },
  SDL_SetRenderDrawColor: {
    args: [FFIType.ptr, FFIType.u8, FFIType.u8, FFIType.u8, FFIType.u8],
    returns: FFIType.bool,
  },
  SDL_SetRenderDrawBlendMode: {
    args: [FFIType.ptr, FFIType.u32],
    returns: FFIType.bool,
  },
  SDL_RenderClear: { args: [FFIType.ptr], returns: FFIType.bool },
  SDL_RenderPresent: { args: [FFIType.ptr], returns: FFIType.bool },
  SDL_RenderFillRect: { args: [FFIType.ptr, FFIType.ptr], returns: FFIType.bool },
  SDL_RenderRect: { args: [FFIType.ptr, FFIType.ptr], returns: FFIType.bool },
  SDL_RenderLine: {
    args: [FFIType.ptr, FFIType.f32, FFIType.f32, FFIType.f32, FFIType.f32],
    returns: FFIType.bool,
  },
  SDL_CreateTexture: {
    args: [FFIType.ptr, FFIType.u32, FFIType.i32, FFIType.i32, FFIType.i32],
    returns: FFIType.ptr,
  },
  SDL_DestroyTexture: { args: [FFIType.ptr], returns: FFIType.void },
  SDL_SetTextureBlendMode: {
    args: [FFIType.ptr, FFIType.u32],
    returns: FFIType.bool,
  },
  SDL_SetTextureScaleMode: {
    args: [FFIType.ptr, FFIType.i32],
    returns: FFIType.bool,
  },
  SDL_UpdateTexture: {
    args: [FFIType.ptr, FFIType.ptr, FFIType.ptr, FFIType.i32],
    returns: FFIType.bool,
  },
  SDL_RenderTexture: {
    args: [FFIType.ptr, FFIType.ptr, FFIType.ptr, FFIType.ptr],
    returns: FFIType.bool,
  },
  SDL_PollEvent: { args: [FFIType.ptr], returns: FFIType.bool },
  SDL_GetModState: { args: [], returns: FFIType.u16 },
  SDL_Delay: { args: [FFIType.u32], returns: FFIType.void },
  SDL_GetTicks: { args: [], returns: FFIType.u64 },
} as const;

export type SDLPointer = Pointer | bigint;
export type SDL3Library = ReturnType<typeof loadSDL3>;

function resolveSDL3Path(): string {
  const envPath = process.env.SDL3_LIB_PATH;
  if (envPath && existsSync(envPath)) return envPath;

  const execDir = dirname(process.execPath);
  let candidates: string[];
  if (process.platform === "win32") {
    candidates = [
      join(execDir, "SDL3.dll"),
      "./SDL3.dll",
      "./vendor/sdl3/SDL3.dll",
      "./vendor/sdl3-install/bin/SDL3.dll",
      "SDL3.dll",
    ];
  } else if (process.platform === "darwin") {
    candidates = [
      join(execDir, "libSDL3.dylib"),
      "./libSDL3.dylib",
      "./vendor/sdl3-install/lib/libSDL3.dylib",
      "/opt/homebrew/lib/libSDL3.dylib",
      "/usr/local/lib/libSDL3.dylib",
      "libSDL3.dylib",
    ];
  } else {
    candidates = [
      join(execDir, "libSDL3.so.0"),
      join(execDir, "libSDL3.so"),
      "./libSDL3.so.0",
      "./libSDL3.so",
      "./vendor/sdl3-install/lib/libSDL3.so",
      "./vendor/sdl3-install/lib64/libSDL3.so",
      "/usr/local/lib/libSDL3.so",
      "/usr/lib/x86_64-linux-gnu/libSDL3.so.0",
      "/usr/lib/libSDL3.so.0",
      "libSDL3.so.0",
      "libSDL3.so",
    ];
  }

  for (const c of candidates) {
    if (c.startsWith(".") || c.startsWith("/") || /^[A-Za-z]:[\\/]/.test(c)) {
      if (existsSync(c)) return c;
    } else {
      return c;
    }
  }
  return process.platform === "win32" ? "SDL3.dll" : "libSDL3.so.0";
}

export function loadSDL3() {
  const libPath = resolveSDL3Path();
  let lib: ReturnType<typeof dlopen<typeof SDL3_SYMBOLS>>;
  try {
    lib = dlopen(libPath, SDL3_SYMBOLS);
  } catch (err) {
    throw new Error(
      `Failed to load SDL3 library (${libPath}). Install libsdl3 or run ./scripts/build-sdl3.sh and set SDL3_LIB_PATH. Original error: ${String(err)}`,
    );
  }

  // Reusable scratch buffers to avoid per-frame allocations
  const fRectA = new Float32Array(4);
  const fRectB = new Float32Array(4);
  const fRectAPtr = ptr(fRectA);
  const fRectBPtr = ptr(fRectB);

  return {
    raw: lib.symbols,
    libPath,
    close: () => lib.close(),

    setDrawColor(renderer: SDLPointer, r: number, g: number, b: number, a = 255) {
      lib.symbols.SDL_SetRenderDrawColor(renderer as Pointer, r, g, b, a);
    },

    fillRect(renderer: SDLPointer, x: number, y: number, w: number, h: number) {
      fRectA[0] = x;
      fRectA[1] = y;
      fRectA[2] = w;
      fRectA[3] = h;
      lib.symbols.SDL_RenderFillRect(renderer as Pointer, fRectAPtr);
    },

    drawRect(renderer: SDLPointer, x: number, y: number, w: number, h: number) {
      fRectA[0] = x;
      fRectA[1] = y;
      fRectA[2] = w;
      fRectA[3] = h;
      lib.symbols.SDL_RenderRect(renderer as Pointer, fRectAPtr);
    },

    drawLine(renderer: SDLPointer, x1: number, y1: number, x2: number, y2: number) {
      lib.symbols.SDL_RenderLine(renderer as Pointer, x1, y1, x2, y2);
    },

    blitTexture(
      renderer: SDLPointer,
      texture: SDLPointer,
      sx: number,
      sy: number,
      sw: number,
      sh: number,
      dx: number,
      dy: number,
      dw: number,
      dh: number,
    ) {
      fRectA[0] = sx;
      fRectA[1] = sy;
      fRectA[2] = sw;
      fRectA[3] = sh;
      fRectB[0] = dx;
      fRectB[1] = dy;
      fRectB[2] = dw;
      fRectB[3] = dh;
      lib.symbols.SDL_RenderTexture(renderer as Pointer, texture as Pointer, fRectAPtr, fRectBPtr);
    },

    createTextureFromRGBA(
      renderer: SDLPointer,
      width: number,
      height: number,
      rgba: Uint8Array,
    ): SDLPointer {
      const tex = lib.symbols.SDL_CreateTexture(
        renderer as Pointer,
        SDL_PIXELFORMAT_RGBA32,
        SDL_TEXTUREACCESS_STATIC,
        width,
        height,
      );
      if (!tex) {
        throw new Error(`SDL_CreateTexture failed: ${lib.symbols.SDL_GetError()}`);
      }
      lib.symbols.SDL_SetTextureBlendMode(tex, SDL_BLENDMODE_BLEND);
      lib.symbols.SDL_SetTextureScaleMode(tex, SDL_SCALEMODE_NEAREST);
      lib.symbols.SDL_UpdateTexture(tex, null, ptr(rgba), width * 4);
      return tex;
    },
  };
}
