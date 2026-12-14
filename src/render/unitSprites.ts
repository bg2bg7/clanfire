export type RGB = readonly [number, number, number];
export type RGBA = readonly [number, number, number, number];

export interface TeamColorRamp {
  light: RGB;
  mid: RGB;
  dark: RGB;
}

export interface UnitSkinRamp {
  light: RGB;
  mid: RGB;
  dark: RGB;
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

/**
 * Derives a 3-tone pixel-art shading ramp (highlight, midtone, shadow) from a
 * single base RGB team color, shifting highlights slightly warmer/brighter and
 * shadows slightly cooler/deeper for crisp readability.
 */
export function deriveTeamColorRamp(base: RGB): TeamColorRamp {
  const [r, g, b] = base;
  return {
    light: [clampByte(r * 1.24 + 22), clampByte(g * 1.22 + 20), clampByte(b * 1.18 + 16)],
    mid: [clampByte(r), clampByte(g), clampByte(b)],
    dark: [clampByte(r * 0.64), clampByte(g * 0.62), clampByte(b * 0.68)],
  };
}

export interface UnitSpriteSpec {
  key: string;
  defaultTeamColor: RGB;
  skin: UnitSkinRamp;
  hair: { light: RGB; dark: RGB };
  /** 32 rows x 32 columns of semantic palette tokens. */
  grid: readonly string[];
}

const SAPIENS_SKIN: UnitSkinRamp = {
  light: [228, 182, 144],
  mid: [204, 156, 118],
  dark: [164, 116, 82],
};

const NEANDERTHAL_SKIN: UnitSkinRamp = {
  light: [216, 174, 144],
  mid: [190, 146, 118],
  dark: [152, 108, 84],
};

const DENISOVAN_SKIN: UnitSkinRamp = {
  light: [222, 182, 148],
  mid: [196, 154, 122],
  dark: [156, 116, 88],
};

const DARK_HAIR = { light: [78, 54, 38] as RGB, dark: [44, 30, 22] as RGB };
const RUSSET_HAIR = { light: [108, 66, 40] as RGB, dark: [64, 38, 24] as RGB };
const RAVEN_HAIR = { light: [66, 56, 70] as RGB, dark: [36, 30, 42] as RGB };

/**
 * Semantic palette tokens used in every 32x32 unit grid:
 *   . = transparent
 *   z = soft ground contact shadow (semi-transparent)
 *   O = dark tinted pixel outline (#1c1614)
 *   T / t / d = team color highlight / mid / shadow (palette-swappable!)
 *   S / s / k = skin highlight / mid / shadow
 *   H / h = hair/beard highlight / shadow
 *   L / l = leather/hide light / dark
 *   P / p / u = fur pelt light / mid / shadow
 *   B / b = carved bone/ivory light / dark
 *   W / w = wood/basket light / dark
 *   M / m = flint/stone light / dark
 *   X / x / v = obsidian gleam / blade / deep shadow
 *   C / c = highland crystal glow / mid
 *   F / f / r = fire white-yellow / orange / red-orange
 *   E = cream feather / warpaint highlight
 */
function buildPalette(
  team: TeamColorRamp,
  skin: UnitSkinRamp,
  hair: { light: RGB; dark: RGB },
): Record<string, RGBA> {
  return {
    z: [16, 20, 14, 120],
    O: [28, 22, 20, 255],
    T: [team.light[0], team.light[1], team.light[2], 255],
    t: [team.mid[0], team.mid[1], team.mid[2], 255],
    d: [team.dark[0], team.dark[1], team.dark[2], 255],
    S: [skin.light[0], skin.light[1], skin.light[2], 255],
    s: [skin.mid[0], skin.mid[1], skin.mid[2], 255],
    k: [skin.dark[0], skin.dark[1], skin.dark[2], 255],
    H: [hair.light[0], hair.light[1], hair.light[2], 255],
    h: [hair.dark[0], hair.dark[1], hair.dark[2], 255],
    L: [176, 134, 88, 255],
    l: [122, 86, 52, 255],
    P: [212, 202, 186, 255],
    p: [158, 146, 132, 255],
    u: [104, 94, 84, 255],
    B: [232, 222, 194, 255],
    b: [176, 162, 132, 255],
    W: [164, 118, 66, 255],
    w: [112, 74, 38, 255],
    M: [210, 218, 226, 255],
    m: [134, 144, 156, 255],
    X: [214, 192, 242, 255],
    x: [94, 76, 122, 255],
    v: [48, 38, 68, 255],
    C: [148, 246, 194, 255],
    c: [182, 128, 232, 255],
    F: [255, 244, 156, 255],
    f: [255, 162, 46, 255],
    r: [222, 76, 36, 255],
    E: [242, 234, 214, 255],
  };
}

// ============================================================================
// HOMO SAPIENS - THE PAINTED CLANS
// Silhouette: Lean, upright, agile; feathered headbands, painted wraps.
// ============================================================================

/** Sapiens Forager: hunched gatherer carrying a large woven basket + digging stick */
const SAPIENS_FORAGER_GRID: readonly string[] = [
  "................................",
  "................................",
  "................................",
  "................................",
  "................................",
  ".............OOOOO..............",
  "............OHHHhhO.............",
  "...........OTTTTttO.............",
  "...........OSSSSssO.............",
  "...........OSOsSOsO.............",
  "............OssssO..............",
  "......OOOOO..OkkO...............",
  ".....OWwWwWOOTTTtO..............",
  "....OWwWwWwWOTTTtOO.............",
  "....OwWwWwWwOTtttSO.............",
  "....OWwWwWwWOtttSSO..O..........",
  "....OwWwWwWwOdddSO..OWO.........",
  ".....OWwWwWOOLlLO..OWO..........",
  "......OOOOO.OTttO.OWO...........",
  "...........OTtddOOWO............",
  "...........OdddOOWO.............",
  "...........OsO.OsO..............",
  "...........OsO.OsO..............",
  "...........OkO.OkO..............",
  "..........OLlO.OLlO.............",
  "..........OOOO.OOOO.............",
  ".........zzzzzzzzzzzz...........",
  "........zzzzzzzzzzzzzz..........",
  ".........zzzzzzzzzzzz...........",
  "................................",
  "................................",
  "................................",
];

/** Sapiens Spear Runner: feathered plume, small round hide buckler, angled forward spear */
const SAPIENS_SPEAR_RUNNER_GRID: readonly string[] = [
  ".............OO............OO...",
  "............OEO...........OMMO..",
  ".............OEO.........OMmmO..",
  "............OHhOO........OmmO...",
  "...........OHHHhhO.......OWO....",
  "..........OTTTTttO......OWO.....",
  "...........OSSSSssO....OWO......",
  "...........OSOsSOsO...OWO.......",
  "............OssssO...OWO........",
  ".............OkkO...OWO.........",
  ".........OO.OTTTtO.OWO..........",
  ".......OOLlOOTETtOOWO...........",
  "......OLlLLlOTtttOWO............",
  "......OLlTTlOTttOWO.............",
  "......OLlLLlOdddOsO.............",
  ".......OOLlOOLlLOO..............",
  ".........OO.OTttO...............",
  "...........OTtddO...............",
  "..........OtdO.OtdO.............",
  "..........OsO...OsO.............",
  ".........OsO.....OsO............",
  ".........OkO.....OkO............",
  "........OLlO.....OLlO...........",
  "........OOOO.....OOOO...........",
  ".......zzzzzzzzzzzzzzzz.........",
  "......zzzzzzzzzzzzzzzzzz........",
  ".......zzzzzzzzzzzzzzzz.........",
  "................................",
  "................................",
  "................................",
  "................................",
  "................................",
];

/** Sapiens Atlatl Skirmisher: hooked L-shaped throwing stick cocked high with loaded dart */
const SAPIENS_ATLATL_GRID: readonly string[] = [
  "......................OO........",
  ".....................OMMO.......",
  "..........OO....OO..OMmO........",
  ".........OEO...OWWOOmmO.........",
  "..........OE..OWwWWWO...........",
  "..........OOOOO.OOOWO.O.........",
  ".........OHHHhhO...OWOWO........",
  "........OTTTTttO....OOWO........",
  ".........OSSSSssO....OWO........",
  ".........OSOsSOsO...OsO.........",
  "..........OssssO...OsO..........",
  ".......OO..OkkO...OsO...........",
  "......OWwOOTTTtO.OsO............",
  "......OWwOOTETtOOsO.............",
  ".......OO.OTtttOO...............",
  ".........OStttdO................",
  "........OsOdddO.................",
  "........OOOLlLO.................",
  "..........OTttO.................",
  ".........OTtddO.................",
  ".........OtdOtdO................",
  "........OsO..OsO................",
  "........OkO...OkO...............",
  ".......OLlO...OLlO..............",
  ".......OOOO...OOOO..............",
  ".......zzzzzzzzzzzzzz...........",
  "......zzzzzzzzzzzzzzzz..........",
  ".......zzzzzzzzzzzzzz...........",
  "................................",
  "................................",
  "................................",
  "................................",
];

/** Sapiens Fire Bearer: dramatic feathered war-crest + tall blazing fire brazier/torch */
const SAPIENS_FIRE_BEARER_GRID: readonly string[] = [
  ".......................OO.......",
  "......................OrfO......",
  ".........OO.OO.OO....OrFfO......",
  "........OEOOEOOEO...OrFFfO......",
  ".........OEOEOEO....OrrffO......",
  ".........OHHHHhhO....OrfO.......",
  "........OTTTTTttO....OOOO.......",
  ".........OSSSSssO...OWwWO.......",
  ".........OSOsSOsO....OWO........",
  "..........OssssO.....OWO........",
  "...........OkkO......OWO........",
  ".........OOTTTtOO...OWO.........",
  "........OSTTETttSO.OsO..........",
  ".......OsOTttttdOOsO............",
  ".......OEOOTttddOO..............",
  "......OfrO.OdddO................",
  ".......OO..OLlLO................",
  "..........OTtEtO................",
  "..........OTttdO................",
  ".........OtdOOtdO...............",
  ".........OsO..OsO...............",
  ".........OkO..OkO...............",
  "........OLlO..OLlO..............",
  "........OOOO..OOOO..............",
  ".......zzzzzzzzzzzzzzzz.........",
  "......zzzzzzzzzzzzzzzzzz........",
  ".......zzzzzzzzzzzzzzzz.........",
  "................................",
  "................................",
  "................................",
  "................................",
  "................................",
];

// ============================================================================
// HOMO NEANDERTHALENSIS - THE RIDGE KIN
// Silhouette: Broad-shouldered, stocky, hunched; heavy fur pelts & thick beards.
// ============================================================================

/** Neanderthal Gatherer: stocky bearded worker hauling a bulky fur hide-pack + antler pick */
const NEANDERTHAL_GATHERER_GRID: readonly string[] = [
  "................................",
  "................................",
  "................................",
  "................................",
  "................................",
  "............OOOOOO..............",
  "...........OHHHHhhO.............",
  "...........OSSSSssO.............",
  "...........OSOsSOsO.............",
  ".....OOOOO.OHHhhHHO.............",
  "....OPpPpPOOHhhhhO..............",
  "...OPpPpPpPOPPppPO..............",
  "...OpPpPpPpOTTTttOO.............",
  "...OPpPpPpPOTTTttSO..OOO........",
  "...OpPpPpPpOTtttddO.OBbBO.......",
  "....OPpPpPOOTtttddO..OWO........",
  ".....OOOOO.OddddddO..OWO........",
  "..........OOLlLlLOO.OWO.........",
  "..........OTttdddO..OO..........",
  "..........OTtdddO...............",
  "..........OtdOOtdO..............",
  "..........OsO..OsO..............",
  ".........OPpO..OPpO.............",
  ".........OuuO..OuuO.............",
  ".........OOOO..OOOO.............",
  "........zzzzzzzzzzzzzz..........",
  ".......zzzzzzzzzzzzzzzz.........",
  "........zzzzzzzzzzzzzz..........",
  "................................",
  "................................",
  "................................",
  "................................",
];

/** Neanderthal Club Breaker: massive broad-shouldered brute with huge war-club over shoulder */
const NEANDERTHAL_CLUB_BREAKER_GRID: readonly string[] = [
  ".....................OOOO.......",
  "....................OWWWwO......",
  "...................OWWWwwO......",
  "..................OWWWwwwO......",
  "...........OOOOOO.OWWwwwO.......",
  "..........OHHHHhhOOWWwwO........",
  "..........OSSSSssOOWwwO.........",
  "..........OSOsSOsOOWwO..........",
  "..........OHHhhHHOOWO...........",
  "........OOPPppPPOOOWO...........",
  ".......OPPPpppPPPOsO............",
  "......OPpOTTTTttPOsO............",
  "......OuOOTTTTttOO..............",
  "......OsOOTtttddO...............",
  "......OsOOTtttddO...............",
  ".......OO.OddddddO..............",
  ".........OOLlLlLOO..............",
  ".........OTttdddO...............",
  ".........OTttdddO...............",
  "........OtdO..OtdO..............",
  "........OsO....OsO..............",
  ".......OPpO....OPpO.............",
  ".......OuuO....OuuO.............",
  ".......OOOO....OOOO.............",
  "......zzzzzzzzzzzzzzzzzz........",
  ".....zzzzzzzzzzzzzzzzzzzz.......",
  "......zzzzzzzzzzzzzzzzzz........",
  "................................",
  "................................",
  "................................",
  "................................",
  "................................",
];

/** Neanderthal Spearman: heavy fur-cloaked frontliner with broad thrusting spear + bone chestguard */
const NEANDERTHAL_SPEARMAN_GRID: readonly string[] = [
  ".........................OO.....",
  "........................OMMO....",
  ".......................OMmMO....",
  ".......................OMmmO....",
  "...........OOOOOO.......OmmO....",
  "..........OHHHHhhO......OWO.....",
  "..........OSSSSssO......OWO.....",
  "..........OSOsSOsO.....OWO......",
  "..........OHHhhHHO.....OWO......",
  "........OOPPppPPOO....OWO.......",
  ".......OPPPpppPPPO....OWO.......",
  "......OPpOTBBTttPO...OWO........",
  "......OpOOTbBTttOO..OWO.........",
  "......OpOOTtttddO..OsO..........",
  "......OuOOTtttddO.OWO...........",
  "......OuO.OddddddOWO............",
  ".......OOOOLlLlLOOWO............",
  ".........OTttdddOOWO............",
  ".........OTttdddO.O.............",
  "........OtdO..OtdO..............",
  "........OsO....OsO..............",
  ".......OPpO....OPpO.............",
  ".......OuuO....OuuO.............",
  ".......OOOO....OOOO.............",
  "......zzzzzzzzzzzzzzzzzz........",
  ".....zzzzzzzzzzzzzzzzzzzz.......",
  "......zzzzzzzzzzzzzzzzzz........",
  "................................",
  "................................",
  "................................",
  "................................",
  "................................",
];

/** Neanderthal Tracker: crouched wolf-pelt hooded scout with javelins on back + snare */
const NEANDERTHAL_TRACKER_GRID: readonly string[] = [
  "................................",
  "........OO......................",
  ".......OMMO.....................",
  "........OWO..OO..OO.............",
  ".........OWOOPO..OPO............",
  "..........OOPPPppPPO............",
  ".........OPPPppppPPO............",
  ".........OPOSSSSssPO............",
  ".........OPOSOsSOsPO............",
  "..........OOHHhhHHO.............",
  "........OOPPpppppPOO............",
  ".......OPpOTTTTttPpO............",
  "......OPpOOTTTTttPOsO...........",
  "......OuO.OTtttddOOsO..OO.......",
  ".......OO.OTtttddO.OO.OLlO......",
  "..........OddddddO...OL..lO.....",
  ".........OOLlLlLOO...OL..lO.....",
  "........OTttO.OdddO...OLlO......",
  ".......OTtdO...OtdO....OO.......",
  ".......OsO......OsO.............",
  "......OPpO......OPpO............",
  "......OuuO......OuuO............",
  "......OOOO......OOOO............",
  ".....zzzzzzzzzzzzzzzzzz.........",
  "....zzzzzzzzzzzzzzzzzzzz........",
  ".....zzzzzzzzzzzzzzzzzz.........",
  "................................",
  "................................",
  "................................",
  "................................",
  "................................",
  "................................",
];

// ============================================================================
// DENISOVANS - THE HIGHLAND CRAFTERS
// Silhouette: Cloaked/robed highland frame, bone masks/antlers, obsidian & crystal.
// ============================================================================

/** Denisovan Artisan: wide conical highland hat, bone satchel, knapping hammer */
const DENISOVAN_ARTISAN_GRID: readonly string[] = [
  "................................",
  "................................",
  "................................",
  "..............OOOO..............",
  "............OOTTTTtO............",
  "..........OOTTTTTtttO...........",
  "........OOTTTTTTttttddO.........",
  "........OOOOOOOOOOOOOOO.........",
  "...........OSSSSssO.............",
  "...........OSOsSOsO.............",
  "............OssssO..............",
  "......OOOO..OBbbBO..............",
  ".....OBbBBO.OTTTtO..............",
  "....OBbBbBBOOTTTtOO...OO........",
  "....ObBbBbBOTtttddO..OMmO.......",
  "....OBbBbBBOTtttddO..OMmO.......",
  ".....OBbBBO.OdddSO...OWO........",
  "......OOOO.OOLlLOO..OWO.........",
  "..........OTttdddO..OO..........",
  ".........OTttddddO..............",
  ".........OdddOOddO..............",
  "..........OsO..OsO..............",
  ".........OLlO..OLlO.............",
  ".........OOOO..OOOO.............",
  "........zzzzzzzzzzzzzz..........",
  ".......zzzzzzzzzzzzzzzz.........",
  "........zzzzzzzzzzzzzz..........",
  "................................",
  "................................",
  "................................",
  "................................",
  "................................",
];

/** Denisovan Blade Warden: horned bone mask/helm, layered cloak, wide gleaming obsidian greatsword */
const DENISOVAN_BLADE_WARDEN_GRID: readonly string[] = [
  "........................OO......",
  ".......................OXxO.....",
  ".........OO......OO...OXxxO.....",
  "........OBO......OBO..OXxvO.....",
  "........OBbOOOOOObBO.OXxxvO.....",
  ".........OBBBBBbbBO..OXxvO......",
  ".........OBOOBBOOBO..OXxvO......",
  ".........OBBbbbbBBO.OXxxvO......",
  "..........ObbbbbbO..OXxvO.......",
  ".........OOTTTTTtOO.OXvO........",
  ".......OOBBOTTTttBO.OOO.........",
  "......OBbBOTTTTttBOOBBO.........",
  "......ObbOTttttddOOsBO..........",
  "......OTtOTttttddOOsO...........",
  "......OtdOOTttdddOO.............",
  "......OddO.OLlLlLO..............",
  ".......OO.OTttdddO..............",
  ".........OTttddddO..............",
  "........OTtdO.OdddO.............",
  "........OddO...OddO.............",
  "........OsO.....OsO.............",
  ".......OLlO.....OLlO............",
  ".......OOOO.....OOOO............",
  "......zzzzzzzzzzzzzzzz..........",
  ".....zzzzzzzzzzzzzzzzzz.........",
  "......zzzzzzzzzzzzzzzz..........",
  "................................",
  "................................",
  "................................",
  "................................",
  "................................",
  "................................",
];

/** Denisovan Sling Caster: highland hood/scarf, wide stance, overhead spinning obsidian sling */
const DENISOVAN_SLING_CASTER_GRID: readonly string[] = [
  "................OOOOOOO.........",
  "..............OOLlLLlLLO........",
  ".............OLlO.....OLlO......",
  "............OLO........OXxO.....",
  "...........OOOOO.......OXXvO....",
  ".........OOTTTTtO......OxxvO....",
  "........OTTTTTttO.......OOO.....",
  "........OTOSSSSsO........OL.....",
  "........OTOSOsSOO.......OLO.....",
  ".........OOssssO.......OLO......",
  "..........OBbbBO......OsO.......",
  "........OOTTTTtOO....OsO........",
  ".......OSTTTTttSO...OsO.........",
  "......OsOOTtttddO..OsO..........",
  "......OO..OTttddO.OO............",
  "..........OddddddO..............",
  ".........OOLlLlLOO..............",
  "........OTttO.OdddO.............",
  ".......OTtdO...OdddO............",
  ".......OsO......OsO.............",
  "......OsO........OsO............",
  ".....OLlO........OLlO...........",
  ".....OOOO........OOOO...........",
  "....zzzzzzzzzzzzzzzzzzzz........",
  "...zzzzzzzzzzzzzzzzzzzzzz.......",
  "....zzzzzzzzzzzzzzzzzzzz........",
  "................................",
  "................................",
  "................................",
  "................................",
  "................................",
  "................................",
];

/** Denisovan Bone Mystic: branching antler bone crown, long flowing highland robe, glowing crystal staff */
const DENISOVAN_BONE_MYSTIC_GRID: readonly string[] = [
  ".......OO..........OO...OOO.....",
  "......OBO..........OBO.OcCcO....",
  ".......OBO.OO..OO.OBO.OcCCCcO...",
  "........OBOBO..OBOBO..OcCCccO...",
  ".........OBBBBBbbBO....OccO.....",
  "..........OSSSSssO.....OBBO.....",
  "..........OSOsSOsO......OBO.....",
  "...........OssssO.......OBO.....",
  "..........OBBBBBBO......OBO.....",
  "........OOTTTTTttOO....OBO......",
  ".......OTTTTBBttddO...OBO.......",
  "......OTttOTbBttddO..OsO........",
  "......OTtOOTttttddO.OBO.........",
  "......OtdOOTttttddO.OBO.........",
  "......OtdOOTtttdddO.OBO.........",
  "......OddOOTtttdddO.OBO.........",
  ".......OO.OTttddddO.OBO.........",
  ".........OTtttddddO.OBO.........",
  ".........OTttdddddO.OBO.........",
  "........OTtttddddddOOBO.........",
  "........OTttdddddddOOBO.........",
  "........OdddBdddBddOOBO.........",
  "........OOOOOOOOOOOO.OO.........",
  ".......zzzzzzzzzzzzzzzz.........",
  "......zzzzzzzzzzzzzzzzzz........",
  ".......zzzzzzzzzzzzzzzz.........",
  "................................",
  "................................",
  "................................",
  "................................",
  "................................",
  "................................",
];

export const UNIT_SPRITES: readonly UnitSpriteSpec[] = [
  // Homo Sapiens (warm ochre defaults)
  {
    key: "sapiens_forager",
    defaultTeamColor: [215, 118, 52],
    skin: SAPIENS_SKIN,
    hair: DARK_HAIR,
    grid: SAPIENS_FORAGER_GRID,
  },
  {
    key: "sapiens_spear_runner",
    defaultTeamColor: [225, 104, 42],
    skin: SAPIENS_SKIN,
    hair: DARK_HAIR,
    grid: SAPIENS_SPEAR_RUNNER_GRID,
  },
  {
    key: "sapiens_atlatl",
    defaultTeamColor: [235, 142, 62],
    skin: SAPIENS_SKIN,
    hair: DARK_HAIR,
    grid: SAPIENS_ATLATL_GRID,
  },
  {
    key: "sapiens_fire_bearer",
    defaultTeamColor: [198, 72, 48],
    skin: SAPIENS_SKIN,
    hair: DARK_HAIR,
    grid: SAPIENS_FIRE_BEARER_GRID,
  },

  // Neanderthals (glacier slate blue defaults)
  {
    key: "neanderthal_gatherer",
    defaultTeamColor: [92, 138, 178],
    skin: NEANDERTHAL_SKIN,
    hair: RUSSET_HAIR,
    grid: NEANDERTHAL_GATHERER_GRID,
  },
  {
    key: "neanderthal_club_breaker",
    defaultTeamColor: [72, 122, 168],
    skin: NEANDERTHAL_SKIN,
    hair: RUSSET_HAIR,
    grid: NEANDERTHAL_CLUB_BREAKER_GRID,
  },
  {
    key: "neanderthal_spearman",
    defaultTeamColor: [64, 108, 156],
    skin: NEANDERTHAL_SKIN,
    hair: RUSSET_HAIR,
    grid: NEANDERTHAL_SPEARMAN_GRID,
  },
  {
    key: "neanderthal_tracker",
    defaultTeamColor: [112, 156, 192],
    skin: NEANDERTHAL_SKIN,
    hair: RUSSET_HAIR,
    grid: NEANDERTHAL_TRACKER_GRID,
  },

  // Denisovans (highland amethyst defaults)
  {
    key: "denisovan_artisan",
    defaultTeamColor: [148, 108, 172],
    skin: DENISOVAN_SKIN,
    hair: RAVEN_HAIR,
    grid: DENISOVAN_ARTISAN_GRID,
  },
  {
    key: "denisovan_blade_warden",
    defaultTeamColor: [126, 86, 156],
    skin: DENISOVAN_SKIN,
    hair: RAVEN_HAIR,
    grid: DENISOVAN_BLADE_WARDEN_GRID,
  },
  {
    key: "denisovan_sling_caster",
    defaultTeamColor: [164, 118, 188],
    skin: DENISOVAN_SKIN,
    hair: RAVEN_HAIR,
    grid: DENISOVAN_SLING_CASTER_GRID,
  },
  {
    key: "denisovan_bone_mystic",
    defaultTeamColor: [112, 74, 146],
    skin: DENISOVAN_SKIN,
    hair: RAVEN_HAIR,
    grid: DENISOVAN_BONE_MYSTIC_GRID,
  },
];

export type UnitAnimFrame = "idle" | "w1" | "w2" | "act";
export const UNIT_ANIM_FRAMES: readonly UnitAnimFrame[] = ["idle", "w1", "w2", "act"];

export function unitFrameSpriteKey(baseKey: string, frame: UnitAnimFrame): string {
  return frame === "idle" ? baseKey : `${baseKey}_${frame}`;
}

/**
 * Deterministically transforms a 32x32 base unit grid into a crisp pixel-art
 * animation frame (walk stride A/B or attack/work action lunge) while keeping
 * ground shadows anchored and animating dynamic accents (flames & crystals).
 */
export function generateUnitAnimGrid(
  grid: readonly string[],
  frame: UnitAnimFrame,
): string[] {
  if (frame === "idle") return [...grid];

  const H = 32;
  const W = 32;
  const out: string[][] = Array.from({ length: H }, () => Array(W).fill("."));

  // Locate ground shadow row band so we keep contact shadows planted
  let shadowStart = 24;
  for (let y = 0; y < H; y++) {
    if (grid[y]!.includes("z")) {
      shadowStart = y;
      break;
    }
  }
  const legStart = Math.max(17, shadowStart - 6);
  const midX = 15;

  const setCell = (x: number, y: number, ch: string) => {
    if (x < 0 || x >= W || y < 0 || y >= H) return;
    if (ch === ".") return;
    // Don't let shadow overwrite opaque pixels
    if (ch === "z" && out[y]![x] !== ".") return;
    out[y]![x] = ch;
  };

  for (let y = 0; y < H; y++) {
    const row = grid[y]!;
    for (let x = 0; x < W; x++) {
      let ch = row[x]!;
      if (ch === ".") continue;

      // Ground contact shadow stays anchored on the ground plane
      if (ch === "z") {
        setCell(x, y, ch);
        continue;
      }

      // Dynamic flame & crystal shimmer on alternating frames
      if (frame === "w1" || frame === "act") {
        if (ch === "f") ch = "F";
        else if (ch === "r") ch = "f";
        else if (ch === "c") ch = "C";
      } else if (frame === "w2") {
        if (ch === "F") ch = "f";
        else if (ch === "C") ch = "c";
      }

      let dx = 0;
      let dy = 0;

      if (frame === "w1") {
        if (y < legStart) {
          // Crisp 1px vertical walk bob on upper body & weapon
          dy = -1;
        } else {
          // Stride A: left leg steps forward, right leg lifts back
          if (x < midX) {
            dx = -1;
          } else {
            dx = 1;
            dy = -1;
          }
        }
      } else if (frame === "w2") {
        if (y < legStart) {
          // Slight opposing sway on stride B
          dy = 0;
          dx = x >= 20 ? 1 : 0;
        } else {
          // Stride B: right leg steps forward, left leg lifts back
          if (x < midX) {
            dx = 1;
            dy = -1;
          } else {
            dx = -1;
          }
        }
      } else if (frame === "act") {
        // Action / attack / work lunge: torso leans forward, right-side weapon thrusts/swings
        if (y < legStart) {
          if (x >= 19) {
            dx = 2;
            dy = y < 10 ? 1 : -1;
          } else {
            dx = 1;
          }
        } else {
          // Planted braced stance
          dx = x >= midX ? 1 : 0;
        }
      }

      setCell(x + dx, y + dy, ch);
    }
  }

  // On action frame, add a subtle 2px kinetic gleam near the rightmost weapon tip
  if (frame === "act") {
    let tipX = -1;
    let tipY = -1;
    for (let y = 1; y < legStart; y++) {
      for (let x = W - 1; x >= 20; x--) {
        const c = out[y]![x]!;
        if (c !== "." && c !== "z") {
          if (x > tipX) {
            tipX = x;
            tipY = y;
          }
          break;
        }
      }
    }
    if (tipX >= 20 && tipY >= 1) {
      if (tipX + 1 < W && out[tipY]![tipX + 1] === ".") out[tipY]![tipX + 1] = "E";
      if (tipY - 1 >= 0 && out[tipY - 1]![tipX] === ".") out[tipY - 1]![tipX] = "E";
    }
  }

  return out.map((r) => r.join(""));
}

/**
 * Renders a 32x32 semantic palette grid into an RGBA atlas buffer at (ox, oy).
 * If teamColorOverride is supplied, the unit's team-color tokens (T/t/d) use
 * that color ramp instead of the faction's default color (for mirror matches
 * and campaign player colors).
 */
export function paintUnitSprite(
  rgba: Uint8ClampedArray,
  atlasWidth: number,
  atlasHeight: number,
  ox: number,
  oy: number,
  spec: UnitSpriteSpec,
  teamColorOverride?: RGB,
  frame: UnitAnimFrame = "idle",
): void {
  const ramp = deriveTeamColorRamp(teamColorOverride ?? spec.defaultTeamColor);
  const palette = buildPalette(ramp, spec.skin, spec.hair);
  const grid = frame === "idle" ? spec.grid : generateUnitAnimGrid(spec.grid, frame);
  const rows = grid.length;

  for (let y = 0; y < rows; y++) {
    const row = grid[y]!;
    const py = oy + y;
    if (py < 0 || py >= atlasHeight) continue;
    for (let x = 0; x < row.length; x++) {
      const ch = row[x]!;
      if (ch === ".") continue;
      const color = palette[ch];
      if (!color) continue;
      const px = ox + x;
      if (px < 0 || px >= atlasWidth) continue;
      const idx = (py * atlasWidth + px) * 4;
      rgba[idx] = color[0];
      rgba[idx + 1] = color[1];
      rgba[idx + 2] = color[2];
      rgba[idx + 3] = color[3];
    }
  }
}
