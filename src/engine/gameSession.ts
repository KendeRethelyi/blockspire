import { applyPlacement, cloneBoard, createEmptyBoard, emptyPreview, hasAnyValidPlacement,
  invalidMove, lineClearScore, previewPlacement } from './board';
import { generateDailyChallenge } from './daily';
import { generateTray } from './generator';
import { rotatePiece90 } from './pieces';
import { Mulberry32 } from './prng';
import { generateTowerLevel } from './tower';
import type { CellOffset, DifficultyProfile, EndlessMode, GameSessionState, GemCounts, LevelConfig, LevelObjective,
  LossReason, MovePreview, MoveResult, SerializedSession, SessionSnapshot, Tray, TrayPiece } from './types';

const ZEN_HISTORY_LIMIT = 10;
export const RUSH_FEVER_CAPACITY = 3;
export const BLITZ_START_MS = 120_000;
export const BLITZ_MAX_MS = 150_000;
const ENDLESS_DIFFICULTY = [
  { score: 0, medium: 23, hard: 3 },
  { score: 2000, medium: 29, hard: 8 },
  { score: 6000, medium: 34, hard: 15 },
  { score: 15000, medium: 38, hard: 23 },
] as const;

export type GameSessionOptions =
  | { mode: EndlessMode; seed?: number | string }
  | { mode: 'tower'; floor: number; levelInFloor: number }
  | { mode: 'daily'; date: string }
  | { mode: 'tower' | 'daily'; level: LevelConfig };

function getLevel(options: GameSessionOptions): LevelConfig | null {
  if ('level' in options) return cloneLevel(options.level);
  if (options.mode === 'tower') return generateTowerLevel(options.floor, options.levelInFloor);
  if (options.mode === 'daily') return generateDailyChallenge(options.date);
  return null;
}

function cloneLevel(level: LevelConfig): LevelConfig {
  const result: LevelConfig = {
    ...level,
    initialBoard: cloneBoard(level.initialBoard),
    objectives: level.objectives.map(objective => ({ ...objective })),
    difficulty: { tierWeights: [...level.difficulty.tierWeights] },
  };
  if (level.tower) {
    const { biome } = level.tower;
    result.tower = { ...level.tower, biome: {
      ...biome, title: { ...biome.title }, accentPalette: [...biome.accentPalette],
    } };
  }
  if (level.daily) result.daily = { ...level.daily };
  return result;
}

function cloneTrayPiece(piece: TrayPiece | null): TrayPiece | null {
  if (piece === null) return null;
  const cells = piece.definition.cells.map(([row, col]): CellOffset => [row, col]);
  const copy = { ...piece, definition: { ...piece.definition, cells } };
  if (piece.gemOverlay) copy.gemOverlay = { ...piece.gemOverlay };
  return copy;
}

function cloneState(state: GameSessionState): GameSessionState {
  const [first, second, third] = state.tray;
  return {
    ...state,
    unlockedCount: state.unlockedCount ?? 0,
    timeLeftMs: state.timeLeftMs ?? (state.mode === 'blitz' ? BLITZ_START_MS : null),
    totalTimeBonusMs: state.totalTimeBonusMs ?? 0,
    board: cloneBoard(state.board),
    tray: [cloneTrayPiece(first), cloneTrayPiece(second), cloneTrayPiece(third)],
    level: state.level === null ? null : cloneLevel(state.level),
    collectedGems: { ...state.collectedGems },
  };
}

export function getObjectiveProgress(state: Readonly<GameSessionState>, objective: LevelObjective): number {
  switch (objective.type) {
    case 'score': return state.score;
    case 'gems': return state.collectedGems[objective.gemColor] ?? 0;
    case 'ice': return state.shatteredIce;
    case 'crates': return state.brokenCrates;
    case 'locked': return state.unlockedCount;
    case 'lines': return state.linesCleared;
    case 'combo': return state.bestCombo;
  }
}

function endlessDifficulty(score: number): DifficultyProfile {
  for (let index = 1; index < ENDLESS_DIFFICULTY.length; index++) {
    const end = ENDLESS_DIFFICULTY[index];
    if (score >= end.score) continue;
    const start = ENDLESS_DIFFICULTY[index - 1];
    const progress = (score - start.score) / (end.score - start.score);
    const medium = start.medium + progress * (end.medium - start.medium);
    const hard = start.hard + progress * (end.hard - start.hard);
    return { tierWeights: [100 - medium - hard, medium, hard] };
  }
  const { medium, hard } = ENDLESS_DIFFICULTY[ENDLESS_DIFFICULTY.length - 1];
  return { tierWeights: [100 - medium - hard, medium, hard] };
}

function completionStars(state: GameSessionState, level: LevelConfig): 1 | 2 | 3 {
  const scoreGoal = level.objectives.find(objective => objective.type === 'score')?.target ?? 0;
  const scoreBenchmark = Math.max(600, scoreGoal);
  const remainingFraction = level.moveLimit === undefined ? 0 : 1 - state.moves / level.moveLimit;
  if (state.bestCombo >= 3 || state.score >= scoreBenchmark * 1.5 || remainingFraction >= 0.75) return 3;
  if (state.bestCombo >= 2 || state.score >= scoreBenchmark || remainingFraction >= 0.5) return 2;
  return 1;
}

export class GameSession {
  private current: GameSessionState;
  private rng: Mulberry32;
  private history: SessionSnapshot[] = [];

  constructor(options: GameSessionOptions = { mode: 'classic' }) {
    const level = getLevel(options);
    const seed = level?.seed ?? ('seed' in options ? options.seed : undefined) ?? Date.now();
    this.rng = new Mulberry32(seed);
    this.current = {
      mode: options.mode,
      board: level ? cloneBoard(level.initialBoard) : createEmptyBoard(),
      tray: [null, null, null],
      level,
      score: 0, moves: 0, linesCleared: 0, collectedGems: {}, shatteredIce: 0, brokenCrates: 0,
      unlockedCount: 0, timeLeftMs: options.mode === 'blitz' ? BLITZ_START_MS : null, totalTimeBonusMs: 0,
      combo: 0, bestCombo: 0, turnsSinceClear: 0, rotatedThisTray: false, feverCharge: 0,
      status: 'playing', lossReason: null, stars: 0,
    };
    this.dealFreshTray();
    this.checkForPlacements();
  }

  /** Live view for rendering. Use serialize() for a detached, persistent copy. */
  get state(): Readonly<GameSessionState> {
    return this.current;
  }

  get undoCount(): number {
    return this.history.length;
  }

  tick(deltaMs: number): boolean {
    const state = this.current;
    if (state.status !== 'playing' || state.timeLeftMs === null || !Number.isFinite(deltaMs) || deltaMs <= 0) return false;
    state.timeLeftMs = Math.max(0, state.timeLeftMs - deltaMs);
    if (state.timeLeftMs > 0) return false;
    this.lose('timeout');
    return true;
  }

  previewMove(trayIndex: number, row: number, col: number): MovePreview {
    const piece = this.current.tray[trayIndex];
    if (this.current.status !== 'playing' || !piece) return emptyPreview();
    return previewPlacement(this.current.board, piece, row, col);
  }

  placePiece(trayIndex: number, row: number, col: number): MoveResult {
    const state = this.current;
    const piece = state.tray[trayIndex];
    if (state.status !== 'playing' || !piece) return invalidMove(state.board, state.combo, state.turnsSinceClear);
    const result = applyPlacement(state.board, piece, row, col, state.combo, state.turnsSinceClear);
    if (!result.valid) return result;

    if (state.mode === 'zen') {
      this.history.push(this.snapshot());
      if (this.history.length > ZEN_HISTORY_LIMIT) this.history.shift();
    }
    state.board = result.board;
    state.tray[trayIndex] = null;
    state.moves++;
    const lineCount = result.clearedRows.length + result.clearedCols.length;
    state.linesCleared += lineCount;
    state.shatteredIce += result.shatteredIce;
    state.brokenCrates += result.brokenCrates;
    state.unlockedCount += result.unlockedCells.length;
    state.combo = result.combo;
    state.bestCombo = Math.max(state.bestCombo, result.combo);
    state.turnsSinceClear = result.turnsSinceClear;
    for (const [color, amount] of Object.entries(result.collectedGems)) {
      state.collectedGems[Number(color)] = (state.collectedGems[Number(color)] ?? 0) + amount;
    }
    if (state.timeLeftMs !== null) {
      const earnedMs = 3000 * lineCount + (result.allClear ? 5000 : 0);
      result.timeBonusMs = Math.min(earnedMs, BLITZ_MAX_MS - state.timeLeftMs);
      state.timeLeftMs += result.timeBonusMs;
      state.totalTimeBonusMs += result.timeBonusMs;
    }
    if (state.mode === 'rush') this.applyRushFever(result, lineCount);
    state.score += result.scoreDelta;

    if (result.explodedBombs.length > 0) {
      this.lose('bomb');
      return result;
    }
    if (lineCount >= 3 && (state.mode === 'classic' || state.mode === 'rush' || state.mode === 'blitz')) {
      this.spawnBlaster(result, piece.color);
    }
    if (state.mode === 'rush' && state.moves % 4 === 0) this.spawnRushBomb(result, piece.color);
    const { level } = state;
    if (level && level.objectives.every(objective => getObjectiveProgress(state, objective) >= objective.target)) {
      state.status = 'won';
      state.stars = completionStars(state, level);
      return result;
    }
    if (level?.moveLimit !== undefined && state.moves >= level.moveLimit) {
      this.lose('move-limit');
      return result;
    }
    if (state.tray.every(entry => entry === null)) this.dealFreshTray();
    this.checkForPlacements();
    return result;
  }

  undo(): boolean {
    if (this.current.mode !== 'zen') return false;
    const previous = this.history.pop();
    if (!previous) return false;
    this.current = previous.state;
    this.rng = new Mulberry32(previous.rngState);
    return true;
  }

  rotateTrayPiece(trayIndex: number): boolean {
    const state = this.current;
    const piece = state.tray[trayIndex];
    if (!this.canAdjustZenTray() || state.rotatedThisTray || !piece) return false;
    state.tray[trayIndex] = { ...piece, definition: rotatePiece90(piece.definition) };
    state.rotatedThisTray = true;
    this.checkForPlacements();
    return true;
  }

  refreshTray(): boolean {
    if (!this.canAdjustZenTray()) return false;
    const { board, tray, score } = this.current;
    const remainingCount = tray.filter(piece => piece !== null).length;
    if (remainingCount === 0) return false;
    const replacement = generateTray(board, this.rng, endlessDifficulty(score), {}, remainingCount);
    let next = 0;
    for (let index = 0; index < tray.length; index++) {
      if (tray[index] !== null) tray[index] = replacement[next++];
    }
    this.checkForPlacements();
    return true;
  }

  serialize(): SerializedSession {
    return {
      version: 1,
      ...this.snapshot(),
      history: this.history.map(({ state, rngState }) => ({ state: cloneState(state), rngState })),
    };
  }

  static deserialize(serialized: SerializedSession): GameSession {
    if (serialized.version !== 1) throw new RangeError('Unsupported session version');
    const session = Object.create(GameSession.prototype) as GameSession;
    session.current = cloneState(serialized.state);
    session.rng = new Mulberry32(serialized.rngState);
    session.history = serialized.history.slice(-ZEN_HISTORY_LIMIT).map(({ state, rngState }) => ({
      state: cloneState(state), rngState,
    }));
    return session;
  }

  private snapshot(): SessionSnapshot {
    return { state: cloneState(this.current), rngState: this.rng.getState() };
  }

  private dealFreshTray(): void {
    const state = this.current;
    const neededGems: GemCounts = {};
    for (const objective of state.level?.objectives ?? []) {
      if (objective.type !== 'gems') continue;
      const remaining = objective.target - getObjectiveProgress(state, objective);
      const color = objective.gemColor;
      if (remaining > 0) neededGems[color] = Math.max(neededGems[color] ?? 0, remaining);
    }
    const [first, second, third] = generateTray(
      state.board, this.rng, state.level?.difficulty ?? endlessDifficulty(state.score), neededGems,
    );
    const tray: Tray = [first, second, third];
    state.tray = tray;
    state.rotatedThisTray = false;
  }

  private applyRushFever(result: MoveResult, lineCount: number): void {
    const state = this.current;
    if (lineCount > 0 && state.feverCharge >= RUSH_FEVER_CAPACITY) {
      result.feverBonus = Math.round(lineClearScore(lineCount, result.combo) / 20) * 10;
      result.scoreDelta += result.feverBonus;
      state.feverCharge = 0;
    }
    state.feverCharge = Math.min(RUSH_FEVER_CAPACITY, state.feverCharge + result.defusedBombs.length);
  }

  private spawnRushBomb(result: MoveResult, color: number): void {
    const { board, score } = this.current;
    const eligible = result.placedCells.filter(({ row, col }) => {
      const cell = board[row][col];
      return cell !== null && cell.kind !== 'blaster';
    });
    if (eligible.length === 0) return;
    const position = eligible[this.rng.nextInt(eligible.length)];
    const { row, col } = position;
    const timer = 10 - Number(score >= 2000) - Number(score >= 6000) - Number(score >= 15000);
    board[row][col] = { kind: 'bomb', color, timer };
    result.spawnedBomb = position;
  }

  private spawnBlaster(result: MoveResult, color: number): void {
    const { board } = this.current;
    const position = result.placedCells.find(({ row, col }) => board[row][col] !== null);
    if (!position || board.some(row => row.some(cell => cell?.kind === 'blaster'))) return;
    board[position.row][position.col] = { kind: 'blaster', color };
    result.spawnedBlaster = position;
  }

  private lose(reason: LossReason): void {
    this.current.status = 'lost';
    this.current.lossReason = reason;
  }

  private checkForPlacements(): void {
    const { board, tray } = this.current;
    if (tray.some(piece => piece !== null && hasAnyValidPlacement(board, piece))) {
      this.current.status = 'playing';
      this.current.lossReason = null;
    } else {
      this.lose('no-placement');
    }
  }

  private canAdjustZenTray(): boolean {
    const { mode, status, lossReason } = this.current;
    return mode === 'zen' && (status === 'playing' || lossReason === 'no-placement');
  }
}
