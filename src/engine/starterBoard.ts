import { createEmptyBoard } from './board';
import { Mulberry32 } from './prng';
import { BOARD_SIZE } from './types';
import type { Board, BoardCell, Position } from './types';

// The four authored rows reflect through the center to form the full board.
export const STARTER_PATTERNS = {
  twinBridges: ['#......#', '.##..##.', '..####..', '...##...'],
  archway: ['.######.', '.#....#.', '..#..#..', '...##...'],
  corridorMaze: ['##....##', '.##..##.', '..####..', '.#....#.'],
  spirePeak: ['..####..', '.######.', '.#....#.', '...##...'],
  heart: ['.##..##.', '###..###', '..####..', '...##...'],
  crown: ['#..##..#', '##....##', '.#.#..#.', '.##.....'],
  diamond: ['...##...', '..#..#..', '.#....#.', '##....##'],
  checkerFrame: ['#.#..#.#', '.#....#.', '#......#', '.##..##.'],
  grandCross: ['...##...', '...##...', '..####..', '##....##'],
  xVault: ['##....##', '.#....#.', '..#..#..', '..#..#..'],
  hourglass: ['.######.', '..#..#..', '...##...', '...##...'],
  twinIslands: ['.##.....', '####....', '.##..##.', '.....##.'],
  rings: ['.##..##.', '#..##..#', '#..##..#', '.#....#.'],
  chevron: ['...##...', '..####..', '.##..##.', '##......'],
  pillars: ['.##..##.', '.#....#.', '..#..#..', '.##..##.'],
  cornerBastion: ['###..###', '#......#', '#......#', '...##...'],
  octagonArena: ['..####..', '.#....#.', '#......#', '#......#'],
  bossFortress: ['##.##.##', '.#....#.', '.##..##.', '........'],
} as const;

type StarterPattern = keyof typeof STARTER_PATTERNS;
const PATTERN_NAMES = Object.keys(STARTER_PATTERNS) as StarterPattern[];
const MAX_STARTER_CELLS = Math.floor(BOARD_SIZE ** 2 * 0.38);

interface StarterBoardOptions {
  fill: number;
  pattern: number | StarterPattern;
  initialGems?: readonly number[];
  ice?: number;
  crates?: number;
  bombTimer?: number;
  locked?: number;
  blaster?: boolean;
  stoneCorners?: boolean;
  floor?: number;
}

export function createStarterBoard(rng: Mulberry32, options: StarterBoardOptions): Board {
  const board = createEmptyBoard();
  const name = typeof options.pattern === 'number' ? PATTERN_NAMES[options.pattern % PATTERN_NAMES.length] : options.pattern;
  const pattern = STARTER_PATTERNS[name];
  const transpose = rng.nextInt(2) === 0;
  const positions: Position[] = [];
  for (let row = 0; row < BOARD_SIZE / 2; row++) {
    for (let col = 0; col < BOARD_SIZE; col++) {
      if (pattern[row][col] === '#') positions.push({ row, col });
    }
  }

  const tiles: BoardCell[] = [];
  if (options.bombTimer !== undefined) {
    for (let count = 0; count < 2; count++) {
      tiles.push({ kind: 'bomb', color: 0, timer: options.bombTimer });
    }
  }
  for (let count = 0; count < (options.ice ?? 0); count++) tiles.push({ kind: 'ice', color: 5, hp: 2 });
  for (let count = 0; count < (options.crates ?? 0); count++) {
    tiles.push({ kind: 'crate', color: 1, hp: count < 2 ? 2 : 1 });
  }
  for (const gemColor of options.initialGems ?? []) {
    tiles.push({ kind: 'gem', color: [0, 1, 2, 4][gemColor], gemColor });
  }
  for (let count = 0; count < (options.locked ?? 0); count++) tiles.push({ kind: 'locked', color: 3 });
  if (options.blaster) tiles.push({ kind: 'blaster', color: 6 });

  const withStones = options.stoneCorners && (options.floor ?? 1) >= 3 && name === 'octagonArena';
  if (withStones) {
    for (const row of [0, BOARD_SIZE - 1]) {
      for (const col of [0, BOARD_SIZE - 1]) board[row][col] = { kind: 'stone' };
    }
  }

  // Each position is paired with its 180° reflection. The patterns leave
  // permanent gaps in every row and column, also when transposed.
  const fill = Math.min(options.fill, MAX_STARTER_CELLS) - (withStones ? 4 : 0);
  const pairCount = Math.min(Math.floor(fill / 2), positions.length);
  for (let index = 0; index < pairCount; index++) {
    const { row, col } = positions[index];
    const r = transpose ? col : row;
    const c = transpose ? row : col;
    const normal: BoardCell = { kind: 'normal', color: rng.nextInt(7) };
    board[r][c] = tiles[index * 2] ?? normal;
    board[BOARD_SIZE - 1 - r][BOARD_SIZE - 1 - c] = tiles[index * 2 + 1] ?? { ...normal };
  }
  return board;
}
