import type { FactionId } from "../data/schema.ts";
import type { InputController } from "../input/controller.ts";
import type { Camera } from "../render/camera.ts";
import type { PlayerId, SimCommand } from "../sim/types.ts";
import type { World } from "../sim/world.ts";
import type { TutorialMode, TutorialStateSnapshot } from "./tutorial.ts";

export interface RestartOptions {
  faction?: FactionId;
  seed?: number;
  observer?: boolean;
}

export interface ClanfireSnapshot {
  tick: number;
  paused: boolean;
  speed: number;
  revealFog: boolean;
  observerMode: boolean;
  winner: PlayerId | null;
  stateHash: string;
  players: Array<{
    id: PlayerId;
    faction: FactionId;
    isAI: boolean;
    resources: { food: number; timber: number; flint: number };
    supplyUsed: number;
    supplyCap: number;
    units: number;
    buildings: number;
    researchedTechs: string[];
    defeated: boolean;
  }>;
  selection: number[];
  season: {
    id: string;
    name: string;
    ticksRemaining: number;
    multipliers: { food: number; timber: number; flint: number };
  };
  tutorial: TutorialStateSnapshot;
}

export interface ClanfireDebugApi {
  readonly world: World;
  readonly camera: Camera;
  readonly input: InputController;
  getStateHash(): string;
  getSnapshot(): ClanfireSnapshot;
  step(ticks?: number): ClanfireSnapshot;
  setPaused(paused: boolean): void;
  setSpeed(multiplier: number): void;
  setRevealFog(reveal: boolean): void;
  setObserverMode(enabled: boolean): void;
  addResources(playerId?: PlayerId, amount?: number): void;
  restart(opts?: RestartOptions): ClanfireSnapshot;
  issueCommand(cmd: SimCommand): void;
  centerCameraOnPlayer(playerId?: PlayerId): void;
  startTutorial(mode?: TutorialMode): TutorialStateSnapshot;
  startHotkeyTutorial(): TutorialStateSnapshot;
  skipTutorialStep(): TutorialStateSnapshot;
  exitTutorial(): void;
  getTutorialState(): TutorialStateSnapshot;
}

declare global {
  interface Window {
    __clanfire?: ClanfireDebugApi;
  }
}

export function attachDebugApi(api: ClanfireDebugApi): void {
  window.__clanfire = api;
}
