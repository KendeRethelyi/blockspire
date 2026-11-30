import { hashSeed, Mulberry32 } from './prng';
import { createStarterBoard } from './starterBoard';
import type { DailyArchetype, LevelConfig, LevelObjective } from './types';

const ARCHETYPES: readonly DailyArchetype[] = [
  'gem-hunt', 'ice-breaker', 'bomb-squad', 'combo-master', 'score-sprint', 'crate-smash', 'grand-mix',
];

export function generateDailyChallenge(date: string): LevelConfig {
  const day = new Date(`${date}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(day.getTime())
      || day.toISOString().slice(0, 10) !== date) {
    throw new RangeError('Expected a valid local calendar date in YYYY-MM-DD format');
  }

  // UTC weekday arithmetic preserves the caller's calendar date in every time zone.
  const archetype = ARCHETYPES[(day.getUTCDay() + 6) % 7];
  const seed = hashSeed(`daily:${date}`);
  const rng = new Mulberry32(seed);
  const gemColor = rng.nextInt(4);
  const otherGemColor = (gemColor + 1 + rng.nextInt(3)) % 4;
  let pattern = rng.nextInt(5);
  let objectives: LevelObjective[];
  let ice = 0;
  let crates = 0;
  let bombTimer: number | undefined;
  let moveLimit: number | undefined;
  let initialGems: number[] = [];
  let fill = 20;

  switch (archetype) {
    case 'gem-hunt':
      initialGems = [gemColor, gemColor, otherGemColor, otherGemColor];
      objectives = [{ type: 'gems', gemColor, target: 6 }, { type: 'gems', gemColor: otherGemColor, target: 4 }];
      break;
    case 'ice-breaker':
      ice = 4;
      objectives = [{ type: 'ice', target: ice }, { type: 'lines', target: 4 }];
      break;
    case 'bomb-squad':
      bombTimer = 16;
      objectives = [{ type: 'lines', target: 5 }, { type: 'score', target: 1100 }];
      break;
    case 'combo-master':
      objectives = [{ type: 'combo', target: 3 }, { type: 'lines', target: 4 }];
      break;
    case 'score-sprint':
      fill = 16;
      moveLimit = 24;
      objectives = [{ type: 'score', target: 1550 }];
      break;
    case 'crate-smash':
      crates = 4;
      objectives = [{ type: 'crates', target: crates }, { type: 'lines', target: 4 }];
      break;
    case 'grand-mix':
      fill = 24;
      pattern = 1;
      moveLimit = 36;
      ice = 2;
      crates = 2;
      bombTimer = 22;
      initialGems = [gemColor, gemColor];
      objectives = [{ type: 'ice', target: ice }, { type: 'crates', target: crates }, { type: 'gems', gemColor, target: 6 }];
      break;
  }

  return {
    seed,
    initialBoard: createStarterBoard(rng, { fill, pattern, initialGems, ice, crates, bombTimer }),
    objectives,
    difficulty: { tierWeights: archetype === 'grand-mix' ? [46, 36, 18] : [58, 32, 10] },
    ...(moveLimit === undefined ? {} : { moveLimit }),
    daily: { date, archetype },
  };
}
