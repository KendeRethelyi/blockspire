import { hashSeed, Mulberry32 } from './prng';
import { createStarterBoard } from './starterBoard';
import type { FloorBiome, LevelConfig, LevelObjective } from './types';

export const LEVELS_PER_FLOOR = 100;

const BIOMES: readonly Omit<FloorBiome, 'ascension'>[] = [
  { id: 'sunlit-meadow', title: { en: 'Sunlit Meadow', de: 'Sonnenhof' }, accentPalette: ['#efb84c', '#a4c86c', '#fff4c4'] },
  { id: 'coral-reef', title: { en: 'Coral Reef', de: 'Korallenriff' }, accentPalette: ['#fb817c', '#39b9b0', '#fbe4ca'] },
  { id: 'amber-temple', title: { en: 'Amber Temple', de: 'Bernsteintempel' }, accentPalette: ['#efa638', '#be661e', '#f6d792'] },
  { id: 'crystal-cavern', title: { en: 'Crystal Cavern', de: 'Kristallgrotte' }, accentPalette: ['#9d83e8', '#5ccde3', '#e3d3ff'] },
  { id: 'starlight-observatory', title: { en: 'Starlight Observatory', de: 'Sternwarte' }, accentPalette: ['#aba6f7', '#5973df', '#fff0ad'] },
  { id: 'magma-forge', title: { en: 'Magma Forge', de: 'Vulkanschmiede' }, accentPalette: ['#fd653e', '#b63355', '#ffc273'] },
  { id: 'aether-peak', title: { en: 'Aether Peak', de: 'Äthergipfel' }, accentPalette: ['#96ebde', '#698af0', '#ecf8ff'] },
];

function romanNumeral(value: number): string {
  let roman = '';
  if (value >= 4000) {
    roman = `(${romanNumeral(Math.floor(value / 1000))})`;
    value %= 1000;
  }
  const numerals = [
    [1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'],
    [50, 'L'], [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I'],
  ] as const;
  for (const [unit, label] of numerals) {
    roman += label.repeat(Math.floor(value / unit));
    value %= unit;
  }
  return roman;
}

function assertPositiveInteger(value: number, label: string): void {
  if (!Number.isSafeInteger(value) || value < 1) throw new RangeError(`Invalid ${label}: ${value}`);
}

export function getTowerCoordinates(globalLevel: number): { floor: number; levelInFloor: number } {
  assertPositiveInteger(globalLevel, 'global level');
  return {
    floor: Math.floor((globalLevel - 1) / LEVELS_PER_FLOOR) + 1,
    levelInFloor: (globalLevel - 1) % LEVELS_PER_FLOOR + 1,
  };
}

export function getFloorBiome(floor: number): FloorBiome {
  assertPositiveInteger(floor, 'floor');
  const base = BIOMES[(floor - 1) % BIOMES.length];
  const ascension = Math.floor((floor - 1) / BIOMES.length);
  const roman = romanNumeral(ascension);
  const title = ascension === 0 ? { ...base.title } : {
    en: `${base.title.en} · Ascended ${roman}`,
    de: `${base.title.de} · Aufgestiegen ${roman}`,
  };
  return { ...base, title, accentPalette: [...base.accentPalette], ascension };
}

export function generateTowerLevel(floor: number, levelInFloor: number): LevelConfig {
  assertPositiveInteger(floor, 'floor');
  assertPositiveInteger(levelInFloor, 'level in floor');
  if (levelInFloor > LEVELS_PER_FLOOR) throw new RangeError('Floors contain 100 levels');
  const globalLevel = (floor - 1) * LEVELS_PER_FLOOR + levelInFloor;
  assertPositiveInteger(globalLevel, 'global level');

  const seed = hashSeed(`tower:${globalLevel}`);
  const rng = new Mulberry32(seed);
  const isFinale = levelInFloor === LEVELS_PER_FLOOR;
  const isMilestone = !isFinale && levelInFloor % 10 === 0;
  const scale = 1 - 1 / (1 + Math.log2(floor) * 0.45);
  const gemColor = rng.nextInt(4);
  const otherGemColor = (gemColor + 1 + rng.nextInt(3)) % 4;
  const stoneCorners = floor >= 3 && (isFinale || levelInFloor % 30 === 0);
  const pattern = stoneCorners ? 'octagonArena'
    : isFinale ? (floor === 1 ? 'bossFortress' : 'spirePeak')
      : (levelInFloor + floor) % 18;
  const blaster = (floor >= 2 && isFinale) || (floor === 2 && levelInFloor % 20 === 0);
  let fill: number;
  let hardWeight: number;
  let mediumWeight: number;
  let moveLimit: number | undefined;
  let bombTimer: number | undefined;
  let objectives: LevelObjective[];

  if (floor === 1 && levelInFloor <= 15) {
    fill = levelInFloor === 1 ? 0 : 2 * Math.ceil(levelInFloor * 7 / 15);
    hardWeight = 0;
    mediumWeight = 12 + levelInFloor;
    objectives = levelInFloor % 3 === 0
      ? [{ type: 'gems', gemColor, target: 4 + Math.floor((levelInFloor - 3) / 4) }]
      : [{ type: 'score', target: 250 + 20 * (levelInFloor - 1) }];
  } else if (floor === 1 && levelInFloor <= 50) {
    fill = 12 + 2 * Math.floor((levelInFloor - 16) / 9);
    hardWeight = Math.floor((levelInFloor - 16) / 6);
    mediumWeight = 27 + Math.floor((levelInFloor - 16) / 5);
    const variants: LevelObjective[][] = [
      [{ type: 'score', target: 550 + levelInFloor * 5 }],
      [{ type: 'gems', gemColor, target: 6 }],
      [{ type: 'lines', target: 3 + Number(levelInFloor >= 34) }],
      [{ type: 'gems', gemColor, target: 4 }, { type: 'gems', gemColor: otherGemColor, target: 3 }],
    ];
    objectives = variants[levelInFloor % variants.length];
  } else if (floor === 1) {
    fill = isFinale ? 22 : 18 + 2 * Math.floor((levelInFloor - 51) / 25);
    hardWeight = 6 + Math.floor((levelInFloor - 51) / 10);
    mediumWeight = 34;
    const variants: LevelObjective[][] = [
      [{ type: 'ice', target: 2 }],
      [{ type: 'combo', target: 2 + Number(levelInFloor >= 81) }],
      [{ type: 'gems', gemColor, target: 7 }, { type: 'ice', target: 2 }],
      [{ type: 'lines', target: 5 }],
      [{ type: 'score', target: 950 }, { type: 'combo', target: 2 }],
    ];
    objectives = isFinale
      ? [{ type: 'ice', target: 4 }, { type: 'lines', target: 5 }, { type: 'combo', target: 3 }]
      : variants[levelInFloor % variants.length];
  } else {
    // Advanced finales leave a little more open space for the heavier tray mix.
    fill = isFinale
      ? (stoneCorners ? 20 : 24)
      : 18 + 2 * Math.floor(scale * 3 + (levelInFloor - 1) / 100);
    hardWeight = isFinale ? 8 + Math.round(scale * 14)
      : 12 + Math.round(scale * 20 + (levelInFloor - 1) / 25);
    mediumWeight = (isFinale ? 31 : 35) + Math.round(scale * 5);
    if (levelInFloor % 10 === 5 || isFinale) {
      moveLimit = Math.round(isFinale ? 62 - scale * 6 : 38 - scale * 9);
    }
    if (floor >= 3 && (levelInFloor % 14 === 1 || isFinale)) {
      bombTimer = Math.round((isFinale ? 35 : 22) - scale * 4);
    }

    const variants: LevelObjective[][] = [
      [{ type: 'crates', target: 4 }, { type: 'lines', target: 4 + Math.round(scale * 2) }],
      [{ type: 'lines', target: 4 + Math.round(scale * 2) }, { type: 'score', target: 1000 + Math.round(scale * 50) * 10 }],
      [{ type: 'ice', target: 2 }, { type: 'gems', gemColor, target: 6 + Math.round(scale * 2) }],
      [{ type: 'combo', target: 3 }, { type: 'crates', target: 2 }],
      [{ type: 'gems', gemColor, target: 4 }, { type: 'gems', gemColor: otherGemColor, target: 4 }],
    ];
    objectives = isFinale ? [
      { type: 'crates', target: 4 },
      { type: 'ice', target: 2 },
      { type: 'gems', gemColor, target: 6 + Math.round(scale * 2) },
    ] : variants[levelInFloor % variants.length];
    if (floor >= 4 && (isFinale || isMilestone || levelInFloor % 5 === 1)) {
      objectives.push({ type: 'locked', target: (isFinale ? 3 : 2) + Math.round(scale * 2) });
    }
  }

  const initialGems: number[] = [];
  let ice = 0;
  let crates = 0;
  let locked = 0;
  for (const objective of objectives) {
    if (objective.type === 'gems') initialGems.push(objective.gemColor, objective.gemColor);
    if (objective.type === 'ice') ice = objective.target;
    if (objective.type === 'crates') crates = objective.target;
    if (objective.type === 'locked') locked = objective.target;
  }

  return {
    seed,
    initialBoard: createStarterBoard(rng, { fill, pattern, initialGems, ice, crates, bombTimer, locked, blaster, stoneCorners, floor }),
    objectives,
    difficulty: { tierWeights: [100 - mediumWeight - hardWeight, mediumWeight, hardWeight] },
    ...(moveLimit === undefined ? {} : { moveLimit }),
    tower: { floor, levelInFloor, globalLevel, biome: getFloorBiome(floor), isMilestone, isFinale },
  };
}
