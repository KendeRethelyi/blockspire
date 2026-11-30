import { BOARD_SIZE } from '../engine/types';
import type { Board, BoardCell, MoveResult, Position, TrayPiece } from '../engine/types';
import { translate } from '../i18n/translations';
import type { Language, MessageKey } from '../i18n/translations';
import type { Theme } from '../themes/themes';
import type { Layout } from './geometry';
import { pieceCell, rounded } from './tiles';

interface Particle {
  row: number; col: number; dx: number; dy: number; rotation: number;
  size: number; color: string; start: number; duration: number; sparkle: boolean; link: boolean;
}
interface TileWave extends Position { cell: BoardCell; start: number }
interface Sweep { index: number; vertical: boolean; color: string; start: number }
interface Blast extends Position { start: number }
interface GemTrail extends Position { start: number; color: string; bend: number }
interface Callout { text: string; color: string; row: number; col: number; start: number; size: number }
const HYPE: MessageKey[] = ['good', 'great', 'amazing', 'unbelievable'];

export class Particles {
  private shards: Particle[] = [];
  private waves: TileWave[] = [];
  private sweeps: Sweep[] = [];
  private blasts: Blast[] = [];
  private gems: GemTrail[] = [];
  private labels: Callout[] = [];
  private pops = new Map<number, number>();
  private shaking = { start: -Infinity, strength: 0 };
  private flaring = { start: -Infinity, color: '#ffffff' };

  constructor(private theme: Theme['canvas'], private reduced: boolean) {}

  setReducedMotion(reduced: boolean): void {
    this.reduced = reduced;
    if (reduced) {
      this.shards = [];
      this.waves = [];
      this.gems = [];
    }
  }

  move(result: MoveResult, before: Board, piece: TrayPiece, language: Language, time: number): void {
    const color = this.theme.blocks[piece.color].glow;
    const placed = new Map<number, BoardCell>();
    result.placedCells.forEach((position, index) => {
      const key = position.row * BOARD_SIZE + position.col;
      this.pops.set(key, time);
      placed.set(key, pieceCell(piece, index));
    });
    const { clearedRows, clearedCols, placedCells } = result;
    const lines = clearedRows.length + clearedCols.length;
    for (const { row, col } of result.triggeredBlasters) {
      this.blasts.push({ row, col, start: time });
      this.burst(row, col, time, '#ffe5a4', 22, true);
    }
    for (const { row, col } of result.unlockedCells) {
      this.burst(row, col, time, '#deeeff', 11, true, true);
    }
    for (const position of result.clearedCells) {
      const { row, col } = position;
      const original = before[row][col] ?? placed.get(row * BOARD_SIZE + col);
      if (!original) continue;
      const start = time + 12 * Math.min(clearedRows.includes(row) ? col : 8, clearedCols.includes(col) ? row : 8);
      const special = original.kind !== 'normal';
      const tint = this.specialColor(original);
      if (!this.reduced) this.waves.push({ row, col, cell: original, start });
      if (original.kind === 'gem' && !this.reduced && this.gems.length < 24) {
        this.gems.push({ row, col, start, color: tint, bend: col < BOARD_SIZE / 2 ? 1 : -1 });
      }
      this.burst(row, col, start, tint, special ? 9 : 4, special);
    }
    for (const { row, col } of result.affectedCells) {
      const old = before[row][col];
      const next = result.board[row][col];
      if ((old?.kind === 'ice' || old?.kind === 'crate') && next?.kind === old.kind && next.hp !== old.hp) {
        this.burst(row, col, time, this.specialColor(old), 7, true);
      }
    }
    // A surviving crate can take its first hit from an adjacent cleared cell.
    for (const { row, col } of result.clearedCells) {
      for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const r = row + dr;
        const c = col + dc;
        const old = before[r]?.[c];
        const next = result.board[r]?.[c];
        if (old?.kind === 'crate' && next?.kind === 'crate' && old.hp !== next.hp &&
          !clearedRows.includes(r) && !clearedCols.includes(c)) this.burst(r, c, time, this.theme.crate, 4, true);
      }
    }
    for (const { row, col } of result.explodedBombs) this.burst(row, col, time, this.theme.bomb, 27, true);
    for (const index of clearedRows) this.sweeps.push({ index, vertical: false, color, start: time });
    for (const index of clearedCols) this.sweeps.push({ index, vertical: true, color, start: time });
    if (lines >= 3 || result.allClear || result.explodedBombs.length || result.triggeredBlasters.length) {
      this.shaking = { start: time, strength: result.explodedBombs.length || result.triggeredBlasters.length ? 6 : 3.8 };
      this.flaring = { start: time, color: result.explodedBombs.length ? this.theme.bomb : color };
    }

    const meanRow = placedCells.reduce((sum, cell) => sum + cell.row, 0) / placedCells.length;
    const meanCol = placedCells.reduce((sum, cell) => sum + cell.col, 0) / placedCells.length;
    const num = (value: number) => value.toLocaleString(language);
    const add = (text: string, color: string, row: number, col: number, size: number, delay = 0) =>
      this.labels.push({ text, color, row, col, size, start: time + delay });
    if (lines) {
      add(result.allClear ? translate(language, 'allClear') + ' +500' :
        translate(language, HYPE[Math.min(lines, HYPE.length) - 1]), '#ffffff', 2.25, 3.5, .66);
      add('+' + num(result.scoreDelta), color, 3.25, 3.5, .58);
      if (result.combo >= 2) add(translate(language, 'comboCallout', { n: result.combo }), '#ffe68f', 4.2, 3.5, .45);
      if (result.feverBonus) add(translate(language, 'feverCallout', { n: num(result.feverBonus) }), '#ffbb91', 5, 3.5, .49, 100);
    } else if (placedCells.length) {
      add('+' + num(result.scoreDelta), '#ffffff', Math.max(.8, meanRow), Math.max(.65, Math.min(6.35, meanCol)), .42);
    }
  }

  private specialColor(cell: BoardCell): string {
    switch (cell.kind) {
      case 'gem': return this.theme.gems[cell.gemColor];
      case 'ice': return this.theme.ice;
      case 'crate': return this.theme.crate;
      case 'bomb': return this.theme.bomb;
      case 'stone': return '#343640';
      default: return this.theme.blocks[cell.color].glow;
    }
  }

  private burst(row: number, col: number, start: number, color: string, count: number, sparkle: boolean, link = false): void {
    if (this.reduced) return;
    for (let index = 0; index < count && this.shards.length < 300; index++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = .6 + Math.random() * 2.6;
      this.shards.push({ row, col, dx: Math.cos(angle) * speed, dy: Math.sin(angle) * speed,
        rotation: (Math.random() - .5) * 12, size: .05 + Math.random() * .11, color, start,
        duration: 300 + Math.random() * 380, sparkle, link: link && index % 2 === 0 });
    }
  }

  shake(time: number): { x: number; y: number } {
    const t = (time - this.shaking.start) / 320;
    if (this.reduced || t >= 1) return { x: 0, y: 0 };
    const strength = this.shaking.strength * (1 - t) ** 2;
    return { x: Math.sin(t * 29) * strength, y: Math.cos(t * 39) * strength * .65 };
  }

  scale(row: number, col: number, time: number): number {
    if (this.reduced) return 1;
    const key = row * BOARD_SIZE + col;
    const t = (time - (this.pops.get(key) ?? -Infinity)) / 205;
    if (t >= 1) {
      this.pops.delete(key);
      return 1;
    }
    return 1 - .15 * (1 - t) ** 2 + .25 * Math.sin(Math.PI * t) * (1 - t);
  }

  private drawBlast(ctx: CanvasRenderingContext2D, { board, cellSize: size }: Layout, blast: Blast, time: number): void {
    const t = (time - blast.start) / 380;
    const x = board.x + (blast.col + .5) * size;
    const y = board.y + (blast.row + .5) * size;
    const reach = this.reduced ? BOARD_SIZE * size : BOARD_SIZE * size * (1 - (1 - t) ** 3);
    ctx.save();
    ctx.globalAlpha = (1 - t) ** 1.5;
    ctx.beginPath();
    ctx.rect(board.x, board.y, board.width, board.height);
    ctx.clip();
    ctx.beginPath();
    ctx.moveTo(x - reach, y);
    ctx.lineTo(x + reach, y);
    ctx.moveTo(x, y - reach);
    ctx.lineTo(x, y + reach);
    ctx.strokeStyle = '#ffc85b';
    ctx.lineWidth = size * (.18 + .22 * (1 - t));
    ctx.shadowColor = '#ffb94c';
    ctx.shadowBlur = size * .42;
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.strokeStyle = '#fff9df';
    ctx.lineWidth = size * .095;
    ctx.stroke();
    ctx.restore();
  }

  private drawGem(ctx: CanvasRenderingContext2D, { board, cellSize: size }: Layout, gem: GemTrail, time: number): void {
    const t = (time - gem.start) / 620;
    if (t < 0) return;
    const originX = board.x + (gem.col + .5) * size;
    const originY = board.y + (gem.row + .5) * size;
    const targetX = board.x + board.width / 2;
    ctx.save();
    ctx.shadowColor = gem.color;
    ctx.shadowBlur = size * .22;
    for (let mote = 5; mote >= 0; mote--) {
      const u = t - mote * .045;
      if (u < 0) continue;
      const x = originX + (targetX - originX) * u + gem.bend * size * .8 * Math.sin(Math.PI * u);
      const y = originY * (1 - u ** 1.35);
      const sparkle = mote ? .72 + .28 * Math.sin(time * .025 + mote * 1.4) : 1;
      const radius = size * (.15 - mote * .019) * sparkle;
      ctx.globalAlpha = (1 - mote * .14) * Math.min(1, (1 - t) * 5);
      ctx.fillStyle = mote % 2 || !mote ? gem.color : '#fff';
      ctx.beginPath();
      ctx.moveTo(x, y - radius * 1.4);
      ctx.lineTo(x + radius, y);
      ctx.lineTo(x, y + radius * 1.4);
      ctx.lineTo(x - radius, y);
      ctx.fill();
    }
    ctx.restore();
  }

  draw(ctx: CanvasRenderingContext2D, layout: Layout, time: number,
    drawCell: (tile: BoardCell, x: number, y: number, size: number) => void): boolean {
    const { board, cellSize: size } = layout;
    this.waves = this.waves.filter(wave => time < wave.start + 145);
    this.sweeps = this.sweeps.filter(sweep => time < sweep.start + 300);
    this.blasts = this.blasts.filter(blast => time < blast.start + 380);
    this.gems = this.gems.filter(gem => time < gem.start + 620);
    this.shards = this.shards.filter(particle => time < particle.start + particle.duration);
    this.labels = this.labels.filter(label => time < label.start + 870);
    for (const [key, start] of this.pops) if (time >= start + 205) this.pops.delete(key);
    for (const { row, col, cell, start } of this.waves) {
      const t = Math.max(0, (time - start) / 145);
      const shrink = 1 - .62 * t;
      const offset = (1 - shrink) * size / 2;
      ctx.globalAlpha = (1 - t) ** 1.4;
      drawCell(cell, board.x + col * size + offset, board.y + row * size + offset, size * shrink);
    }
    for (const blast of this.blasts) this.drawBlast(ctx, layout, blast, time);
    ctx.globalAlpha = 1;
    for (const { index, vertical, color, start } of this.sweeps) {
      const t = (time - start) / 300;
      const x = board.x + (vertical ? index * size : 0);
      const y = board.y + (vertical ? 0 : index * size);
      const travel = board.width * t;
      ctx.save();
      ctx.globalAlpha = (1 - t) * .63;
      ctx.fillStyle = color;
      const span = this.reduced ? board.width : Math.max(0, Math.min(travel, board.width * .52));
      const leading = this.reduced ? 0 : travel - span;
      if (vertical) ctx.fillRect(x + size * .18, y + leading, size * .64, span);
      else ctx.fillRect(x + leading, y + size * .18, span, size * .64);
      ctx.restore();
    }

    const flare = (time - this.flaring.start) / 420;
    if (flare < 1) {
      ctx.save();
      ctx.globalAlpha = (.25 * (1 - flare) ** 2);
      rounded(ctx, board.x, board.y, board.width, board.height, 12);
      ctx.fillStyle = this.flaring.color;
      ctx.fill();
      ctx.restore();
    }

    for (const shard of this.shards) {
      const t = (time - shard.start) / shard.duration;
      if (t < 0) continue;
      const x = board.x + (shard.col + .5 + shard.dx * t) * size;
      const y = board.y + (shard.row + .5 + shard.dy * t + t * t * .8) * size;
      const radius = shard.size * size;
      ctx.save();
      ctx.globalAlpha = (1 - t) ** 1.4;
      ctx.translate(x, y);
      ctx.rotate(t * shard.rotation);
      ctx.fillStyle = shard.color;
      if (shard.link) {
        rounded(ctx, -radius * 1.4, -radius * .72, radius * 2.8, radius * 1.44, radius * .65);
        ctx.strokeStyle = shard.color;
        ctx.lineWidth = Math.max(1, radius * .49);
        ctx.stroke();
      } else if (shard.sparkle) {
        ctx.beginPath();
        ctx.moveTo(0, -radius * 1.7);
        ctx.lineTo(radius * .7, 0);
        ctx.lineTo(0, radius * 1.7);
        ctx.lineTo(-radius * .7, 0);
        ctx.fill();
      } else ctx.fillRect(-radius, -radius * .6, radius * 2, radius * 1.2);
      ctx.restore();
    }
    for (const gem of this.gems) this.drawGem(ctx, layout, gem, time);

    for (const label of this.labels) {
      const t = (time - label.start) / 870;
      if (t < 0) continue;
      const x = board.x + (label.col + .5) * size;
      const y = board.y + (label.row + .5 - (this.reduced ? 0 : t * 1.15)) * size;
      ctx.save();
      ctx.globalAlpha = Math.min(1, (1 - t) * 2.5);
      ctx.font = '900 ' + Math.max(12, size * label.size) + 'px system-ui';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#11172e';
      ctx.fillStyle = label.color;
      ctx.strokeText(label.text, x, y, board.width - 10);
      ctx.fillText(label.text, x, y, board.width - 10);
      ctx.restore();
    }
    return Boolean(this.waves.length || this.sweeps.length || this.blasts.length || this.gems.length ||
      this.shards.length || this.labels.length || this.pops.size || flare < 1);
  }
}
