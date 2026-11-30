import { canPlacePiece, findAllValidPlacements, hasAnyValidPlacement } from '../engine/board';
import type { GameSession } from '../engine/gameSession';
import { getBoundingBox, rotatePiece90 } from '../engine/pieces';
import { BOARD_SIZE } from '../engine/types';
import type { Board, BoardCell, MovePreview, MoveResult, Position, TrayPiece } from '../engine/types';
import type { Language } from '../i18n/translations';
import type { Theme } from '../themes/themes';
import { closestPlacement, getLayout, MOUSE_LIFT, TOUCH_LIFTS } from './geometry';
import type { Rect, TouchLift } from './geometry';
import { Particles } from './particles';
import { pieceCell, rounded, TilePainter } from './tiles';

interface Interactions {
  pickup: () => void;
  invalid: () => void;
  beforePlace?: () => boolean;
  move: (move: MoveResult, before: Board) => void;
  rotate: (index: number) => boolean;
}
interface Point { x: number; y: number }
interface Drag {
  index: number; piece: TrayPiece; id: number; start: number; from: Point; down: Point;
  pointer: Point; touch: boolean; lift: number; width: number; height: number; moved: boolean;
  snap: Position | null; preview: MovePreview | null;
}
interface Flight { index: number; piece: TrayPiece; from: Point; size: number; start: number }
interface Rotation { index: number; piece: TrayPiece; start: number }
interface Hint extends Position { index: number; piece: TrayPiece }
const RETURN_MS = 160;
const LIFT_MS = 110;
const ROTATE_MS = 185;
const TRAY_POP_MS = 360;
const TRAY_POP_STAGGER_MS = 55;
export const STUCK_TRAY_MS = 480;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const ease = (t: number) => 1 - (1 - Math.max(0, Math.min(t, 1))) ** 3;
const center = (r: Rect): Point => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 });

export function canRotate(piece: TrayPiece | null): boolean {
  if (!piece) return false;
  const original = piece.definition.cells;
  return rotatePiece90(piece.definition).cells.some(([row, col]) =>
    !original.some(([r, c]) => row === r && col === c));
}

export class GameCanvas {
  private ctx: CanvasRenderingContext2D;
  private readonly motion = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly painter: TilePainter;
  private readonly particles: Particles;
  private readonly resize: ResizeObserver;
  private dprQuery?: MediaQueryList;
  private layout = getLayout(0, 0);
  private width = 0;
  private height = 0;
  private pixelRatio = 0;
  private frame = 0;
  private enabled = true;
  private rotateTarget = false;
  private drag?: Drag;
  private flight?: Flight;
  private rotation?: Rotation;
  private placeable: boolean[] = [];
  private rotatable: boolean[] = [];
  private hasBombs = false;
  private hasBlasters = false;
  private tray?: GameSession['state']['tray'];
  private trayPop = -Infinity;
  private stuckTray = -Infinity;
  private hint?: Hint;
  private tutorialHint = false;
  private touchLift: TouchLift = 'normal';
  private grid?: HTMLCanvasElement;

  constructor(
    private canvas: HTMLCanvasElement, private session: GameSession, private theme: Theme,
    private language: Language, symbols: boolean, private actions: Interactions,
  ) {
    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) throw new Error('Canvas 2D is unavailable');
    this.ctx = ctx;
    this.painter = new TilePainter(theme.canvas, symbols);
    this.particles = new Particles(theme.canvas, this.motion.matches);
    this.motion.addEventListener('change', this.updateMotion);
    this.resize = new ResizeObserver(this.measure);
    this.resize.observe(canvas);
    this.watchPixelRatio();
    canvas.addEventListener('pointerdown', this.down);
    canvas.addEventListener('pointermove', this.move);
    canvas.addEventListener('pointerup', this.up);
    canvas.addEventListener('pointercancel', this.cancel);
    canvas.addEventListener('lostpointercapture', this.cancel);
    this.measure();
    this.sync();
  }

  destroy(): void {
    this.cancelDrag();
    this.canvas.removeEventListener('pointerdown', this.down);
    this.canvas.removeEventListener('pointermove', this.move);
    this.canvas.removeEventListener('pointerup', this.up);
    this.canvas.removeEventListener('pointercancel', this.cancel);
    this.canvas.removeEventListener('lostpointercapture', this.cancel);
    this.resize.disconnect();
    this.dprQuery?.removeEventListener('change', this.watchPixelRatio);
    this.motion.removeEventListener('change', this.updateMotion);
    cancelAnimationFrame(this.frame);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.cancelDrag();
    this.invalidate();
  }

  setRotateTarget(enabled: boolean): void {
    this.rotateTarget = enabled;
    if (enabled) this.cancelDrag();
    this.invalidate();
  }

  setTouchLift(lift: TouchLift): void {
    this.touchLift = lift;
    const drag = this.drag;
    if (drag?.touch) {
      drag.lift = TOUCH_LIFTS[lift];
      if (drag.moved) this.findSnap(drag);
      this.invalidate();
    }
  }

  setTutorialHint(enabled: boolean): void {
    this.tutorialHint = enabled;
    this.updateHint();
    this.invalidate();
  }

  showStuckTray(): void {
    this.stuckTray = this.motion.matches ? -Infinity : performance.now();
    this.invalidate();
  }

  sync(redealt = false): void {
    const { board, tray, status } = this.session.state;
    if (redealt || tray !== this.tray) this.trayPop = this.motion.matches ? -Infinity : performance.now();
    this.tray = tray;
    if (status === 'playing') this.stuckTray = -Infinity;
    this.placeable = tray.map(piece => !!piece && hasAnyValidPlacement(board, piece));
    this.rotatable = tray.map(canRotate);
    this.hasBombs = board.some(row => row.some(cell => cell?.kind === 'bomb'));
    this.hasBlasters = board.some(row => row.some(cell => cell?.kind === 'blaster'));
    this.updateHint();
    this.invalidate();
  }

  private updateMotion = (): void => {
    this.particles.setReducedMotion(this.motion.matches);
    if (this.motion.matches) {
      this.trayPop = this.stuckTray = -Infinity;
      this.flight = this.rotation = undefined;
    }
    this.invalidate();
  };

  private updateHint(): void {
    this.hint = undefined;
    const { board, tray, moves, status } = this.session.state;
    if (!this.tutorialHint || moves !== 0 || status !== 'playing') return;
    const index = this.placeable.indexOf(true);
    const piece = tray[index];
    if (!piece) return;
    const { width, height } = getBoundingBox(piece.definition);
    let nearest = Infinity;
    for (const { row, col } of findAllValidPlacements(board, piece)) {
      const distance = (row + height / 2 - 5) ** 2 + (col + width / 2 - 4) ** 2;
      if (distance < nearest) {
        nearest = distance;
        this.hint = { index, piece, row, col };
      }
    }
  }

  getGeometry() {
    this.measure();
    const viewport = this.canvas.getBoundingClientRect();
    const { board, tray, slots, cellSize, trayCellSize } = this.layout;
    const toViewport = ({ x, y, width, height }: Rect) => ({
      x: x + viewport.left, y: y + viewport.top, width, height,
    });
    return {
      board: toViewport(board), tray: toViewport(tray), traySlots: slots.map(toViewport), cellSize, trayCellSize,
      mouseLift: MOUSE_LIFT * cellSize, touchLift: TOUCH_LIFTS[this.touchLift] * cellSize,
      boardCells: Array.from({ length: BOARD_SIZE }, (_, row) =>
        Array.from({ length: BOARD_SIZE }, (_, col) => toViewport({
          x: board.x + col * cellSize, y: board.y + row * cellSize, width: cellSize, height: cellSize,
        }))),
    };
  }

  private watchPixelRatio = (): void => {
    this.dprQuery?.removeEventListener('change', this.watchPixelRatio);
    this.dprQuery = matchMedia('(resolution: ' + (window.devicePixelRatio || 1) + 'dppx)');
    this.dprQuery.addEventListener('change', this.watchPixelRatio);
    this.measure();
  };

  private measure = (): void => {
    const { width, height } = this.canvas.getBoundingClientRect();
    const ratio = window.devicePixelRatio || 1;
    if (!width || !height || (width === this.width && height === this.height && ratio === this.pixelRatio)) return;
    this.width = width;
    this.height = height;
    this.pixelRatio = ratio;
    this.canvas.width = Math.round(width * ratio);
    this.canvas.height = Math.round(height * ratio);
    this.layout = getLayout(width, height);
    this.painter.configure(this.layout.cellSize * ratio);
    this.grid = undefined;
    if (this.drag) this.findSnap(this.drag);
    this.invalidate();
  };

  private local(event: PointerEvent): Point {
    const bounds = this.canvas.getBoundingClientRect();
    return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
  }

  private down = (event: PointerEvent): void => {
    if (!this.enabled || this.drag || event.button !== 0 || this.layout.cellSize <= 0) return;
    const point = this.local(event);
    const index = this.layout.slots.findIndex(slot => point.x >= slot.x && point.x < slot.x + slot.width &&
      point.y >= slot.y && point.y < slot.y + slot.height);
    const piece = this.session.state.tray[index];
    if (!piece) return;
    event.preventDefault();
    if (this.rotateTarget) {
      if (this.actions.rotate(index)) {
        this.rotation = { index, piece, start: performance.now() };
        this.sync();
      }
      return;
    }
    if (this.session.state.status !== 'playing') return;
    try { this.canvas.setPointerCapture(event.pointerId); } catch { return; }
    const { width, height } = getBoundingBox(piece.definition);
    this.canvas.style.cursor = 'grabbing';
    this.flight = undefined;
    this.rotation = undefined;
    const touch = event.pointerType === 'touch';
    this.drag = {
      index, piece, id: event.pointerId, start: performance.now(), from: center(this.layout.slots[index]),
      down: point, pointer: point, touch, lift: touch ? TOUCH_LIFTS[this.touchLift] : MOUSE_LIFT,
      width, height, moved: false, snap: null, preview: null,
    };
    this.actions.pickup();
    this.invalidate();
  };

  private track(drag: Drag, event: PointerEvent): void {
    drag.pointer = this.local(event);
    if (Math.hypot(drag.pointer.x - drag.down.x, drag.pointer.y - drag.down.y) >= 5) drag.moved = true;
    if (drag.moved) this.findSnap(drag);
  }

  private findSnap(drag: Drag): void {
    const { board, cellSize } = this.layout;
    if (cellSize <= 0) return;
    const col = (drag.pointer.x - board.x) / cellSize - drag.width / 2;
    const row = (drag.pointer.y - board.y) / cellSize - drag.height / 2 - drag.lift;
    const snap = closestPlacement(row, col, (r, c) => canPlacePiece(this.session.state.board, drag.piece, r, c));
    if (drag.snap?.row === snap?.row && drag.snap?.col === snap?.col) return;
    drag.snap = snap;
    drag.preview = snap ? this.session.previewMove(drag.index, snap.row, snap.col) : null;
  }

  private move = (event: PointerEvent): void => {
    const drag = this.drag;
    if (drag?.id !== event.pointerId) return;
    this.track(drag, event);
    this.invalidate();
  };

  private up = (event: PointerEvent): void => {
    const drag = this.drag;
    if (drag?.id !== event.pointerId) return;
    this.track(drag, event);
    const { snap, moved, index, piece } = drag;
    if (snap && moved) {
      if (this.actions.beforePlace?.() === false) return;
      const before = this.session.state.board;
      const result = this.session.placePiece(index, snap.row, snap.col);
      if (result.valid) {
        this.cancelDrag();
        this.particles.move(result, before, piece, this.language, performance.now());
        this.sync();
        this.actions.move(result, before);
        return;
      }
    }
    this.returnToTray(drag);
    if (moved) this.actions.invalid();
  };

  private cancel = (event: PointerEvent): void => {
    if (this.drag?.id === event.pointerId) this.returnToTray(this.drag);
  };

  private dragPose(drag: Drag, time: number): { point: Point; size: number } {
    const progress = this.motion.matches ? 1 : ease((time - drag.start) / LIFT_MS);
    const traySize = this.pieceScale(drag.piece, drag.index);
    return {
      point: {
        x: lerp(drag.from.x, drag.pointer.x, progress),
        y: lerp(drag.from.y, drag.pointer.y - this.layout.cellSize * drag.lift, progress),
      },
      size: lerp(traySize, this.layout.cellSize, progress),
    };
  }

  private returnToTray(drag: Drag): void {
    if (!this.motion.matches) {
      const start = performance.now();
      const pose = this.dragPose(drag, start);
      this.flight = { index: drag.index, piece: drag.piece, from: pose.point, size: pose.size, start };
    }
    this.cancelDrag();
    this.invalidate();
  }

  private cancelDrag(): void {
    if (!this.drag) return;
    const { id } = this.drag;
    this.drag = undefined;
    this.canvas.style.cursor = '';
    if (this.canvas.hasPointerCapture(id)) this.canvas.releasePointerCapture(id);
  }

  private invalidate(): void {
    if (!this.frame) this.frame = requestAnimationFrame(this.render);
  }

  private pieceScale(piece: TrayPiece, index: number): number {
    const slot = this.layout.slots[index];
    const { width, height } = getBoundingBox(piece.definition);
    return Math.max(0, Math.min(this.layout.trayCellSize, (slot.width - 14) / width, (slot.height - 18) / height));
  }

  private drawPiece(piece: TrayPiece, point: Point, size: number, time: number, angle = 0): void {
    const { ctx } = this;
    const { width, height } = getBoundingBox(piece.definition);
    ctx.save();
    ctx.translate(point.x, point.y);
    if (angle) ctx.rotate(angle);
    piece.definition.cells.forEach(([row, col], index) => {
      this.painter.draw(ctx, pieceCell(piece, index), (col - width / 2) * size, (row - height / 2) * size, size, time);
    });
    ctx.restore();
  }

  private drawGrid(): void {
    if (!this.grid) {
      const cache = document.createElement('canvas');
      cache.width = this.canvas.width;
      cache.height = this.canvas.height;
      const ctx = cache.getContext('2d')!;
      ctx.scale(cache.width / this.width, cache.height / this.height);
      const { board, cellSize } = this.layout;
      const { canvas: theme } = this.theme;
      rounded(ctx, board.x - 4, board.y - 4, board.width + 8, board.height + 8, 15);
      ctx.fillStyle = theme.board;
      ctx.fill();
      ctx.strokeStyle = theme.bevel;
      ctx.stroke();
      const inset = Math.max(1, cellSize * .044);
      const side = cellSize - 2 * inset;
      for (let row = 0; row < BOARD_SIZE; row++) {
        for (let col = 0; col < BOARD_SIZE; col++) {
          const x = board.x + col * cellSize + inset;
          const y = board.y + row * cellSize + inset;
          rounded(ctx, x, y, side, side, side * .14);
          ctx.fillStyle = theme.empty;
          ctx.fill();
          ctx.strokeStyle = theme.bevel;
          ctx.lineWidth = .85;
          ctx.stroke();
        }
      }
      this.grid = cache;
    }
    this.ctx.drawImage(this.grid, 0, 0, this.width, this.height);
  }

  private drawPreview(drag: Drag, time: number): void {
    if (!drag.snap || !drag.preview?.valid) return;
    const { board, cellSize } = this.layout;
    const { ctx } = this;
    const pulse = this.motion.matches ? .24 : .19 + .09 * (1 + Math.sin(time * .011));
    const color = this.theme.canvas.blocks[drag.piece.color].glow;
    ctx.save();
    ctx.globalAlpha = pulse;
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = 7;
    for (const { row, col } of drag.preview.affectedCells) {
      rounded(ctx, board.x + col * cellSize + 1, board.y + row * cellSize + 1, cellSize - 2, cellSize - 2, cellSize * .13);
      ctx.fill();
    }
    ctx.shadowBlur = 0;
    ctx.globalAlpha = .48;
    const x = board.x + (drag.snap.col + drag.width / 2) * cellSize;
    const y = board.y + (drag.snap.row + drag.height / 2) * cellSize;
    this.drawPiece(drag.piece, { x, y }, cellSize, time);
    ctx.restore();
  }

  private drawHint(hint: Hint, time: number): void {
    const { ctx, layout } = this;
    const { board, slots, cellSize: size } = layout;
    const slot = slots[hint.index];
    const origin = { x: slot.x + slot.width / 2, y: slot.y + slot.height * .17 };
    const { width, height } = getBoundingBox(hint.piece.definition);
    const x = board.x + (hint.col + width / 2) * size;
    const y = board.y + (hint.row + height / 2) * size;
    const controlY = origin.y - (origin.y - y) * .66;
    const tint = this.theme.canvas.blocks[hint.piece.color].glow;
    ctx.save();
    ctx.strokeStyle = tint;
    ctx.lineWidth = Math.max(1.5, size * .044);
    ctx.globalAlpha = .38;
    ctx.setLineDash([size * .11, size * .12]);
    ctx.lineDashOffset = this.motion.matches ? 0 : -time * .02;
    ctx.beginPath();
    ctx.moveTo(origin.x, origin.y);
    ctx.quadraticCurveTo(origin.x, controlY, x, y);
    ctx.stroke();
    ctx.setLineDash([]);
    const opacity = this.motion.matches ? .7 : .62 + .18 * Math.sin(time * .004);
    ctx.fillStyle = tint;
    for (const [row, col] of hint.piece.definition.cells) {
      rounded(ctx, board.x + (hint.col + col + .11) * size, board.y + (hint.row + row + .11) * size,
        size * .78, size * .78, size * .13);
      ctx.globalAlpha = opacity * .17;
      ctx.fill();
      ctx.globalAlpha = opacity;
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawTray(time: number): void {
    const { ctx, layout, session } = this;
    const { slots } = layout;
    this.session.state.tray.forEach((piece, index) => {
      const slot = slots[index];
      const position = center(slot);
      const selected = this.rotateTarget && this.rotatable[index];
      rounded(ctx, slot.x + 3, slot.y, slot.width - 6, slot.height, 13);
      ctx.fillStyle = this.theme.ui.surface;
      ctx.fill();
      ctx.strokeStyle = selected ? this.theme.canvas.gridGlow : this.theme.ui.border;
      ctx.lineWidth = selected ? 1.8 : 1;
      ctx.stroke();
      if (!piece || this.drag?.index === index || this.flight?.index === index) return;
      const rotation = this.rotation?.index === index ? this.rotation : undefined;
      const size = this.pieceScale(piece, index);
      ctx.globalAlpha = (this.rotateTarget && !selected) || (!selected && !this.placeable[index]) ? .34 : 1;
      if (rotation) {
        const progress = this.motion.matches ? 1 : ease((time - rotation.start) / ROTATE_MS);
        const fitted = lerp(this.pieceScale(rotation.piece, index), size, progress);
        this.drawPiece(rotation.piece, position, fitted * (1 - .16 * Math.sin(Math.PI * progress)), time, progress * Math.PI / 2);
      } else {
        const pop = Math.max(0, Math.min(1, (time - this.trayPop - index * TRAY_POP_STAGGER_MS) / TRAY_POP_MS));
        const scale = 1 + 2.45 * (pop - 1) ** 3 + 1.45 * (pop - 1) ** 2;
        const shudder = (time - this.stuckTray) / STUCK_TRAY_MS;
        if (!this.placeable[index] && shudder < 1) {
          const strength = (1 - shudder) ** 1.5;
          position.x += Math.sin(shudder * 37 + index * 1.8) * size * .17 * strength;
          ctx.globalAlpha = .34 + .48 * strength;
        }
        this.drawPiece(piece, position, size * scale, time);
      }
      ctx.globalAlpha = 1;
      if (selected && session.state.mode === 'zen') {
        ctx.fillStyle = this.theme.ui.accent;
        ctx.font = '700 15px system-ui';
        ctx.textAlign = 'right';
        ctx.fillText('↻', slot.x + slot.width - 12, slot.y + 19);
      }
    });
  }

  private render = (time: number): void => {
    this.frame = 0;
    const { ctx, layout, theme } = this;
    const { board, cellSize, slots } = layout;
    if (cellSize < 3) return;
    ctx.setTransform(this.canvas.width / this.width, 0, 0, this.canvas.height / this.height, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
    const shake = this.particles.shake(time);
    ctx.save();
    ctx.translate(shake.x, shake.y);
    this.drawGrid();
    if (this.session.state.combo >= 2) {
      const aura = this.motion.matches ? 0 : (1 + Math.sin(time * .005)) * .11;
      ctx.save();
      ctx.globalAlpha = Math.min(.83, .28 + this.session.state.combo * .065 + aura);
      ctx.strokeStyle = theme.canvas.gridGlow;
      ctx.shadowColor = theme.canvas.gridGlow;
      ctx.shadowBlur = 12;
      ctx.lineWidth = 2;
      rounded(ctx, board.x - 3.5, board.y - 3.5, board.width + 7, board.height + 7, 14);
      ctx.stroke();
      ctx.restore();
    }
    const draw = (cell: BoardCell, x: number, y: number, size: number) =>
      this.painter.draw(ctx, cell, x, y, size, this.motion.matches ? 0 : time);
    this.session.state.board.forEach((row, r) => row.forEach((cell, c) => {
      if (!cell) return;
      const scale = this.particles.scale(r, c, time);
      const inset = (1 - scale) * cellSize / 2;
      draw(cell, board.x + c * cellSize + inset, board.y + r * cellSize + inset, cellSize * scale);
    }));
    if (this.drag) this.drawPreview(this.drag, time);
    const animated = this.particles.draw(ctx, layout, time, draw);
    ctx.restore();
    if (this.flight && time - this.flight.start >= RETURN_MS) this.flight = undefined;
    if (this.rotation && (this.motion.matches || time - this.rotation.start >= ROTATE_MS)) this.rotation = undefined;
    this.drawTray(time);
    if (this.hint && this.enabled && !this.drag && !this.flight && !this.rotateTarget) this.drawHint(this.hint, time);
    if (this.drag) {
      const { point, size } = this.dragPose(this.drag, time);
      this.drawPiece(this.drag.piece, point, size, time);
    }
    if (this.flight) {
      const { index, piece, from, size, start } = this.flight;
      const target = center(slots[index]);
      const t = ease((time - start) / RETURN_MS);
      this.drawPiece(piece, { x: lerp(from.x, target.x, t), y: lerp(from.y, target.y, t) },
        lerp(size, this.pieceScale(piece, index), t), time);
    }
    if (animated || this.drag || this.flight || this.rotation || time - this.stuckTray < STUCK_TRAY_MS ||
      time - this.trayPop < TRAY_POP_MS + 2 * TRAY_POP_STAGGER_MS ||
      (!this.motion.matches && this.enabled && (this.hint || this.hasBombs || this.hasBlasters || this.session.state.combo >= 2))) {
      this.invalidate();
    }
  };
}
