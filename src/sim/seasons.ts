import type { ResourceType } from "../data/schema.ts";

export type SeasonId = "spring" | "summer" | "autumn" | "winter";

/** 60 seconds per season at 20 ticks/sec. */
export const SEASON_DURATION_TICKS = 1200;

export interface SeasonDef {
  id: SeasonId;
  name: string;
  /** Permille multipliers (1000 = 100%). */
  multipliers: Record<ResourceType, number>;
  accentHex: string;
}

export const SEASONS: readonly SeasonDef[] = [
  {
    id: "spring",
    name: "Spring",
    multipliers: { food: 1200, timber: 1000, flint: 1000 },
    accentHex: "#6de07a",
  },
  {
    id: "summer",
    name: "Summer",
    multipliers: { food: 1000, timber: 1150, flint: 1100 },
    accentHex: "#f0c850",
  },
  {
    id: "autumn",
    name: "Autumn",
    multipliers: { food: 1150, timber: 1000, flint: 1000 },
    accentHex: "#e48c44",
  },
  {
    id: "winter",
    name: "Winter",
    multipliers: { food: 750, timber: 900, flint: 1150 },
    accentHex: "#7ec8f2",
  },
];

export interface SeasonState {
  season: SeasonDef;
  index: number;
  ticksIntoSeason: number;
  ticksRemaining: number;
  progressPct: number;
}

/** Pure deterministic season lookup from simulation tick. */
export function getSeasonAtTick(tick: number): SeasonState {
  const safeTick = Math.max(0, Math.floor(tick));
  const index = Math.floor(safeTick / SEASON_DURATION_TICKS) % SEASONS.length;
  const ticksIntoSeason = safeTick % SEASON_DURATION_TICKS;
  const ticksRemaining = SEASON_DURATION_TICKS - ticksIntoSeason;
  const season = SEASONS[index]!;
  return {
    season,
    index,
    ticksIntoSeason,
    ticksRemaining,
    progressPct: Math.floor((ticksIntoSeason * 100) / SEASON_DURATION_TICKS),
  };
}
