import type { FactionDef, FactionId } from "../schema.ts";
import { SAPIENS_FACTION } from "./sapiens.ts";
import { NEANDERTHAL_FACTION } from "./neanderthal.ts";
import { DENISOVAN_FACTION } from "./denisovan.ts";

export const FACTIONS: Record<FactionId, FactionDef> = {
  sapiens: SAPIENS_FACTION,
  neanderthal: NEANDERTHAL_FACTION,
  denisovan: DENISOVAN_FACTION,
};

export function getFaction(id: FactionId): FactionDef {
  const faction = FACTIONS[id];
  if (!faction) {
    throw new Error(`Unknown faction: ${id}`);
  }
  return faction;
}
