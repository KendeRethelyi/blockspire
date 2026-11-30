import { describe, expect, it } from 'vitest';
import { applyPlacement, findAllValidPlacements, hasAnyValidPlacement } from '../board';
import { GameSession, getObjectiveProgress } from '../gameSession';
import { Mulberry32 } from '../prng';
import { BOARD_SIZE } from '../types';
import type { Board, GameSessionState, MoveResult, Position, TrayPiece } from '../types';

type Choice = Position & { trayIndex: number; rating: number; result: MoveResult; remaining: TrayPiece[] };

function occupancy(board: Board): { rows: Uint8Array; cols: Uint8Array } {
  const rows = new Uint8Array(BOARD_SIZE);
  const cols = new Uint8Array(BOARD_SIZE);
  for (let row = 0; row < BOARD_SIZE; row++) {
    for (let col = 0; col < BOARD_SIZE; col++) {
      if (board[row][col] === null) continue;
      rows[row]++;
      cols[col]++;
    }
  }
  return { rows, cols };
}

function boardRating(board: Board, goals: ReadonlySet<string>, gemColors: ReadonlySet<number>): number {
  const { rows, cols } = occupancy(board);
  let rating = 0;
  for (let index = 0; index < BOARD_SIZE; index++) {
    rating += (rows[index] ** 2 + cols[index] ** 2) * 0.6;
  }
  for (let row = 0; row < BOARD_SIZE; row++) {
    for (let col = 0; col < BOARD_SIZE; col++) {
      const cell = board[row][col];
      const nearestLine = Math.max(rows[row], cols[col]);
      if (cell === null) {
        const neighbors = Number(board[row - 1]?.[col] === null) + Number(board[row + 1]?.[col] === null)
          + Number(board[row][col - 1] === null) + Number(board[row][col + 1] === null);
        if (neighbors === 0) rating -= 6;
        if (neighbors === 1) rating -= 2;
      } else if (cell.kind === 'bomb') {
        rating -= (85 + (8 - nearestLine) ** 2 * 5) / Math.max(1, cell.timer);
      } else if (cell.kind === 'ice' && goals.has('ice')) {
        rating -= (8 - nearestLine) ** 2 * 0.9 + cell.hp * 30;
      } else if ((cell.kind === 'crate' && goals.has('crates')) || (cell.kind === 'locked' && goals.has('locked'))) {
        const adjacentLine = Math.max(nearestLine, rows[row - 1] ?? 0, rows[row + 1] ?? 0,
          cols[col - 1] ?? 0, cols[col + 1] ?? 0);
        rating -= (8 - adjacentLine) ** 2 * 0.6 + (cell.kind === 'locked' ? 48 : cell.hp * 32);
      } else if (cell.kind === 'gem' && gemColors.has(cell.gemColor)) {
        rating += 18 - (8 - nearestLine) ** 2 * 0.75;
      }
    }
  }
  return rating;
}

function canFinishTray(board: Board, remaining: TrayPiece[]): boolean {
  if (remaining.length === 0) return true;
  return remaining.some((piece, index) => findAllValidPlacements(board, piece).some(({ row, col }) => {
    const next = applyPlacement(board, piece, row, col);
    return next.explodedBombs.length === 0 && canFinishTray(next.board, remaining.filter((_, other) => other !== index));
  }));
}

// Rate the immediate move, then check the visible tray for avoidable dead ends.
function chooseMove(state: Readonly<GameSessionState>, rng: Mulberry32): Choice | null {
  const unfinished = (state.level?.objectives ?? []).filter(goal => getObjectiveProgress(state, goal) < goal.target);
  const gemColors = new Set(unfinished.flatMap(goal => goal.type === 'gems' ? [goal.gemColor] : []));
  const goals = new Set(unfinished.map(goal => goal.type));
  const choices: Choice[] = [];
  for (let trayIndex = 0; trayIndex < state.tray.length; trayIndex++) {
    const piece = state.tray[trayIndex];
    if (!piece) continue;
    const remaining = state.tray.filter((other, index): other is TrayPiece => other !== null && index !== trayIndex);
    for (const { row, col } of findAllValidPlacements(state.board, piece)) {
      const result = applyPlacement(state.board, piece, row, col, state.combo, state.turnsSinceClear);
      const lines = result.clearedRows.length + result.clearedCols.length;
      const viableHand = remaining.filter(other => hasAnyValidPlacement(result.board, other)).length;
      const jamsHand = remaining.length > 0 && viableHand === 0;
      let rating = boardRating(result.board, goals, gemColors)
        + lines * 68 + result.scoreDelta * 0.075 + viableHand * 9 + rng.next() * 5;
      if (jamsHand) rating -= 1000;
      if (result.explodedBombs.length > 0) rating -= 10000;
      for (const color of gemColors) rating += (result.collectedGems[color] ?? 0) * 90;
      for (const { row, col } of result.defusedBombs) {
        const bomb = state.board[row][col];
        if (bomb?.kind === 'bomb') rating += 65 + 100 / bomb.timer;
      }
      choices.push({ row, col, trayIndex, rating, result, remaining });
    }
  }
  choices.sort((a, b) => b.rating - a.rating);
  return choices.find(({ result, remaining }) => result.explodedBombs.length === 0 &&
    canFinishTray(result.board, remaining)) ?? choices[0] ?? null;
}

interface Playthrough {
  status: GameSessionState['status'];
  moves: number;
  score: number;
  bestCombo: number;
  multiClears: number;
  bombsSpawned: number;
  bombsDefused: number;
  lockedUnlocked: number;
  blastersTriggered: number;
  timeBonusMs: number;
  lossReason: GameSessionState['lossReason'];
}

function checkGemSupply(state: Readonly<GameSessionState>): void {
  if (state.status !== 'playing' || state.moves % 3 !== 0) return;
  const goals = state.level?.objectives.filter(objective => objective.type === 'gems') ?? [];
  const board = state.board.flat();
  const shortage = goals.reduce((total, goal) => {
    const onBoard = board.filter(cell => cell?.kind === 'gem' && cell.gemColor === goal.gemColor).length;
    const missing = goal.target - getObjectiveProgress(state, goal) - onBoard;
    if (missing <= 0) return total;
    return total + missing;
  }, 0);
  expect(state.tray.filter(piece => piece?.gemOverlay).length).toBeGreaterThanOrEqual(Math.min(2, shortage));
}

function validateTerminalState(state: Readonly<GameSessionState>, lastMove: MoveResult | undefined): void {
  if (state.status === 'won') {
    expect(state.level?.objectives.every(goal => getObjectiveProgress(state, goal) >= goal.target)).toBe(true);
    expect(state.stars).toBeGreaterThanOrEqual(1);
    expect(state.stars).toBeLessThanOrEqual(3);
    return;
  }
  if (state.lossReason === 'bomb') expect(lastMove?.explodedBombs.length).toBeGreaterThan(0);
  if (state.lossReason === 'move-limit') expect(state.moves).toBe(state.level?.moveLimit);
  if (state.lossReason === 'timeout') expect(state.timeLeftMs).toBe(0);
  if (state.lossReason === 'no-placement') {
    expect(state.tray.some(piece => piece !== null && hasAnyValidPlacement(state.board, piece))).toBe(false);
  }
}

function play(game: GameSession, seed: string, cap: number, turnMs = 0): Playthrough {
  const rng = new Mulberry32(seed);
  let multiClears = 0;
  let bombsSpawned = 0;
  let bombsDefused = 0;
  let blastersTriggered = 0;
  let lastMove: MoveResult | undefined;
  checkGemSupply(game.state);
  while (game.state.status === 'playing' && game.state.moves < cap) {
    if (game.tick(turnMs)) break;
    const choice = chooseMove(game.state, rng);
    if (!choice) throw new Error(`No legal move in an active ${game.state.mode} session after ${game.state.moves} turns`);
    const { trayIndex, row, col } = choice;
    lastMove = game.placePiece(trayIndex, row, col);
    if (!lastMove.valid) throw new Error('Engine rejected a legal bot placement');
    multiClears += Number(lastMove.clearedRows.length + lastMove.clearedCols.length > 1);
    bombsSpawned += Number(lastMove.spawnedBomb !== null);
    bombsDefused += lastMove.defusedBombs.length;
    blastersTriggered += lastMove.triggeredBlasters.length;
    checkGemSupply(game.state);
  }
  const { status, moves, score, bestCombo, lossReason, unlockedCount, totalTimeBonusMs } = game.state;
  validateTerminalState(game.state, lastMove);
  return { status, moves, score, bestCombo, multiClears, bombsSpawned, bombsDefused, lossReason,
    lockedUnlocked: unlockedCount, blastersTriggered, timeBonusMs: totalTimeBonusMs };
}

function average(runs: readonly Playthrough[], metric: 'moves' | 'score' | 'bestCombo'): number {
  return Number((runs.reduce((total, run) => total + run[metric], 0) / runs.length).toFixed(1));
}

function summarize(runs: readonly Playthrough[]) {
  const wins = runs.filter(run => run.status === 'won').length;
  return {
    wins: `${wins}/${runs.length}`,
    winRate: Math.round(100 * wins / runs.length),
    averageMoves: average(runs, 'moves'),
    averageScore: average(runs, 'score'),
    averageBestCombo: average(runs, 'bestCombo'),
    multiClears: runs.reduce((total, run) => total + run.multiClears, 0),
    bombsSpawned: runs.reduce((total, run) => total + run.bombsSpawned, 0),
    bombsDefused: runs.reduce((total, run) => total + run.bombsDefused, 0),
    bombLosses: runs.filter(run => run.lossReason === 'bomb').length,
    moveLimitLosses: runs.filter(run => run.lossReason === 'move-limit').length,
    noPlacementLosses: runs.filter(run => run.lossReason === 'no-placement').length,
    timeouts: runs.filter(run => run.lossReason === 'timeout').length,
    lockedUnlocked: runs.reduce((total, run) => total + run.lockedUnlocked, 0),
    blastersTriggered: runs.reduce((total, run) => total + run.blastersTriggered, 0),
    averageTimeBonusMs: Math.round(runs.reduce((total, run) => total + run.timeBonusMs, 0) / runs.length),
  };
}

describe('seeded Monte Carlo playtests', () => {
  it('produces combo streaks and multi-line clears in Classic', () => {
    const runs = Array.from({ length: 16 }, (_, index) => play(
      new GameSession({ mode: 'classic', seed: `classic:${index}` }), `bot:${index}`, 160,
    ));
    const stats = summarize(runs);
    const { averageMoves, averageScore, averageBestCombo, multiClears } = stats;
    console.log('Classic (16 seeds, 160-move cap)', { averageMoves, averageScore, averageBestCombo, multiClears });
    expect(stats.averageMoves).toBeGreaterThan(10);
    expect(stats.multiClears).toBeGreaterThan(0);
    expect(runs.filter(run => run.bestCombo >= 2)).toHaveLength(runs.length);
  }, 60_000);

  it('wins representative levels and every finale from Floor 1 through Floor 12', () => {
    const plans = [
      [1, 1], [1, 10], [1, 25], [1, 50], [1, 75], [1, 100],
      [2, 1], [2, 50], [2, 100], [3, 1], [3, 30], [3, 50], [3, 100], [4, 1], [4, 50], [4, 100],
      [5, 50], [5, 100], [6, 100], [7, 100], [8, 100], [9, 100], [10, 100], [11, 100], [12, 100],
    ] as const;
    const metrics = plans.map(([floor, levelInFloor]) => {
      const runs = Array.from({ length: 8 }, (_, index) => play(
        new GameSession({ mode: 'tower', floor, levelInFloor }), `tower-bot:${index}`, 100,
      ));
      expect(runs.every(run => run.status !== 'playing')).toBe(true);
      return { floor, level: levelInFloor, ...summarize(runs) };
    });
    console.table(metrics.map(({ floor, level, wins, winRate, averageMoves,
      bombLosses, moveLimitLosses, noPlacementLosses, lockedUnlocked }) =>
      ({ floor, level, wins, winRate, averageMoves, bombLosses, moveLimitLosses, noPlacementLosses, lockedUnlocked })));
    for (const entry of metrics) expect(entry.winRate, `Floor ${entry.floor}, Level ${entry.level}`).toBeGreaterThanOrEqual(75);
    expect(metrics.reduce((sum, entry) => sum + entry.winRate, 0) / metrics.length).toBeGreaterThanOrEqual(85);
    expect(metrics.filter(entry => entry.floor >= 4 && entry.level === 100).every(entry => entry.lockedUnlocked > 0)).toBe(true);
  }, 60_000);

  it('earns bonus time and reaches legitimate game overs in Blitz', () => {
    const runs = Array.from({ length: 16 }, (_, index) => play(
      new GameSession({ mode: 'blitz', seed: `blitz:${index}` }), `bot:${index}`, 120, 5000,
    ));
    const { averageMoves, averageScore, timeouts, noPlacementLosses, averageTimeBonusMs } = summarize(runs);
    console.log('Blitz (16 seeds, 5s per move)', { averageMoves, averageScore, timeouts, noPlacementLosses, averageTimeBonusMs });
    expect(timeouts + noPlacementLosses).toBe(runs.length);
    expect(timeouts).toBeGreaterThan(0);
    expect(averageMoves).toBeGreaterThan(24);
    expect(averageTimeBonusMs).toBeGreaterThan(0);
  }, 60_000);

  it('runs Blast Rush through bomb spawns, defuses, and legitimate game overs', () => {
    const runs = Array.from({ length: 16 }, (_, index) => play(
      new GameSession({ mode: 'rush', seed: `rush:${index}` }), `bot:${index}`, 120,
    ));
    const stats = summarize(runs);
    const { averageMoves, averageScore, bombsSpawned, bombsDefused, bombLosses } = stats;
    console.log('Blast Rush (16 seeds, 120-move cap)', { averageMoves, averageScore, bombsSpawned, bombsDefused, bombLosses });
    expect(stats.averageMoves).toBeGreaterThan(8);
    expect(stats.bombsSpawned).toBeGreaterThan(0);
    expect(stats.bombsDefused).toBeGreaterThan(0);
    expect(stats.bombLosses).toBeGreaterThan(0);
  }, 60_000);

  it('completes all seven Daily archetypes across two dated variants without softlocks', () => {
    const metrics = Array.from({ length: 7 }, (_, weekday) => {
      const dates = [`2026-11-${16 + weekday}`, `2026-11-${23 + weekday}`];
      const archetype = new GameSession({ mode: 'daily', date: dates[0] }).state.level?.daily?.archetype;
      const runs = dates.flatMap(date => Array.from({ length: 3 }, (_, index) => play(
        new GameSession({ mode: 'daily', date }), `daily-bot:${index}`, 100,
      )));
      return { archetype, ...summarize(runs) };
    });
    console.table(metrics.map(({ archetype, wins, winRate, averageMoves, averageScore, bombLosses }) =>
      ({ archetype, wins, winRate, averageMoves, averageScore, bombLosses })));
    for (const entry of metrics) expect(entry.winRate, entry.archetype).toBeGreaterThanOrEqual(67);
  }, 60_000);
});
