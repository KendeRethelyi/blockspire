import { describe, expect, it } from 'vitest';
import { applyPlacement, countFilledCells, createEmptyBoard, previewPlacement } from '../board';
import { BLITZ_MAX_MS, BLITZ_START_MS, GameSession } from '../gameSession';
import { PIECE_CATALOG, SINGLE_CELL } from '../pieces';
import { Mulberry32 } from '../prng';
import { createStarterBoard, STARTER_PATTERNS } from '../starterBoard';
import { generateTowerLevel } from '../tower';
import type { Board, BoardCell, EndlessMode, TrayPiece } from '../types';

const normal: BoardCell = { kind: 'normal', color: 1 };
const locked: BoardCell = { kind: 'locked', color: 3 };
const stone: BoardCell = { kind: 'stone' };
const blaster: BoardCell = { kind: 'blaster', color: 6 };
const single: TrayPiece = { definition: SINGLE_CELL, color: 2 };

function fillRow(board: Board, row: number): void {
  board[row].fill(normal, 0, 7);
}

describe('special cells', () => {
  it('unlocks direct and adjacent locks once and clears the surviving normal blocks on a later line', () => {
    const board = createEmptyBoard();
    fillRow(board, 2);
    board[2][3] = locked;
    board[1][4] = locked;
    board[0][4] = locked;
    const first = applyPlacement(board, single, 2, 7);
    expect(first.unlockedCells).toEqual([{ row: 2, col: 3 }, { row: 1, col: 4 }]);
    expect(first.board[2][3]).toEqual({ kind: 'normal', color: 3 });
    expect(first.board[1][4]).toEqual({ kind: 'normal', color: 3 });
    expect(first.board[0][4]).toEqual(locked);
    expect(first.clearedCells).toHaveLength(7);
    expect(board[2][3]).toEqual(locked);

    const later = first.board;
    for (const col of [0, 1, 2, 4, 5, 6]) later[2][col] = normal;
    const second = applyPlacement(later, single, 2, 7);
    expect(second.unlockedCells).toEqual([]);
    expect(second.board[2][3]).toBeNull();
  });

  it('counts lock objectives and lets locks take only one hit at an intersection', () => {
    const board = createEmptyBoard();
    fillRow(board, 2);
    for (let row = 0; row < 8; row++) if (row !== 2) board[row][7] = normal;
    board[2][6] = locked;
    board[1][7] = locked;
    const snapshot = new GameSession({ mode: 'tower', level: {
      seed: 6, initialBoard: board, difficulty: { tierWeights: [1, 0, 0] },
      objectives: [{ type: 'locked', target: 2 }],
    } }).serialize();
    snapshot.state.tray = [single, single, single];
    const game = GameSession.deserialize(snapshot);
    const move = game.placePiece(0, 2, 7);
    expect(move.clearedRows).toEqual([2]);
    expect(move.clearedCols).toEqual([7]);
    expect(move.unlockedCells).toHaveLength(2);
    expect(game.state).toMatchObject({ status: 'won', unlockedCount: 2 });
  });

  it('chains crosses through other blasters and resolves every affected special once', () => {
    const board = createEmptyBoard();
    fillRow(board, 0);
    board[0][3] = blaster;
    board[4][3] = blaster;
    board[4][0] = { kind: 'gem', color: 2, gemColor: 1 };
    board[4][1] = { kind: 'bomb', color: 0, timer: 1 };
    board[4][2] = locked;
    board[4][4] = { kind: 'crate', color: 1, hp: 2 };
    board[4][5] = stone;
    board[4][6] = { kind: 'crate', color: 1, hp: 1 };
    board[6][3] = { kind: 'ice', color: 5, hp: 2 };
    board[7][3] = { kind: 'ice', color: 5, hp: 1 };
    board[5][0] = locked;

    const nonClear = applyPlacement(board, single, 7, 7);
    expect(nonClear.triggeredBlasters).toEqual([]);
    expect(nonClear.board[0][3]).toEqual(blaster);
    const result = applyPlacement(board, single, 0, 7);
    expect(result).toMatchObject(previewPlacement(board, single, 0, 7));
    expect(result).toMatchObject({
      clearedRows: [0], clearedCols: [], scoreDelta: 660, collectedGems: { 1: 1 }, brokenCrates: 1,
      shatteredIce: 1, defusedBombs: [{ row: 4, col: 1 }], explodedBombs: [],
      triggeredBlasters: [{ row: 0, col: 3 }, { row: 4, col: 3 }],
      unlockedCells: [{ row: 4, col: 2 }, { row: 5, col: 0 }],
    });
    expect(result.board[4][4]).toMatchObject({ kind: 'crate', hp: 1 });
    expect(result.board[6][3]).toMatchObject({ kind: 'ice', hp: 1 });
    expect(result.board[4][5]).toEqual(stone);
    expect(result.board[4][6]).toBeNull();
    expect(result.board[7][3]).toBeNull();
    expect(result.board[4][3]).toBeNull();
    expect(new Set(result.clearedCells.map(({ row, col }) => `${row},${col}`)).size).toBe(result.clearedCells.length);
  });

  it('counts stone toward a completed line and keeps an all-clear after only stones remain', () => {
    const board = createEmptyBoard();
    fillRow(board, 2);
    board[2][0] = stone;
    board[7][7] = stone;
    const result = applyPlacement(board, single, 2, 7);
    expect(result).toMatchObject({ clearedRows: [2], allClear: true, scoreDelta: 610 });
    expect(result.clearedCells).toHaveLength(7);
    expect(result.board[2][0]).toEqual(stone);
    expect(result.board[7][7]).toEqual(stone);
    expect(countFilledCells(result.board)).toBe(2);
    expect(applyPlacement(result.board, single, 2, 0).valid).toBe(false);
  });
});

describe('starter patterns and tower mechanics', () => {
  it('makes 18 distinct symmetric boards within the occupancy cap, including both orientations', () => {
    const occupancy = new Set<string>();
    for (let pattern = 0; pattern < Object.keys(STARTER_PATTERNS).length; pattern++) {
      for (const seed of [1, 7]) {
        const board = createStarterBoard(new Mulberry32(seed), { fill: 64, pattern });
        const occupied = board.flat().map(Boolean);
        expect(occupied).toEqual(occupied.slice().reverse());
        expect(countFilledCells(board) / 64).toBeLessThanOrEqual(0.38);
        expect(board.every(row => row.includes(null))).toBe(true);
        expect(board[0].every((_, col) => board.some(row => row[col] === null))).toBe(true);
        if (seed === 1) occupancy.add(occupied.map(Number).join(''));
      }
    }
    expect(Object.keys(STARTER_PATTERNS)).toHaveLength(18);
    expect(occupancy.size).toBe(18);
  });

  it('gates stones, blasters, and locks by their appropriate floors and levels', () => {
    for (const floor of [1, 2, 3, 4, 6, 12, 1_000_000]) {
      for (let level = 1; level <= 100; level++) {
        const board = generateTowerLevel(floor, level).initialBoard;
        const countStones = (cells: Board[number]) => cells.filter(cell => cell?.kind === 'stone').length;
        expect(countStones(board.flat())).toBe(floor >= 3 && (level === 100 || level % 30 === 0) ? 4 : 0);
        for (let index = 0; index < 8; index++) {
          expect(countStones(board[index])).toBeLessThanOrEqual(2);
          expect(countStones(board.map(row => row[index]))).toBeLessThanOrEqual(2);
        }
        if (floor <= 2) expect(board.flat().some(cell => cell?.kind === 'bomb')).toBe(false);
        if (floor <= 3) expect(board.flat().some(cell => cell?.kind === 'locked')).toBe(false);
      }
    }
    expect(generateTowerLevel(2, 20).initialBoard.flat()).toContainEqual(blaster);
    expect(generateTowerLevel(2, 100).initialBoard.flat()).toContainEqual(blaster);
    expect(generateTowerLevel(4, 100).objectives).toContainEqual({ type: 'locked', target: 4 });
    expect(generateTowerLevel(3, 100).initialBoard[0][7]).toEqual(stone);
    expect(createStarterBoard(new Mulberry32(4), { pattern: 'octagonArena', fill: 24, floor: 2, stoneCorners: true })
      .flat()).not.toContainEqual(stone);
  });
});

function withBoard(mode: EndlessMode, board: Board, piece = single, moves = 0): GameSession {
  const save = new GameSession({ mode, seed: 5 }).serialize();
  save.state.board = board;
  save.state.tray = [piece, single, single];
  save.state.moves = moves;
  return GameSession.deserialize(save);
}

describe('Blitz and skill rewards', () => {
  it('runs a resumable 2-minute timer only during an active Blitz game', () => {
    const game = new GameSession({ mode: 'blitz', seed: 5 });
    expect(game.state.timeLeftMs).toBe(BLITZ_START_MS);
    for (const delta of [0, -1, Infinity, NaN]) expect(game.tick(delta)).toBe(false);
    expect(game.tick(119_499.5)).toBe(false);
    const resumed = GameSession.deserialize(game.serialize());
    expect(resumed.state.timeLeftMs).toBe(500.5);
    expect(resumed.tick(501)).toBe(true);
    expect(resumed.state).toMatchObject({ timeLeftMs: 0, status: 'lost', lossReason: 'timeout' });
    expect(resumed.tick(501)).toBe(false);
    expect(resumed.placePiece(0, 0, 0).valid).toBe(false);
    const classic = new GameSession({ mode: 'classic', seed: 5 });
    expect(classic.tick(200_000)).toBe(false);
    expect(classic.state).toMatchObject({ timeLeftMs: null, status: 'playing' });
  });

  it('awards three seconds per line plus five on all-clear and counts only time actually added', () => {
    const board = createEmptyBoard();
    fillRow(board, 0);
    const game = withBoard('blitz', board);
    expect(game.placePiece(0, 0, 7).timeBonusMs).toBe(8000);
    expect(game.state).toMatchObject({ timeLeftMs: 128_000, totalTimeBonusMs: 8000 });
    const saved = game.serialize();
    saved.state.board = board;
    saved.state.timeLeftMs = BLITZ_MAX_MS - 1000;
    const nearCap = GameSession.deserialize(saved);
    expect(nearCap.placePiece(1, 0, 7).timeBonusMs).toBe(1000);
    expect(nearCap.state).toMatchObject({ timeLeftMs: BLITZ_MAX_MS, totalTimeBonusMs: 9000 });
    expect(nearCap.placePiece(2, 0, 7).timeBonusMs).toBe(0);
  });

  it.each(['classic', 'rush', 'blitz', 'zen'] as const)('rewards qualifying triple clears in %s', mode => {
    const board = createEmptyBoard();
    for (const row of [0, 1, 2]) fillRow(board, row);
    const piece = { definition: PIECE_CATALOG.find(piece => piece.id === '4x1')!, color: 6 };
    const game = withBoard(mode, board, piece, 3);
    const move = game.placePiece(0, 0, 7);
    expect(move.clearedRows).toEqual([0, 1, 2]);
    expect(move.spawnedBlaster).toEqual(mode === 'zen' ? null : { row: 3, col: 7 });
    expect(move.spawnedBomb).toBeNull();
    expect(move.timeBonusMs).toBe(mode === 'blitz' ? 9000 : 0);

    board[6][6] = blaster;
    expect(withBoard(mode, board, piece).placePiece(0, 0, 7).spawnedBlaster).toBeNull();
    const smaller = { ...piece, definition: PIECE_CATALOG.find(piece => piece.id === '3x1')! };
    expect(withBoard(mode, board, smaller).placePiece(0, 0, 7).spawnedBlaster).toBeNull();
  });
});
