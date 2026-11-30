import { describe, expect, it } from 'vitest';
import { PIECE_CATALOG } from '../../engine/pieces';
import { canRotate } from '../gameCanvas';
import { closestPlacement, getLayout } from '../geometry';

describe('canvas geometry', () => {
  it('fits the board and three contiguous tray hit zones on short, narrow, and tall canvases', () => {
    for (const [width, height] of [[320, 360], [360, 500], [520, 800], [520, 230]]) {
      const { board, tray, slots, cellSize, trayCellSize } = getLayout(width, height);
      expect(board.width).toBeCloseTo(8 * cellSize);
      expect(board.height).toBeCloseTo(board.width);
      expect(board.x).toBeGreaterThan(0);
      expect(board.y + board.height).toBeLessThan(tray.y);
      expect(tray.y + tray.height).toBeLessThan(height);
      expect(trayCellSize).toBeGreaterThan(0);
      expect(slots).toHaveLength(3);
      expect(slots[0].x + slots[0].width).toBeCloseTo(slots[1].x);
      expect(slots[2].x + slots[2].width).toBeCloseTo(tray.x + tray.width);
    }
  });

  it('picks the nearest valid anchor within the radius and rejects anchors off the board', () => {
    expect(closestPlacement(2.2, 3.52, (r, c) => r === 2 && c === 3)).toEqual({ row: 2, col: 3 });
    expect(closestPlacement(2.2, 3.52, () => true)).toEqual({ row: 2, col: 4 });
    expect(closestPlacement(2.52, 3.52, (r, c) => r === 2 && c === 3)).toBeNull();
    expect(closestPlacement(0, -1, () => true)).toBeNull();
  });

  it('leaves Zen rotation available when a symmetric piece is selected', () => {
    const piece = (id: string) => ({ color: 0, definition: PIECE_CATALOG.find(item => item.id === id)! });
    expect(canRotate(piece('1x1'))).toBe(false);
    expect(canRotate(piece('2x2'))).toBe(false);
    expect(canRotate(piece('3x3'))).toBe(false);
    expect(canRotate(piece('1x2'))).toBe(true);
    expect(canRotate(piece('l3'))).toBe(true);
  });
});
