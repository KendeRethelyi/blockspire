import { BOARD_SIZE } from '../engine/types';
import type { Position } from '../engine/types';

export interface Rect { x: number; y: number; width: number; height: number }
export interface Layout { board: Rect; tray: Rect; slots: Rect[]; cellSize: number; trayCellSize: number }

export const TOUCH_LIFTS = { low: 1.35, normal: 1.8, high: 2.3 } as const;
export type TouchLift = keyof typeof TOUCH_LIFTS;
export const TOUCH_LIFT = TOUCH_LIFTS.normal;
export const MOUSE_LIFT = .18;

export function getLayout(width: number, height: number): Layout {
  const padding = Math.min(15, width * .029);
  const trayHeight = Math.max(44, Math.min(116, height * .235, width * .25));
  const gap = Math.min(16, height * .033);
  const size = Math.max(0, Math.min(width - 2 * padding, height - trayHeight - gap - 2 * padding));
  const x = (width - size) / 2;
  const y = Math.max(0, (height - size - trayHeight - gap) / 2);
  const board = { x, y, width: size, height: size };
  const tray = { x, y: y + size + gap, width: size, height: trayHeight };
  const slots = Array.from({ length: 3 }, (_, index) => ({
    x: x + size * index / 3, y: tray.y, width: size / 3, height: trayHeight,
  }));
  return { board, tray, slots, cellSize: size / BOARD_SIZE, trayCellSize: size / BOARD_SIZE * .59 };
}

export function closestPlacement(row: number, col: number, valid: (row: number, col: number) => boolean): Position | null {
  const centerRow = Math.round(row);
  const centerCol = Math.round(col);
  let nearest: Position | null = null;
  let bestDistance = .65 ** 2;
  for (let r = centerRow - 1; r <= centerRow + 1; r++) {
    for (let c = centerCol - 1; c <= centerCol + 1; c++) {
      if (r < 0 || c < 0 || r >= BOARD_SIZE || c >= BOARD_SIZE) continue;
      const distance = (r - row) ** 2 + (c - col) ** 2;
      if (distance <= bestDistance && valid(r, c)) {
        nearest = { row: r, col: c };
        bestDistance = distance;
      }
    }
  }
  return nearest;
}
