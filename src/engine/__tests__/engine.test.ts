import { describe, expect, it } from 'vitest';
import {
  applyPlacement, canPlacePiece, cloneBoard, countFilledCells, createEmptyBoard,
  findAllValidPlacements, hasAnyValidPlacement, lineClearScore, previewPlacement,
} from '../board';
import { generateDailyChallenge } from '../daily';
import { GameSession } from '../gameSession';
import { generateTray } from '../generator';
import { getBoundingBox, PIECE_CATALOG, rotatePiece90, SINGLE_CELL } from '../pieces';
import { hashSeed, Mulberry32 } from '../prng';
import { generateTowerLevel, getFloorBiome, getTowerCoordinates } from '../tower';
import type { Board, BoardCell, DifficultyProfile, LevelConfig, TrayPiece } from '../types';

const normal: BoardCell = { kind: 'normal', color: 1 };
const single: TrayPiece = { definition: SINGLE_CELL, color: 3 };
const easy: DifficultyProfile = { tierWeights: [1, 0, 0] };
const mixed: DifficultyProfile = { tierWeights: [60, 30, 10] };

function nearlyFullRow(row: number, gap = 7, board = createEmptyBoard()): Board {
  board[row] = Array.from({ length: 8 }, (_, col) => col === gap ? null : { ...normal });
  return board;
}

function level(overrides: Partial<LevelConfig> = {}): LevelConfig {
  return {
    seed: 4321, initialBoard: createEmptyBoard(), difficulty: easy,
    objectives: [{ type: 'score', target: 100 }], ...overrides,
  };
}

function playSingles(session: GameSession, row: number, col: number) {
  const index = session.state.tray.findIndex(piece => piece !== null);
  expect(session.placePiece(index, row, col).valid).toBe(true);
}

function hasFullPath(board: Board, tray: TrayPiece[]): boolean {
  if (tray.length === 0) return true;
  return tray.some((piece, index) => findAllValidPlacements(board, piece).some(({ row, col }) => {
    const result = applyPlacement(board, piece, row, col);
    return result.explodedBombs.length === 0
      && hasFullPath(result.board, tray.filter((_, otherIndex) => index !== otherIndex));
  }));
}

describe('piece catalog and deterministic randomness', () => {
  it('includes unique normalized shapes in every tier', () => {
    expect(PIECE_CATALOG.length).toBeGreaterThanOrEqual(26);
    expect(new Set(PIECE_CATALOG.map(piece => piece.id)).size).toBe(PIECE_CATALOG.length);
    expect(new Set(PIECE_CATALOG.map(piece => piece.cells.map(String).sort().join(';'))).size)
      .toBe(PIECE_CATALOG.length);
    expect(new Set(PIECE_CATALOG.map(piece => piece.tier))).toEqual(new Set([1, 2, 3]));
    for (const piece of PIECE_CATALOG) {
      expect(Math.min(...piece.cells.map(([row]) => row))).toBe(0);
      expect(Math.min(...piece.cells.map(([, col]) => col))).toBe(0);
      expect(piece.weight).toBeGreaterThan(0);
      expect(new Set(piece.cells.map(String)).size).toBe(piece.cells.length);
      expect(getBoundingBox(piece).width).toBeLessThanOrEqual(5);
      expect(getBoundingBox(piece).height).toBeLessThanOrEqual(5);
    }
  });

  it('rotates clockwise, normalizes offsets, and preserves gem cell identity through four rotations', () => {
    const piece = { ...SINGLE_CELL, cells: [[3, 4], [4, 4], [4, 5]] } as const;
    const rotated = rotatePiece90(piece);
    expect(rotated.cells).toEqual([[0, 1], [0, 0], [1, 0]]);
    const result = applyPlacement(createEmptyBoard(), {
      definition: rotated, color: 2, gemOverlay: { cellIndex: 2, gemColor: 1 },
    }, 0, 0);
    expect(result.board[1][0]).toEqual({ kind: 'gem', color: 2, gemColor: 1 });
    const catalogPiece = PIECE_CATALOG.find(piece => piece.id === 'l5')!;
    let fullTurn = catalogPiece;
    for (let index = 0; index < 4; index++) fullTurn = rotatePiece90(fullTurn);
    expect(fullTurn).toEqual(catalogPiece);
  });

  it('matches a known Mulberry32 stream, restores state, and handles weighted/utility draws', () => {
    const rng = new Mulberry32(1);
    expect(rng.next()).toBe(0.6270739405881613);
    const restored = new Mulberry32(rng.getState());
    expect(rng.next()).toBe(restored.next());
    expect(hashSeed('blockspire')).not.toBe(hashSeed('Blockspire'));
    expect(new Mulberry32('spire').next()).toBe(new Mulberry32(hashSeed('spire')).next());
    expect(rng.nextInt(1)).toBe(0);
    expect(() => rng.nextInt(0)).toThrow(RangeError);
    expect(rng.pickWeighted(['a', 'b'], item => item === 'b' ? 2 : 0)).toBe('b');
    expect(() => rng.pickWeighted(['a', 'b'], () => 0)).toThrow(RangeError);
    const values = [1, 2, 3, 4];
    expect(rng.shuffle(values).sort()).toEqual(values);
    expect(values).toEqual([1, 2, 3, 4]);
  });
});

describe('pure board operations and scoring', () => {
  it('creates independent rows, clones cells, and checks valid anchors and invalid boundaries', () => {
    const board = createEmptyBoard();
    expect(board).toHaveLength(8);
    expect(findAllValidPlacements(board, SINGLE_CELL)).toHaveLength(64);
    board[0][0] = { ...normal };
    const copy = cloneBoard(board);
    expect(copy[0][0]).not.toBe(board[0][0]);
    copy[0][0] = { ...normal, color: 6 };
    expect(board[0][0]).toEqual(normal);
    expect(countFilledCells(board)).toBe(1);
    expect(board[1][0]).toBeNull();
    expect(canPlacePiece(board, SINGLE_CELL, 0, 0)).toBe(false);
    expect(canPlacePiece(board, single, -1, 0)).toBe(false);
    expect(canPlacePiece(board, single, 8, 0)).toBe(false);
    expect(canPlacePiece(board, single, 1.5, 1)).toBe(false);
    expect(hasAnyValidPlacement(board, single)).toBe(true);
    expect(hasAnyValidPlacement(board.map(row => row.map(() => normal)), single)).toBe(false);
    expect(applyPlacement(board, single, 0, 0, 2, 1)).toMatchObject({
      valid: false, scoreDelta: 0, combo: 2, turnsSinceClear: 1, clearedCells: [],
    });
  });

  it('previews intersecting rows and columns together and clears the shared cell once', () => {
    const board = nearlyFullRow(3, 4);
    for (let row = 0; row < 8; row++) {
      if (row !== 3) board[row][4] = normal;
    }
    board[0][0] = normal;
    const preview = previewPlacement(board, single, 3, 4);
    expect(preview).toMatchObject({ valid: true, clearedRows: [3], clearedCols: [4] });
    expect(preview.affectedCells).toHaveLength(15);
    const result = applyPlacement(board, single, 3, 4, 1);
    expect(result).toMatchObject(preview);
    expect(result.clearedCells).toHaveLength(15);
    expect(result.scoreDelta).toBe(460);
    expect(result.combo).toBe(2);
    expect(result.allClear).toBe(false);
    expect(countFilledCells(board)).toBe(15);
    expect(countFilledCells(result.board)).toBe(1);
  });

  it.each([[0, 0], [1, 100], [2, 300], [3, 600], [4, 1000], [5, 1500], [6, 2000]])(
    'scores %i lines at %i points before the combo multiplier',
    (lines, points) => expect(lineClearScore(lines, 1)).toBe(points),
  );

  it('awards placement and all-clear points, and resets combo on the third dry turn', () => {
    const result = applyPlacement(nearlyFullRow(0), single, 0, 7);
    expect(result).toMatchObject({ allClear: true, scoreDelta: 610, combo: 1, turnsSinceClear: 0 });
    let move = result;
    for (let col = 0; col < 3; col++) {
      move = applyPlacement(move.board, single, 1, col, move.combo, move.turnsSinceClear);
      expect(move.combo).toBe(col < 2 ? 1 : 0);
      expect(move.turnsSinceClear).toBe(col + 1);
      expect(move.scoreDelta).toBe(10);
    }
    const preserved = applyPlacement(nearlyFullRow(0), single, 0, 7, 1, 2);
    expect(preserved).toMatchObject({ combo: 2, turnsSinceClear: 0, scoreDelta: 660 });
  });

  it('collects both prefilled and overlaid gems, including different colors', () => {
    const board = nearlyFullRow(0);
    board[0][2] = { kind: 'gem', color: 6, gemColor: 0 };
    const result = applyPlacement(board, { ...single, gemOverlay: { cellIndex: 0, gemColor: 3 } }, 0, 7);
    expect(result.collectedGems).toEqual({ 0: 1, 3: 1 });
  });

  it('cracks ice once at a row/column intersection, then breaks it on the next clear', () => {
    const board = nearlyFullRow(0);
    board[0][0] = { kind: 'ice', hp: 2, color: 5 };
    for (let row = 1; row < 7; row++) board[row][0] = normal;
    const cross = { ...single, definition: { ...SINGLE_CELL, cells: [[0, 7], [7, 0]] } as const };
    const first = applyPlacement(board, cross, 0, 0);
    expect(first).toMatchObject({ shatteredIce: 0, clearedRows: [0], clearedCols: [0] });
    expect(first.board[0][0]).toMatchObject({ kind: 'ice', hp: 1 });
    expect(first.clearedCells).not.toContainEqual({ row: 0, col: 0 });
    expect(board[0][0]).toMatchObject({ hp: 2 });
    const followUp = cloneBoard(first.board);
    for (let col = 1; col < 7; col++) followUp[0][col] = normal;
    const second = applyPlacement(followUp, single, 0, 7);
    expect(second).toMatchObject({ shatteredIce: 1, allClear: true });
  });

  it('hits direct and adjacent crates once per move, and avoids damage through surviving ice', () => {
    const board = nearlyFullRow(3);
    board[3][2] = { kind: 'crate', color: 1, hp: 2 };
    board[3][5] = { kind: 'ice', color: 5, hp: 2 };
    board[2][4] = { kind: 'crate', color: 1, hp: 2 };
    board[2][5] = { kind: 'crate', color: 1, hp: 1 };
    board[4][0] = { kind: 'crate', color: 1, hp: 1 };
    board[5][0] = { kind: 'crate', color: 1, hp: 1 };
    const result = applyPlacement(board, single, 3, 7);
    expect(result.brokenCrates).toBe(1);
    expect(result.board[3][2]).toMatchObject({ hp: 1 });
    expect(result.board[2][4]).toMatchObject({ hp: 1 });
    expect(result.board[2][5]).toMatchObject({ hp: 1 });
    expect(result.board[4][0]).toBeNull();
    expect(result.board[5][0]).toMatchObject({ hp: 1 });
  });

  it('caps crate damage across multiple direct and adjacent hits, with no chain outside the lines', () => {
    const board = nearlyFullRow(3, 4);
    for (let row = 0; row < 8; row++) if (row !== 3) board[row][4] = normal;
    board[3][5] = { kind: 'crate', color: 1, hp: 2 };
    board[2][5] = { kind: 'crate', color: 1, hp: 2 };
    board[4][5] = { kind: 'crate', color: 1, hp: 2 };
    const result = applyPlacement(board, single, 3, 4);
    expect(result.brokenCrates).toBe(0);
    for (const row of [2, 3, 4]) expect(result.board[row][5]).toMatchObject({ kind: 'crate', hp: 1 });
  });

  it('defuses an expiring bomb before ticking all survivors, and reports every explosion', () => {
    const board = nearlyFullRow(0);
    board[0][0] = { kind: 'bomb', color: 0, timer: 1 };
    board[2][2] = { kind: 'bomb', color: 0, timer: 2 };
    board[3][3] = { kind: 'bomb', color: 0, timer: 1 };
    board[4][4] = { kind: 'bomb', color: 0, timer: 1 };
    const result = applyPlacement(board, single, 0, 7);
    expect(result.defusedBombs).toEqual([{ row: 0, col: 0 }]);
    expect(result.explodedBombs).toEqual([{ row: 3, col: 3 }, { row: 4, col: 4 }]);
    expect(result.board[2][2]).toMatchObject({ timer: 1 });
    expect(result.scoreDelta).toBe(260);
    expect(board[2][2]).toMatchObject({ timer: 2 });
  });
});

describe('solvability-aware dealing', () => {
  it('uses seeded weights and always emits a complete, legal path on open boards', () => {
    const board = createEmptyBoard();
    for (let seed = 0; seed < 12; seed++) {
      const tray = generateTray(board, new Mulberry32(seed), easy);
      expect(tray).toEqual(generateTray(board, new Mulberry32(seed), easy));
      expect(tray.map(piece => piece.definition.tier)).toEqual([1, 1, 1]);
      expect(hasFullPath(board, tray)).toBe(true);
    }
  });

  it('deals a full path when a first line clear is required to make room', () => {
    const board: Board = Array.from({ length: 8 }, () => Array<BoardCell | null>(8).fill(normal));
    for (let index = 0; index < 8; index++) board[index][index] = null;
    const tray = generateTray(board, new Mulberry32('crowded'), { tierWeights: [0, 0, 1] });
    expect(hasFullPath(board, tray)).toBe(true);
    expect(countFilledCells(board)).toBe(56);
  });

  it.each([[2, 1], [3, 2]])('with bomb timers of %i, maximizes the tray at %i safe moves',
    (timer, safeMoves) => {
      const board = createEmptyBoard();
      board[1][1] = { kind: 'bomb', color: 6, timer };
      board[6][6] = { kind: 'bomb', color: 6, timer };
      const tray = generateTray(board, new Mulberry32(1), easy);
      // Two lines through the bombs need at least 15 distinct cells. Even
      // spending the entire tray and both original cells cannot reach that.
      expect(tray.reduce((total, piece) => total + piece.definition.cells.length, 2)).toBeLessThan(15);
      expect(tray.some((_, index) => {
        const rotated = [...tray.slice(index), ...tray.slice(0, index)];
        return hasFullPath(board, rotated.slice(0, safeMoves));
      })).toBe(true);
    },
  );

  it('supplies missing colors and respects the total gems still needed', () => {
    const board = createEmptyBoard();
    board[0][0] = { kind: 'gem', color: 1, gemColor: 0 };
    board[1][1] = { kind: 'gem', color: 1, gemColor: 0 };
    const tray = generateTray(board, new Mulberry32(14), mixed, { 0: 2, 1: 1, 2: 3 });
    const overlays = tray.flatMap(piece => {
      if (!piece.gemOverlay) return [];
      expect(piece.gemOverlay.cellIndex).toBeLessThan(piece.definition.cells.length);
      return [piece.gemOverlay.gemColor];
    });
    expect(overlays.sort()).toEqual([1, 2]);
    const oneMissing = generateTray(board, new Mulberry32(10), mixed, { 0: 3 });
    expect(oneMissing.filter(piece => piece.gemOverlay?.gemColor === 0)).toHaveLength(1);
    expect(generateTray(board, new Mulberry32(10), mixed, { 0: 2 }).every(piece => !piece.gemOverlay)).toBe(true);
  });
});

describe('Tower and Daily configurations', () => {
  it('cycles seven bilingual biomes and restarts each ascended cycle at the matching palette', () => {
    const base = Array.from({ length: 7 }, (_, index) => getFloorBiome(index + 1));
    expect(new Set(base.map(biome => biome.id)).size).toBe(7);
    expect(new Set(base.map(biome => biome.accentPalette.join())).size).toBe(7);
    expect(getFloorBiome(7).title.de).toBe('Äthergipfel');
    expect(getFloorBiome(8)).toMatchObject({
      id: base[0].id, accentPalette: base[0].accentPalette, ascension: 1,
      title: { en: 'Sunlit Meadow · Ascended I', de: 'Sonnenhof · Aufgestiegen I' },
    });
    expect(getFloorBiome(15).title.en).toContain('Ascended II');
    expect(getTowerCoordinates(100)).toEqual({ floor: 1, levelInFloor: 100 });
    expect(getTowerCoordinates(101)).toEqual({ floor: 2, levelInFloor: 1 });
    expect(() => generateTowerLevel(0, 1)).toThrow(RangeError);
    expect(() => generateTowerLevel(1, 101)).toThrow(RangeError);
  });

  it('maintains progression, symmetric open boards and attainable special tile counts across floors', () => {
    for (const floor of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 50, 100_000]) {
      for (let local = 1; local <= 100; local++) {
        const config = generateTowerLevel(floor, local);
        const { initialBoard: board, objectives } = config;
        const cells = board.flat();
        expect(config.tower).toMatchObject({
          floor, levelInFloor: local, globalLevel: (floor - 1) * 100 + local,
          isMilestone: local < 100 && local % 10 === 0, isFinale: local === 100,
        });
        expect(countFilledCells(board)).toBeLessThanOrEqual(24);
        expect(board.every(row => row.includes(null))).toBe(true);
        expect(board[0].every((_, col) => board.some(row => row[col] === null))).toBe(true);
        expect(cells.map(Boolean)).toEqual(cells.slice().reverse().map(Boolean));
        expect(cells.filter(cell => cell?.kind === 'ice')).toHaveLength(
          objectives.find(objective => objective.type === 'ice')?.target ?? 0,
        );
        expect(cells.filter(cell => cell?.kind === 'crate')).toHaveLength(
          objectives.find(objective => objective.type === 'crates')?.target ?? 0,
        );
        if (floor < 3) expect(cells.some(cell => cell?.kind === 'bomb')).toBe(false);
        if (floor === 1) expect(config.moveLimit).toBeUndefined();
        if (floor === 1 && local <= 15) {
          expect(config.difficulty.tierWeights[2]).toBe(0);
          expect(countFilledCells(board)).toBeLessThanOrEqual(14);
          const [objective] = objectives;
          expect(objective.target).toBeGreaterThanOrEqual(objective.type === 'score' ? 250 : 4);
          expect(objective.target).toBeLessThanOrEqual(objective.type === 'score' ? 550 : 7);
        }
        const lockedGoal = objectives.find(objective => objective.type === 'locked');
        expect(cells.filter(cell => cell?.kind === 'locked')).toHaveLength(lockedGoal?.target ?? 0);
        if (local === 100) expect(objectives).toHaveLength(floor < 4 ? 3 : 4);
      }
    }
    expect(generateTowerLevel(2, 5).moveLimit).toBeGreaterThan(20);
    expect(generateTowerLevel(3, 1).initialBoard.flat().some(cell => cell?.kind === 'bomb')).toBe(true);
    expect(generateTowerLevel(10, 100)).toEqual(generateTowerLevel(10, 100));
  });

  it('rotates all seven weekday archetypes, is deterministic, and rejects invalid dates', () => {
    const configs = Array.from({ length: 7 }, (_, index) => generateDailyChallenge(`2026-11-${23 + index}`));
    expect(configs.map(config => config.daily?.archetype)).toEqual([
      'gem-hunt', 'ice-breaker', 'bomb-squad', 'combo-master', 'score-sprint', 'crate-smash', 'grand-mix',
    ]);
    expect(configs[0]).toEqual(generateDailyChallenge('2026-11-23'));
    expect(configs[0].seed).not.toBe(generateDailyChallenge('2026-11-30').seed);
    expect(new GameSession({ mode: 'daily', date: '2026-11-23' }).serialize())
      .toEqual(new GameSession({ mode: 'daily', date: '2026-11-23' }).serialize());
    expect(() => generateDailyChallenge('2026-02-29')).toThrow(RangeError);
    expect(() => generateDailyChallenge('2026-13-02')).toThrow(RangeError);
    expect(() => generateDailyChallenge('2026-2-1')).toThrow(RangeError);
  });
});

describe('session progression and recovery', () => {
  it('keeps tray slots stable, redeals after the third piece, and skips invalid moves', () => {
    const save = new GameSession({ mode: 'classic', seed: 1 }).serialize();
    save.state.tray = [single, single, single];
    const game = GameSession.deserialize(save);
    expect(game.previewMove(3, 0, 0).valid).toBe(false);
    expect(game.placePiece(0, -1, 0).valid).toBe(false);
    expect(game.serialize()).toEqual(save);
    expect(game.previewMove(2, 1, 2).valid).toBe(true);
    expect(game.placePiece(2, 1, 2).valid).toBe(true);
    expect(game.state.tray).toEqual([single, single, null]);
    playSingles(game, 0, 0);
    playSingles(game, 0, 1);
    expect(game.state.tray.every(piece => piece !== null)).toBe(true);
    expect(game.state.moves).toBe(3);
  });

  it('wins only after all objectives and counts a win on the last allowed move', () => {
    const save = new GameSession({ mode: 'tower', level: level({
      initialBoard: nearlyFullRow(0), moveLimit: 2,
      objectives: [{ type: 'score', target: 10 }, { type: 'gems', gemColor: 2, target: 1 }],
    }) }).serialize();
    save.state.tray = [single, { ...single, gemOverlay: { cellIndex: 0, gemColor: 2 } }, single];
    const game = GameSession.deserialize(save);
    playSingles(game, 1, 1);
    expect(game.state.status).toBe('playing');
    playSingles(game, 0, 7);
    expect(game.state).toMatchObject({ status: 'won', moves: 2, stars: 1, lossReason: null });
    expect(game.placePiece(2, 1, 0).valid).toBe(false);
  });

  it.each([[1, 1], [2, 2], [4, 3]])('awards %i-move-budget completions their %i-star efficiency rating',
    (moveLimit, stars) => {
      const game = new GameSession({ mode: 'tower', level: level({ moveLimit, objectives: [{ type: 'score', target: 10 }] }) });
      const { row, col } = findAllValidPlacements(game.state.board, game.state.tray[0]!)[0];
      game.placePiece(0, row, col);
      expect(game.state).toMatchObject({ status: 'won', stars });
    },
  );

  it('distinguishes move-limit, jammed tray, and bomb losses, with bombs taking precedence', () => {
    const limit = new GameSession({ mode: 'daily', level: level({ moveLimit: 1 }) });
    const initial = findAllValidPlacements(limit.state.board, limit.state.tray[0]!)[0];
    limit.placePiece(0, initial.row, initial.col);
    expect(limit.state).toMatchObject({ status: 'lost', lossReason: 'move-limit' });

    const base = new GameSession({ mode: 'classic', seed: 2 }).serialize();
    const square = { definition: PIECE_CATALOG.find(piece => piece.id === '3x3')!, color: 0 };
    base.state.board = base.state.board.map((row, r) => row.map((_, c) => r % 2 === 0 && c % 2 === 0 ? normal : null));
    base.state.tray = [single, square, square];
    const jam = GameSession.deserialize(base);
    playSingles(jam, 0, 1);
    expect(jam.state).toMatchObject({ status: 'lost', lossReason: 'no-placement' });

    const bomb = new GameSession({ mode: 'tower', level: level({ objectives: [{ type: 'score', target: 10 }] }) }).serialize();
    bomb.state.board[4][4] = { kind: 'bomb', color: 0, timer: 1 };
    bomb.state.tray = [single, single, single];
    const explosion = GameSession.deserialize(bomb);
    playSingles(explosion, 0, 1);
    expect(explosion.state).toMatchObject({ status: 'lost', lossReason: 'bomb', stars: 0 });
  });

  it('refreshes scarce gem overlays on successive trays while subtracting collected and placed gems', () => {
    const game = new GameSession({ mode: 'tower', level: level({
      objectives: [{ type: 'gems', gemColor: 1, target: 10 }],
    }) });
    for (let turn = 0; turn < 3; turn++) {
      const piece = game.state.tray[turn]!;
      const placement = findAllValidPlacements(game.state.board, piece)[0];
      expect(game.placePiece(turn, placement.row, placement.col).valid).toBe(true);
    }
    expect(game.state.tray.filter(piece => piece?.gemOverlay?.gemColor === 1)).toHaveLength(2);
  });

  it.each([[0, 10], [2000, 9], [6000, 8], [15000, 7]])(
    'spawns a bomb at score %i with its full initial timer of %i',
    (score, timer) => {
      const save = new GameSession({ mode: 'rush', seed: 7 }).serialize();
      save.state.moves = 3;
      save.state.score = score;
      save.state.tray = [single, single, single];
      const game = GameSession.deserialize(save);
      const result = game.placePiece(0, 0, 0);
      expect(result.spawnedBomb).toEqual({ row: 0, col: 0 });
      expect(result.board[0][0]).toMatchObject({ kind: 'bomb', timer });
      expect(game.placePiece(1, 0, 1).board[0][0]).toMatchObject({ kind: 'bomb', timer: timer - 1 });
    },
  );

  it('skips Rush spawns when all placed cells cleared and charges Fever from defuses', () => {
    const save = new GameSession({ mode: 'rush', seed: 7 }).serialize();
    save.state.moves = 3;
    save.state.board = nearlyFullRow(0);
    save.state.board[0][0] = { kind: 'bomb', color: 0, timer: 1 };
    save.state.tray = [single, single, single];
    save.state.feverCharge = 2;
    const game = GameSession.deserialize(save);
    expect(game.placePiece(0, 0, 7)).toMatchObject({ spawnedBomb: null, feverBonus: 0, scoreDelta: 760 });
    expect(game.state.feverCharge).toBe(3);
    const charged = game.serialize();
    charged.state.board = nearlyFullRow(1);
    const next = GameSession.deserialize(charged);
    expect(next.placePiece(1, 1, 7)).toMatchObject({ feverBonus: 80, scoreDelta: 740 });
    expect(next.state.feverCharge).toBe(0);
  });

  it('restores the tray, rotation, and next random draw on Zen undo, including after autosave', () => {
    const game = new GameSession({ mode: 'zen', seed: 'undo' });
    expect(game.rotateTrayPiece(0)).toBe(true);
    expect(game.rotateTrayPiece(1)).toBe(false);
    for (let turn = 0; turn < 2; turn++) {
      const piece = game.state.tray[turn]!;
      const { row, col } = findAllValidPlacements(game.state.board, piece)[0];
      game.placePiece(turn, row, col);
    }
    const before = game.serialize();
    const { row, col } = findAllValidPlacements(game.state.board, game.state.tray[2]!)[0];
    expect(game.placePiece(2, row, col).valid).toBe(true);
    expect(game.state.rotatedThisTray).toBe(false);
    const after = game.serialize();
    const restored = GameSession.deserialize(JSON.parse(JSON.stringify(after)));
    expect(restored.serialize()).toStrictEqual(after);
    expect(restored.undo()).toBe(true);
    expect(restored.serialize()).toStrictEqual(before);
    expect(restored.placePiece(2, row, col).valid).toBe(true);
    expect(restored.serialize()).toStrictEqual(after);
  });

  it('lets Zen refresh recover a stuck hand while keeping consumed slots and the tray rotation allowance', () => {
    const save = new GameSession({ mode: 'zen', seed: 'refresh' }).serialize();
    const square = { definition: PIECE_CATALOG.find(piece => piece.id === '3x3')!, color: 0 };
    save.state.board = save.state.board.map((row, r) => row.map((_, c) => r % 2 === 0 && c % 2 === 0 ? normal : null));
    save.state.tray = [single, square, square];
    const game = GameSession.deserialize(save);
    expect(game.rotateTrayPiece(1)).toBe(true);
    expect(game.placePiece(0, 0, 1).valid).toBe(true);
    expect(game.state.status).toBe('lost');
    expect(game.refreshTray()).toBe(true);
    expect(game.state).toMatchObject({ status: 'playing', moves: 1, rotatedThisTray: true });
    expect(game.state.tray[0]).toBeNull();
    expect(game.rotateTrayPiece(1)).toBe(false);
  });

  it('caps Zen history at ten placements and keeps saves detached from live play', () => {
    let game = new GameSession({ mode: 'zen', seed: 'history' });
    for (let move = 0; move < 11; move++) {
      const save = game.serialize();
      save.state.tray = [single, single, single];
      game = GameSession.deserialize(save);
      playSingles(game, Math.floor(move / 8), move % 8);
    }
    const detached = game.serialize();
    detached.state.board[0][0] = normal;
    expect(game.state.board[0][0]).toBeNull();
    expect(detached.history).toHaveLength(10);
    for (let move = 0; move < 10; move++) expect(game.undo()).toBe(true);
    expect(game.undo()).toBe(false);
    expect(game.state.moves).toBe(1);
    const classic = new GameSession({ mode: 'classic', seed: 1 });
    expect(classic.undo()).toBe(false);
    expect(classic.refreshTray()).toBe(false);
    expect(classic.rotateTrayPiece(0)).toBe(false);
  });
});
