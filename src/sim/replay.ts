import { World, type MatchConfig } from "./world.ts";
import type { SimCommand } from "./types.ts";

export interface ReplayEntry {
  tick: number;
  commands: SimCommand[];
}

export interface ReplayLog {
  config: MatchConfig;
  totalTicks: number;
  entries: ReplayEntry[];
  finalStateHash: number;
}

/**
 * Records commands per tick and replays them on a fresh World
 * to verify bit-identical deterministic execution.
 */
export class ReplayRecorder {
  private readonly config: MatchConfig;
  private readonly entries: ReplayEntry[] = [];

  constructor(config: MatchConfig) {
    this.config = config;
  }

  record(tick: number, commands: SimCommand[]): void {
    if (commands.length > 0) {
      this.entries.push({ tick, commands: structuredClone(commands) });
    }
  }

  finalize(world: World): ReplayLog {
    return {
      config: this.config,
      totalTicks: world.tick,
      entries: this.entries,
      finalStateHash: world.computeStateHash(),
    };
  }
}

export function runReplay(log: ReplayLog): { world: World; matchesHash: boolean } {
  const world = new World(log.config);
  let idx = 0;
  for (let t = 0; t < log.totalTicks; t++) {
    let cmds: SimCommand[] = [];
    if (idx < log.entries.length && log.entries[idx]!.tick === t) {
      cmds = log.entries[idx]!.commands;
      idx++;
    }
    world.step(cmds);
  }
  const hash = world.computeStateHash();
  return { world, matchesHash: hash === log.finalStateHash };
}
