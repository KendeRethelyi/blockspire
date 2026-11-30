import type { BoardCell, TrayPiece } from '../engine/types';
import type { BlockPalette, Theme } from '../themes/themes';

export function rounded(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

export function pieceCell(piece: TrayPiece, index: number): BoardCell {
  const overlay = piece.gemOverlay;
  return overlay?.cellIndex === index
    ? { kind: 'gem', color: piece.color, gemColor: overlay.gemColor }
    : { kind: 'normal', color: piece.color };
}

function line(ctx: CanvasRenderingContext2D, points: readonly number[]): void {
  ctx.beginPath();
  ctx.moveTo(points[0], points[1]);
  for (let i = 2; i < points.length; i += 2) ctx.lineTo(points[i], points[i + 1]);
}

function polygon(ctx: CanvasRenderingContext2D, points: readonly number[], color: string): void {
  line(ctx, points);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function jewel(ctx: CanvasRenderingContext2D, color: string): void {
  ctx.shadowColor = color;
  ctx.shadowBlur = 5;
  polygon(ctx, [50, 19, 77, 42, 64, 69, 50, 80, 34, 69, 23, 42], color);
  ctx.shadowBlur = 0;
  polygon(ctx, [50, 19, 62, 43, 50, 53, 37, 43], '#ffffffa8');
  polygon(ctx, [77, 42, 64, 69, 50, 80, 62, 43], '#14213e70');
  polygon(ctx, [50, 53, 62, 43, 50, 80, 34, 69], '#20264b45');
  polygon(ctx, [29, 39, 33, 29, 37, 39, 46, 43, 37, 47, 33, 56, 29, 47, 20, 43], '#ffffff');
}

function ice(ctx: CanvasRenderingContext2D, accent: string, hp: number): void {
  const frost = ctx.createLinearGradient(15, 8, 85, 88);
  frost.addColorStop(0, '#f1fdff');
  frost.addColorStop(.4, accent);
  frost.addColorStop(1, '#38658b');
  rounded(ctx, 12, 11, 76, 75, 11);
  ctx.fillStyle = frost;
  ctx.fill();
  polygon(ctx, [15, 25, 32, 15, 49, 20, 38, 41, 17, 51], '#ffffff58');
  polygon(ctx, [85, 35, 65, 42, 60, 66, 79, 83, 86, 67], '#def6ff80');
  polygon(ctx, [17, 67, 36, 55, 62, 70, 44, 84, 23, 82], '#e7faff4f');
  ctx.strokeStyle = hp === 1 ? '#22435e' : '#ffffff70';
  ctx.lineWidth = hp === 1 ? 3.1 : 1.5;
  line(ctx, hp === 1 ? [16, 24, 41, 39, 35, 51, 59, 57, 52, 71, 68, 83] : [28, 27, 39, 31, 55, 25, 72, 29]);
  ctx.stroke();
  if (hp === 1) {
    line(ctx, [78, 20, 61, 34, 67, 45, 59, 57, 78, 65]);
    ctx.stroke();
  }
}

function crate(ctx: CanvasRenderingContext2D, accent: string, hp: number): void {
  rounded(ctx, 12, 12, 76, 73, 8);
  ctx.fillStyle = '#4b2d23';
  ctx.fill();
  for (let index = 0; index < 3; index++) {
    const y = 16 + index * 22;
    rounded(ctx, 16, y, 68, 19, 3);
    ctx.fillStyle = accent;
    ctx.fill();
    polygon(ctx, [19, y + 5, 43, y + 4, 67, y + 7, 78, y + 6, 60, y + 10, 36, y + 6], '#fff0c35d');
    polygon(ctx, [19, y + 13, 56, y + 14, 79, y + 11, 74, y + 15, 44, y + 17], '#5d332957');
  }
  polygon(ctx, [18, 70, 72, 15, 83, 24, 29, 82], '#f5cb9788');
  ctx.fillStyle = '#674531';
  for (const x of [23, 77]) for (const y of [23, 73]) {
    ctx.beginPath();
    ctx.arc(x, y, 2.8, 0, Math.PI * 2);
    ctx.fill();
  }
  if (hp === 1) {
    line(ctx, [49, 12, 43, 32, 57, 43, 46, 54, 59, 60, 51, 83]);
    ctx.strokeStyle = '#402622';
    ctx.lineWidth = 3.5;
    ctx.stroke();
    polygon(ctx, [50, 29, 58, 31, 58, 39], '#ffe2a8');
    polygon(ctx, [47, 57, 44, 67, 37, 59], '#ffe2a8');
  }
}

function locked(ctx: CanvasRenderingContext2D): void {
  const steel = ctx.createLinearGradient(0, 29, 0, 66);
  steel.addColorStop(0, '#edf7ff');
  steel.addColorStop(.48, '#9aaec3');
  steel.addColorStop(1, '#53667e');
  ctx.save();
  rounded(ctx, 6, 6, 88, 84, 10);
  ctx.clip();
  ctx.translate(50, 47);
  for (const angle of [Math.PI / 4, -Math.PI / 4]) {
    ctx.save();
    ctx.rotate(angle);
    for (let x = -76; x < 78; x += 21) {
      const side = x % 2 ? -7 : -5;
      rounded(ctx, x, side, 25, 13, 6);
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#22334b';
      ctx.stroke();
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = '#d3e3f1';
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
  rounded(ctx, 29, 40, 42, 32, 7);
  ctx.fillStyle = steel;
  ctx.strokeStyle = '#192a3e';
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.fill();
  ctx.beginPath();
  ctx.arc(50, 39, 12, Math.PI, 0);
  ctx.strokeStyle = '#192a3e';
  ctx.lineWidth = 10;
  ctx.stroke();
  ctx.strokeStyle = '#e6f0fa';
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(50, 53, 4, 0, Math.PI * 2);
  ctx.fillStyle = '#192a3e';
  ctx.fill();
  ctx.fillRect(48, 54, 4, 9);
}

function blaster(ctx: CanvasRenderingContext2D, color: string): void {
  const glow = ctx.createRadialGradient(50, 47, 6, 50, 47, 42);
  glow.addColorStop(0, '#fff');
  glow.addColorStop(.27, '#ffdf79');
  glow.addColorStop(.65, color);
  glow.addColorStop(1, '#fff0');
  rounded(ctx, 7, 6, 86, 82, 10);
  ctx.fillStyle = glow;
  ctx.fill();
  ctx.save();
  ctx.translate(50, 47);
  for (let direction = 0; direction < 4; direction++) {
    const arrow = [-8, -27, 0, -37, 8, -27, 3, -27, 3, -17, -3, -17, -3, -27];
    polygon(ctx, arrow, '#fff9e8');
    ctx.strokeStyle = '#402c4d';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.rotate(Math.PI / 2);
  }
  polygon(ctx, [0, -12, 12, 0, 0, 12, -12, 0], '#fffdf0');
  ctx.restore();
}

function stone(ctx: CanvasRenderingContext2D): void {
  polygon(ctx, [18, 5, 82, 5, 95, 19, 94, 79, 79, 95, 18, 94, 5, 79, 6, 20], '#242631');
  polygon(ctx, [18, 5, 82, 5, 95, 19, 80, 24, 73, 16, 24, 16, 17, 25, 6, 20], '#848797');
  polygon(ctx, [6, 20, 17, 25, 17, 74, 25, 82, 18, 94, 5, 79], '#626674');
  polygon(ctx, [95, 19, 94, 79, 79, 95, 18, 94, 25, 82, 74, 83, 83, 74, 80, 24], '#363946');
  polygon(ctx, [24, 16, 73, 16, 80, 24, 83, 74, 74, 83, 25, 82, 17, 74, 17, 25], '#50535f');
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#333641';
  for (const crack of [[18, 37, 35, 44, 30, 57, 43, 67], [78, 24, 61, 37, 65, 46, 55, 55]]) {
    line(ctx, crack);
    ctx.stroke();
  }
  ctx.fillStyle = '#a9adb253';
  for (const [x, y, width] of [[29, 29, 4], [46, 24, 6], [50, 40, 3], [24, 65, 3], [43, 52, 5], [73, 59, 4], [59, 73, 6]]) {
    ctx.fillRect(x, y, width, 2);
  }
}

function symbol(ctx: CanvasRenderingContext2D, color: number): void {
  ctx.beginPath();
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  switch (color) {
    case 0: ctx.arc(50, 48, 13, 0, Math.PI * 2); break;
    case 1: line(ctx, [50, 34, 65, 60, 35, 60]); ctx.closePath(); break;
    case 2: line(ctx, [50, 32, 65, 48, 50, 64, 35, 48]); ctx.closePath(); break;
    case 3: ctx.rect(37, 35, 26, 26); break;
    case 4: {
      for (let i = 0; i < 10; i++) {
        const angle = i * Math.PI / 5 - Math.PI / 2;
        const radius = i % 2 ? 7 : 15;
        const x = 50 + Math.cos(angle) * radius;
        const y = 48 + Math.sin(angle) * radius;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      break;
    }
    case 5:
      line(ctx, [38, 48, 62, 48]);
      ctx.moveTo(50, 36);
      ctx.lineTo(50, 60);
      break;
    default: line(ctx, [43, 36, 57, 36, 64, 48, 57, 60, 43, 60, 36, 48]); ctx.closePath();
  }
  ctx.strokeStyle = '#0d1537dd';
  ctx.lineWidth = 5.5;
  ctx.stroke();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 2.5;
  ctx.stroke();
}

function paintBlock(ctx: CanvasRenderingContext2D, palette: BlockPalette): void {
  rounded(ctx, 4, 5, 92, 91, 12);
  ctx.shadowColor = '#0008';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 2;
  ctx.fillStyle = palette.dark;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  const fill = ctx.createLinearGradient(12, 5, 70, 92);
  fill.addColorStop(0, palette.light);
  fill.addColorStop(.37, palette.base);
  fill.addColorStop(.78, palette.base);
  fill.addColorStop(1, palette.dark);
  rounded(ctx, 5, 4, 90, 86, 11);
  ctx.fillStyle = fill;
  ctx.fill();

  const sheen = ctx.createLinearGradient(13, 7, 56, 59);
  sheen.addColorStop(0, '#ffffff61');
  sheen.addColorStop(1, '#ffffff00');
  rounded(ctx, 10, 8, 80, 75, 9);
  ctx.fillStyle = sheen;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(10, 49);
  ctx.lineTo(10, 20);
  ctx.quadraticCurveTo(10, 8, 22, 8);
  ctx.lineTo(71, 8);
  ctx.strokeStyle = '#ffffff67';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(21, 86);
  ctx.lineTo(80, 86);
  ctx.quadraticCurveTo(91, 86, 91, 76);
  ctx.strokeStyle = '#11173555';
  ctx.stroke();
}

export class TilePainter {
  private sprites = new Map<string, HTMLCanvasElement>();
  private resolution = 120;

  constructor(private theme: Theme['canvas'], private symbols: boolean) {}

  configure(resolution: number): void {
    const next = Math.max(64, Math.min(768, Math.ceil(resolution)));
    if (next === this.resolution) return;
    this.resolution = next;
    this.sprites.clear();
  }

  draw(ctx: CanvasRenderingContext2D, cell: BoardCell, x: number, y: number, size: number, time: number): void {
    if (size <= 0) return;
    const color = cell.kind === 'stone' ? 0 : cell.color;
    const key = [cell.kind, color, cell.kind === 'gem' ? cell.gemColor :
      cell.kind === 'ice' || cell.kind === 'crate' ? cell.hp : ''].join('-');
    let sprite = this.sprites.get(key);
    if (!sprite) {
      sprite = document.createElement('canvas');
      sprite.width = sprite.height = this.resolution;
      const paint = sprite.getContext('2d')!;
      paint.scale(this.resolution / 100, this.resolution / 100);
      if (cell.kind === 'stone') stone(paint);
      else paintBlock(paint, this.theme.blocks[color]);
      if (cell.kind === 'gem') jewel(paint, this.theme.gems[cell.gemColor]);
      if (cell.kind === 'ice') ice(paint, this.theme.ice, cell.hp);
      if (cell.kind === 'crate') crate(paint, this.theme.crate, cell.hp);
      if (cell.kind === 'locked') locked(paint);
      if (cell.kind === 'blaster') blaster(paint, this.theme.blocks[color].glow);
      if (cell.kind === 'bomb') {
        paint.beginPath();
        paint.arc(49, 52, 32, 0, Math.PI * 2);
        paint.fillStyle = '#20243d';
        paint.fill();
        paint.strokeStyle = this.theme.bomb;
        paint.lineWidth = 3;
        paint.stroke();
        line(paint, [60, 24, 67, 14, 77, 17]);
        paint.lineWidth = 5;
        paint.stroke();
      }
      if (this.symbols && cell.kind === 'normal') symbol(paint, cell.color);
      if (this.symbols && cell.kind === 'gem') {
        paint.save();
        paint.translate(54, 52);
        paint.scale(.54, .54);
        symbol(paint, cell.gemColor);
        paint.restore();
      }
      this.sprites.set(key, sprite);
    }
    ctx.drawImage(sprite, x, y, size, size);
    if (cell.kind === 'blaster' && time) {
      const pulse = .5 + .5 * Math.sin(time * .006);
      ctx.save();
      ctx.globalAlpha *= .23 + .35 * pulse;
      ctx.shadowColor = '#ffdb70';
      ctx.shadowBlur = size * .27;
      ctx.beginPath();
      ctx.arc(x + size * .5, y + size * .47, size * (.085 + .04 * pulse), 0, Math.PI * 2);
      ctx.fillStyle = '#fff7bb';
      ctx.fill();
      ctx.restore();
    }
    if (cell.kind !== 'bomb') return;
    const urgent = cell.timer <= 3;
    const pulse = .5 + .5 * Math.sin(time * (urgent ? .014 : .006));
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size / 100, size / 100);
    if (urgent) {
      ctx.beginPath();
      ctx.arc(49, 52, 33, 0, Math.PI * 2);
      ctx.strokeStyle = this.theme.bomb;
      ctx.lineWidth = 3 + 3 * pulse;
      ctx.shadowBlur = 12 * pulse;
      ctx.shadowColor = this.theme.bomb;
      ctx.stroke();
      ctx.shadowBlur = 0;
    }
    const spark = 5 + 3 * pulse;
    polygon(ctx, [77 - spark, 16, 76, 13, 77, 16 - spark, 80, 13, 77 + spark, 16, 80, 19, 77, 16 + spark, 74, 18], '#ffe2a0');
    ctx.fillStyle = urgent ? '#ffced7' : '#fff7ee';
    ctx.font = '900 37px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(cell.timer), 49, 54);
    ctx.restore();
  }
}
