export const BOARD_SIZE = 8;

export type BoardCell =
  | { kind: 'normal'; color: number }
  | { kind: 'gem'; color: number; gemColor: number }
  | { kind: 'ice'; color: number; hp: number }
  | { kind: 'crate'; color: number; hp: number }
  | { kind: 'bomb'; color: number; timer: number }
  | { kind: 'locked'; color: number }
  | { kind: 'blaster'; color: number }
  | { kind: 'stone' };
export type CellKind = BoardCell['kind'];
export type Board = (BoardCell | null)[][];
export type CellOffset = readonly [row: number, col: number];
export type Position = { row: number; col: number };
export type PieceTier = 1 | 2 | 3;

export interface PieceDefinition {
  readonly id: string;
  readonly cells: readonly CellOffset[];
  readonly tier: PieceTier;
  readonly weight: number;
}

export interface TrayPiece {
  definition: PieceDefinition;
  color: number;
  gemOverlay?: { cellIndex: number; gemColor: number };
}

export type Tray = [TrayPiece | null, TrayPiece | null, TrayPiece | null];
export type GemCounts = Record<number, number>;
export type TierWeights = readonly [easy: number, medium: number, hard: number];
export interface DifficultyProfile {
  tierWeights: TierWeights;
}

export type GameMode = 'classic' | 'tower' | 'daily' | 'rush' | 'blitz' | 'zen';
export type EndlessMode = Exclude<GameMode, 'tower' | 'daily'>;
export type LevelObjective =
  | { type: 'gems'; gemColor: number; target: number }
  | { type: 'score' | 'ice' | 'crates' | 'lines' | 'combo' | 'locked'; target: number };

export interface FloorBiome {
  id: string;
  title: { en: string; de: string };
  accentPalette: readonly [string, string, string];
  ascension: number;
}

export type DailyArchetype =
  | 'gem-hunt' | 'ice-breaker' | 'bomb-squad' | 'combo-master'
  | 'score-sprint' | 'crate-smash' | 'grand-mix';

export interface LevelConfig {
  seed: number;
  initialBoard: Board;
  objectives: LevelObjective[];
  difficulty: DifficultyProfile;
  moveLimit?: number;
  tower?: {
    floor: number;
    levelInFloor: number;
    globalLevel: number;
    biome: FloorBiome;
    isMilestone: boolean;
    isFinale: boolean;
  };
  daily?: { date: string; archetype: DailyArchetype };
}

export interface MovePreview {
  valid: boolean;
  clearedRows: number[];
  clearedCols: number[];
  affectedCells: Position[];
}

export interface MoveResult extends MovePreview {
  board: Board;
  placedCells: Position[];
  clearedCells: Position[];
  collectedGems: GemCounts;
  shatteredIce: number;
  brokenCrates: number;
  defusedBombs: Position[];
  explodedBombs: Position[];
  spawnedBomb: Position | null;
  unlockedCells: Position[];
  triggeredBlasters: Position[];
  spawnedBlaster: Position | null;
  timeBonusMs: number;
  allClear: boolean;
  combo: number;
  turnsSinceClear: number;
  scoreDelta: number;
  feverBonus: number;
}

export type GameStatus = 'playing' | 'won' | 'lost';
export type LossReason = 'no-placement' | 'move-limit' | 'bomb' | 'timeout';

export interface GameSessionState {
  mode: GameMode;
  board: Board;
  tray: Tray;
  level: LevelConfig | null;
  score: number;
  moves: number;
  linesCleared: number;
  collectedGems: GemCounts;
  shatteredIce: number;
  brokenCrates: number;
  unlockedCount: number;
  timeLeftMs: number | null;
  totalTimeBonusMs: number;
  combo: number;
  bestCombo: number;
  turnsSinceClear: number;
  rotatedThisTray: boolean;
  feverCharge: number;
  status: GameStatus;
  lossReason: LossReason | null;
  stars: 0 | 1 | 2 | 3;
}

export interface SessionSnapshot {
  state: GameSessionState;
  rngState: number;
}

export interface SerializedSession extends SessionSnapshot {
  version: 1;
  history: SessionSnapshot[];
}
