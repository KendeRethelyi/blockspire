import { getBoundingBox } from './pieces';
import { BOARD_SIZE } from './types';
import type { Board, GemCounts, MovePreview, MoveResult, PieceDefinition, Position, TrayPiece } from './types';

type Placeable = PieceDefinition | TrayPiece;
const ORTHOGONAL_NEIGHBORS = [[-1, 0], [1, 0], [0, -1], [0, 1]] as const;
const LINE_POINTS = [0, 100, 300, 600, 1000];

export function createEmptyBoard(): Board {
  return Array.from({ length: BOARD_SIZE }, () => Array<null>(BOARD_SIZE).fill(null));
}

export function cloneBoard(board: Board): Board {
  return board.map(row => row.map(cell => cell === null ? null : { ...cell }));
}

export function countFilledCells(board: Board): number {
  let filled = 0;
  for (const row of board) {
    for (const cell of row) {
      if (cell !== null) filled++;
    }
  }
  return filled;
}

function getDefinition(piece: Placeable): PieceDefinition {
  return 'definition' in piece ? piece.definition : piece;
}

function inside(row: number, col: number): boolean {
  return row >= 0 && row < BOARD_SIZE && col >= 0 && col < BOARD_SIZE;
}

export function canPlacePiece(board: Board, piece: Placeable, row: number, col: number): boolean {
  if (!Number.isInteger(row) || !Number.isInteger(col)) return false;
  const { cells } = getDefinition(piece);
  return cells.length > 0 && cells.every(([dr, dc]) => {
    const targetRow = row + dr;
    const targetCol = col + dc;
    return inside(targetRow, targetCol) && board[targetRow][targetCol] === null;
  });
}

export function findAllValidPlacements(board: Board, piece: Placeable): Position[] {
  const placements: Position[] = [];
  const { height, width } = getBoundingBox(getDefinition(piece));
  for (let row = 0; row <= BOARD_SIZE - height; row++) {
    for (let col = 0; col <= BOARD_SIZE - width; col++) {
      if (canPlacePiece(board, piece, row, col)) placements.push({ row, col });
    }
  }
  return placements;
}

export function hasAnyValidPlacement(board: Board, piece: Placeable): boolean {
  const { height, width } = getBoundingBox(getDefinition(piece));
  for (let row = 0; row <= BOARD_SIZE - height; row++) {
    for (let col = 0; col <= BOARD_SIZE - width; col++) {
      if (canPlacePiece(board, piece, row, col)) return true;
    }
  }
  return false;
}

export function emptyPreview(): MovePreview {
  return { valid: false, clearedRows: [], clearedCols: [], affectedCells: [] };
}

function completedLines(board: Board, placedCells: readonly Position[]): MovePreview {
  const rows = new Uint8Array(BOARD_SIZE);
  const cols = new Uint8Array(BOARD_SIZE);
  for (let row = 0; row < BOARD_SIZE; row++) {
    for (let col = 0; col < BOARD_SIZE; col++) {
      if (board[row][col] === null) continue;
      rows[row]++;
      cols[col]++;
    }
  }
  for (const { row, col } of placedCells) {
    rows[row]++;
    cols[col]++;
  }

  const clearedRows: number[] = [];
  const clearedCols: number[] = [];
  for (let index = 0; index < BOARD_SIZE; index++) {
    if (rows[index] === BOARD_SIZE) clearedRows.push(index);
    if (cols[index] === BOARD_SIZE) clearedCols.push(index);
  }

  const affectedCells: Position[] = [];
  if (clearedRows.length + clearedCols.length > 0) {
    for (let row = 0; row < BOARD_SIZE; row++) {
      for (let col = 0; col < BOARD_SIZE; col++) {
        if (rows[row] === BOARD_SIZE || cols[col] === BOARD_SIZE) affectedCells.push({ row, col });
      }
    }
  }
  return { valid: true, clearedRows, clearedCols, affectedCells };
}

function placedPositions(piece: Placeable, row: number, col: number): Position[] {
  return getDefinition(piece).cells.map(([dr, dc]) => ({ row: row + dr, col: col + dc }));
}

function expandBlasts(board: Board, affectedCells: Position[]): Position[] {
  const triggered: Position[] = [];
  if (!affectedCells.some(({ row, col }) => board[row][col]?.kind === 'blaster')) return triggered;
  const seen = new Uint8Array(BOARD_SIZE ** 2);
  for (const { row, col } of affectedCells) seen[row * BOARD_SIZE + col] = 1;
  function add(row: number, col: number): void {
    const index = row * BOARD_SIZE + col;
    if (seen[index]) return;
    seen[index] = 1;
    affectedCells.push({ row, col });
  }
  // The queue grows as blasts reach other blasters. Each cell is visited once.
  for (const position of affectedCells) {
    const { row, col } = position;
    if (board[row][col]?.kind !== 'blaster') continue;
    triggered.push(position);
    for (let index = 0; index < BOARD_SIZE; index++) {
      add(row, index);
      add(index, col);
    }
  }
  return triggered;
}

export function previewPlacement(board: Board, piece: Placeable, row: number, col: number): MovePreview {
  if (!canPlacePiece(board, piece, row, col)) return emptyPreview();
  const preview = completedLines(board, placedPositions(piece, row, col));
  expandBlasts(board, preview.affectedCells);
  return preview;
}

export function invalidMove(board: Board, combo: number, turnsSinceClear: number): MoveResult {
  return {
    ...emptyPreview(), board, placedCells: [], clearedCells: [], collectedGems: {}, shatteredIce: 0,
    brokenCrates: 0, defusedBombs: [], explodedBombs: [], spawnedBomb: null, allClear: false,
    unlockedCells: [], triggeredBlasters: [], spawnedBlaster: null, timeBonusMs: 0,
    combo, turnsSinceClear, scoreDelta: 0, feverBonus: 0,
  };
}

export function lineClearScore(lineCount: number, combo: number): number {
  const base = lineCount <= 4 ? LINE_POINTS[lineCount] : 1000 + (lineCount - 4) * 500;
  return Math.round(base * (1 + Math.max(0, combo - 1) * 0.5) / 10) * 10;
}

export function applyPlacement(
  board: Board, piece: TrayPiece, row: number, col: number, combo = 0, turnsSinceClear = 0,
): MoveResult {
  if (!canPlacePiece(board, piece, row, col)) return invalidMove(board, combo, turnsSinceClear);

  const placedCells = placedPositions(piece, row, col);
  const preview = completedLines(board, placedCells);
  const triggeredBlasters = expandBlasts(board, preview.affectedCells);
  const nextBoard = cloneBoard(board);
  placedCells.forEach(({ row, col }, cellIndex) => {
    const overlay = piece.gemOverlay;
    nextBoard[row][col] = overlay?.cellIndex === cellIndex
      ? { kind: 'gem', color: piece.color, gemColor: overlay.gemColor }
      : { kind: 'normal', color: piece.color };
  });

  const collectedGems: GemCounts = {};
  const defusedBombs: Position[] = [];
  const explodedBombs: Position[] = [];
  const clearedCells: Position[] = [];
  const unlockedCells: Position[] = [];
  const barriersHit = new Map<number, Position>();
  let shatteredIce = 0;
  let brokenCrates = 0;

  for (const position of preview.affectedCells) {
    const { row, col } = position;
    const cell = nextBoard[row][col];
    if (cell === null || cell.kind === 'stone') continue;

    if (cell.kind === 'crate' || cell.kind === 'locked') {
      barriersHit.set(row * BOARD_SIZE + col, position);
      if (cell.kind === 'locked' || cell.hp > 1) continue;
    }
    if (cell.kind === 'ice') {
      if (cell.hp > 1) {
        cell.hp--;
        continue;
      }
      shatteredIce++;
    }
    if (cell.kind === 'gem') collectedGems[cell.gemColor] = (collectedGems[cell.gemColor] ?? 0) + 1;
    if (cell.kind === 'bomb') defusedBombs.push(position);
    clearedCells.push(position);
    // A destroyed line crate is applied with the other crate hits below.
    if (cell.kind !== 'crate') nextBoard[row][col] = null;
  }

  // Adjacent barriers take one hit from direct removals. Adjacent crate
  // breakage is resolved afterward so it cannot propagate damage.
  for (const { row, col } of clearedCells) {
    for (const [dr, dc] of ORTHOGONAL_NEIGHBORS) {
      const r = row + dr;
      const c = col + dc;
      const kind = nextBoard[r]?.[c]?.kind;
      if (kind === 'crate' || kind === 'locked') barriersHit.set(r * BOARD_SIZE + c, { row: r, col: c });
    }
  }
  const directlyCleared = new Set(clearedCells.map(({ row, col }) => row * BOARD_SIZE + col));
  for (const [index, position] of barriersHit) {
    const { row, col } = position;
    const cell = nextBoard[row][col];
    if (cell?.kind === 'locked') {
      nextBoard[row][col] = { kind: 'normal', color: cell.color };
      unlockedCells.push(position);
      continue;
    }
    if (cell?.kind !== 'crate' || --cell.hp > 0) continue;
    nextBoard[row][col] = null;
    brokenCrates++;
    if (!directlyCleared.has(index)) clearedCells.push(position);
  }

  for (let row = 0; row < BOARD_SIZE; row++) {
    for (let col = 0; col < BOARD_SIZE; col++) {
      const cell = nextBoard[row][col];
      if (cell?.kind === 'bomb' && --cell.timer <= 0) explodedBombs.push({ row, col });
    }
  }

  const lineCount = preview.clearedRows.length + preview.clearedCols.length;
  const nextTurnsSinceClear = lineCount > 0 ? 0 : turnsSinceClear + 1;
  const nextCombo = lineCount > 0 ? combo + 1 : nextTurnsSinceClear >= 3 ? 0 : combo;
  const allClear = nextBoard.every(row => row.every(cell => cell === null || cell.kind === 'stone'));
  const scoreDelta = piece.definition.cells.length * 10 + lineClearScore(lineCount, nextCombo)
    + (allClear ? 500 : 0) + defusedBombs.length * 150 + triggeredBlasters.length * 200;

  return {
    ...preview, board: nextBoard, placedCells, clearedCells, collectedGems, shatteredIce, brokenCrates,
    defusedBombs, explodedBombs, spawnedBomb: null, allClear, combo: nextCombo,
    unlockedCells, triggeredBlasters, spawnedBlaster: null, timeBonusMs: 0,
    turnsSinceClear: nextTurnsSinceClear, scoreDelta, feverBonus: 0,
  };
}
