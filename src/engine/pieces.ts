import type { CellOffset, PieceDefinition, PieceTier } from './types';

export function getBoundingBox(piece: PieceDefinition): { height: number; width: number } {
  let height = 0;
  let width = 0;
  for (const [row, col] of piece.cells) {
    height = Math.max(height, row + 1);
    width = Math.max(width, col + 1);
  }
  return { height, width };
}

export function rotatePiece90(piece: PieceDefinition): PieceDefinition {
  if (piece.cells.length === 0) return piece;
  const bottom = Math.max(...piece.cells.map(([row]) => row));
  const left = Math.min(...piece.cells.map(([, col]) => col));
  // Keep cell order stable so a tray piece's gem overlay rotates with its cell.
  const cells = piece.cells.map(([row, col]): CellOffset => [col - left, bottom - row]);
  return { ...piece, cells };
}

function shape(id: string, tier: PieceTier, weight: number, ...rows: string[]): PieceDefinition {
  const cells: CellOffset[] = [];
  rows.forEach((row, rowIndex) => {
    for (let col = 0; col < row.length; col++) {
      if (row[col] === '#') cells.push([rowIndex, col]);
    }
  });
  return { id, tier, weight, cells };
}

function orientations(piece: PieceDefinition, count: number): PieceDefinition[] {
  const pieces = [piece];
  for (let index = 1; index < count; index++) {
    pieces.push({ ...rotatePiece90(pieces[index - 1]), id: `${piece.id}-${index * 90}` });
  }
  return pieces;
}

export const SINGLE_CELL = shape('1x1', 1, 7, '#');

export const PIECE_CATALOG: readonly PieceDefinition[] = [
  SINGLE_CELL,
  shape('1x2', 1, 9, '##'),
  shape('2x1', 1, 9, '#', '#'),
  shape('1x3', 1, 8, '###'),
  shape('3x1', 1, 8, '#', '#', '#'),
  shape('2x2', 1, 8, '##', '##'),
  ...orientations(shape('l3', 1, 5, '#.', '##'), 4),

  shape('1x4', 2, 8, '####'),
  shape('4x1', 2, 8, '#', '#', '#', '#'),
  shape('2x3', 2, 5, '###', '###'),
  shape('3x2', 2, 5, '##', '##', '##'),
  ...orientations(shape('t4', 2, 5, '###', '.#.'), 4),
  ...orientations(shape('l4', 2, 4, '#.', '#.', '##'), 4),
  ...orientations(shape('j4', 2, 4, '.#', '.#', '##'), 4),
  ...orientations(shape('s4', 2, 3, '.##', '##.'), 2),
  ...orientations(shape('z4', 2, 3, '##.', '.##'), 2),

  shape('1x5', 3, 8, '#####'),
  shape('5x1', 3, 8, '#', '#', '#', '#', '#'),
  shape('3x3', 3, 4, '###', '###', '###'),
  ...orientations(shape('l5', 3, 4, '#..', '#..', '###'), 4),
  ...orientations(shape('diagonal2', 3, 3, '#.', '.#'), 2),
  ...orientations(shape('diagonal3', 3, 3, '#..', '.#.', '..#'), 2),
];
