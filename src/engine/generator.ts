import { applyPlacement, countFilledCells, findAllValidPlacements, previewPlacement } from './board';
import { PIECE_CATALOG, SINGLE_CELL } from './pieces';
import { Mulberry32 } from './prng';
import { BOARD_SIZE } from './types';
import type { Board, DifficultyProfile, GemCounts, PieceDefinition, TrayPiece } from './types';

const CANDIDATE_LIMIT = 8;
const TIER_TOTALS = [1, 2, 3].map(tier =>
  PIECE_CATALOG.reduce((sum, piece) => sum + (piece.tier === tier ? piece.weight : 0), 0),
);

interface TrayPath {
  order: number[];
  clearsLine: boolean;
}

function survivalBound(board: Board, pieces: readonly TrayPiece[]): number {
  const bombs = board.flatMap((cells, row) => cells.flatMap((cell, col) =>
    cell?.kind === 'bomb' && cell.timer <= pieces.length
      ? [{ row, col, timer: Math.max(1, cell.timer) }] : [],
  ));
  if (bombs.length === 0) return pieces.length;
  // A blaster can defuse a bomb without filling either of the bomb's lines.
  if (board.some(row => row.some(cell => cell?.kind === 'blaster'))) return pieces.length;

  const capacity = pieces.map(piece => piece.definition.cells.length).sort((a, b) => b - a);
  const needs = bombs.map(bomb => ({
    ...bomb,
    rowNeed: board[bomb.row].filter(cell => cell === null).length,
    colNeed: board.filter(row => row[bomb.col] === null).length,
  }));
  let bound = pieces.length;
  for (const [index, bomb] of needs.entries()) {
    const cellsBeforeDeadline = capacity.slice(0, bomb.timer).reduce((sum, size) => sum + size, 0);
    if (Math.min(bomb.rowNeed, bomb.colNeed) > cellsBeforeDeadline) bound = Math.min(bound, bomb.timer - 1);
    for (const other of needs.slice(index + 1)) {
      const deadline = Math.max(bomb.timer, other.timer);
      const cellsBeforeBoth = capacity.slice(0, deadline).reduce((sum, size) => sum + size, 0);
      // Filling both bomb lines takes at least these many cells, even if
      // placements share a crossing or earlier clears leave every other tile.
      const cellsNeeded = Math.min(
        bomb.rowNeed + (bomb.row === other.row ? 0 : other.rowNeed),
        bomb.colNeed + (bomb.col === other.col ? 0 : other.colNeed),
        bomb.rowNeed + other.colNeed - Number(board[bomb.row][other.col] === null),
        bomb.colNeed + other.rowNeed - Number(board[other.row][bomb.col] === null),
      );
      if (cellsNeeded > cellsBeforeBoth) bound = Math.min(bound, deadline - 1);
    }
  }
  return Math.max(0, bound);
}

function findTrayPath(board: Board, pieces: readonly TrayPiece[], preferClear: boolean): TrayPath {
  const limit = survivalBound(board, pieces);
  const cache = new Map<string, TrayPath>();

  function search(board: Board, remaining: number, movesLeft: number): TrayPath {
    if (movesLeft === 0) return { order: [], clearsLine: false };
    const key = remaining + ':' + board.map(row => row.map(cell => {
      if (cell === null) return '.';
      if (cell.kind === 'ice' || cell.kind === 'crate') return cell.kind[0] + cell.hp;
      if (cell.kind === 'bomb') return 'b' + cell.timer;
      if (cell.kind === 'blaster') return '*';
      if (cell.kind === 'locked') return 'l';
      if (cell.kind === 'stone') return 's';
      return 'x';
    }).join(',')).join('/');
    const cached = cache.get(key);
    if (cached) return cached;

    let best: TrayPath = { order: [], clearsLine: false };
    const seen = new Set<PieceDefinition>();
    for (let index = 0; index < pieces.length; index++) {
      if ((remaining & (1 << index)) === 0) continue;
      const piece = pieces[index];
      if (seen.has(piece.definition)) continue;
      seen.add(piece.definition);
      const placements = findAllValidPlacements(board, piece);
      if (preferClear) {
        const clearsFirst = placements.map(position => {
          const preview = previewPlacement(board, piece, position.row, position.col);
          return { position, lines: preview.clearedRows.length + preview.clearedCols.length };
        });
        clearsFirst.sort((a, b) => b.lines - a.lines);
        placements.splice(0, placements.length, ...clearsFirst.map(entry => entry.position));
      }
      const nextRemaining = remaining & ~(1 << index);
      for (const { row, col } of placements) {
        const result = applyPlacement(board, piece, row, col);
        if (result.explodedBombs.length > 0) continue;
        const next = search(result.board, nextRemaining, movesLeft - 1);
        const path = {
          order: [index, ...next.order],
          clearsLine: next.clearsLine || result.affectedCells.length > 0,
        };
        if (path.order.length > best.order.length
          || (preferClear && path.order.length === best.order.length && path.clearsLine)) {
          best = path;
        }
        // The first full path is enough. Sorting above biases search toward clears without
        // exhausting the tree when a viable tray has no line clear.
        if (path.order.length === movesLeft) {
          cache.set(key, best);
          return best;
        }
      }
    }
    cache.set(key, best);
    return best;
  }

  return search(board, (1 << pieces.length) - 1, limit);
}

function addGemOverlays(
  board: Board,
  tray: TrayPiece[],
  path: TrayPath,
  neededGemColors: Readonly<GemCounts>,
  rng: Mulberry32,
): void {
  const deficits = { ...neededGemColors };
  for (const row of board) {
    for (const cell of row) {
      if (cell?.kind === 'gem' && deficits[cell.gemColor] !== undefined) deficits[cell.gemColor]--;
    }
  }
  const colors = Object.keys(deficits).map(Number).filter(color => deficits[color] > 0);
  if (colors.length === 0) return;
  colors.sort((a, b) => deficits[b] - deficits[a]);
  const totalDeficit = colors.reduce((total, color) => total + deficits[color], 0);
  const availableSlots = path.order.length > 0 ? path.order : tray.map((_, index) => index);
  const slots = rng.shuffle(availableSlots).slice(0, Math.min(2, totalDeficit));
  slots.forEach((slot, index) => {
    const piece = tray[slot];
    piece.gemOverlay = {
      cellIndex: rng.nextInt(piece.definition.cells.length),
      gemColor: colors[index % colors.length],
    };
  });
}

export function generateTray(
  board: Board,
  rng: Mulberry32,
  difficulty: DifficultyProfile,
  neededGemColors: Readonly<GemCounts> = {},
  pieceCount = 3,
): TrayPiece[] {
  if (!Number.isInteger(pieceCount) || pieceCount < 1 || pieceCount > 3) {
    throw new RangeError('A tray must contain one to three pieces');
  }
  const weightedPieces = PIECE_CATALOG.map(definition => ({
    definition,
    weight: difficulty.tierWeights[definition.tier - 1] * definition.weight / TIER_TOTALS[definition.tier - 1],
  }));
  const fill = countFilledCells(board) / (BOARD_SIZE * BOARD_SIZE);
  const preferClear = fill > 0.45 || (fill > 0.40 && rng.next() < 0.5);
  // Prefer a clear on crowded boards, but skip the extra sampling on some deals.
  const sampleForClear = preferClear && rng.next() < 0.75;
  let best: { tray: TrayPiece[]; path: TrayPath } | undefined;
  function evaluate(tray: TrayPiece[]): void {
    const path = findTrayPath(board, tray, preferClear);
    if (!best || path.order.length > best.path.order.length
      || (preferClear && path.order.length === best.path.order.length
        && path.clearsLine && !best.path.clearsLine)) {
      best = { tray, path };
    }
  }

  for (let attempt = 0; attempt < CANDIDATE_LIMIT; attempt++) {
    evaluate(Array.from({ length: pieceCount }, () => ({
      definition: rng.pickWeighted(weightedPieces, piece => piece.weight).definition,
      color: rng.nextInt(7),
    })));
    if (best?.path.order.length === pieceCount && (!sampleForClear || best.path.clearsLine)) break;
  }

  if (best && best.path.order.length < pieceCount) {
    // Replace the least playable slots gradually, preserving weighted pieces whenever possible.
    const original = best;
    const slots = original.tray.map((_, index) => index).filter(index => !original.path.order.includes(index));
    slots.push(...original.path.order.slice().reverse());
    const fallback = [...original.tray];
    for (const index of slots) {
      fallback[index] = { ...fallback[index], definition: SINGLE_CELL };
      evaluate([...fallback]);
      if (best.path.order.length === pieceCount) break;
    }
    // An imminent unavoidable explosion still needs a legal move to resolve it.
    if (best.path.order.length === 0 && fill < 1) {
      const piece = fallback.find(entry => entry.definition === SINGLE_CELL);
      if (piece) best = { tray: [piece, ...best.tray.slice(1)], path: best.path };
    }
  }

  if (!best) throw new Error('No tray candidates generated');
  addGemOverlays(board, best.tray, best.path, neededGemColors, rng);
  return best.tray;
}
