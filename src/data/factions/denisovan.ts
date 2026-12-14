import type { FactionDef } from "../schema.ts";

/**
 * Faction 3 stub: Denisovans (The Highland Crafters).
 * Included in the faction registry from day one so all simulation, UI, and AI
 * systems remain strictly faction-agnostic. Full roster planned post-vertical-slice.
 */
export const DENISOVAN_FACTION: FactionDef = {
  id: "denisovan",
  name: "Denisovans",
  subtitle: "The Highland Crafters (Planned)",
  implemented: false,
  primaryColor: [148, 108, 172], // highland amethyst/slate
  accentColor: [218, 198, 146], // carved bone
  startingTownHall: "",
  startingWorker: "",
  startingWorkersCount: 4,
  abilities: {},
  units: {},
  buildings: {},
  techs: {},
};
