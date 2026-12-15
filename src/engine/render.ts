import { BOARD_H, BOARD_W, SCALE, type Stroke } from './board';

/** Paper theme ink colours (graphite, red, blue, green). Events store the index only. */
export const PALETTE = ['#2B2B2B', '#C8423B', '#2F5DA8', '#2E7D5B'] as const;

// Lines never get thinner than this on screen (CSS px), so writing stays readable on small phones.
const MIN_CSS_WIDTH = 1.5;

interface Live {
  color: number;
  width: number;
  pts: number[];
  drawn: number; // how many points are already on the canvas
}

/** Draws strokes on a canvas. All drawing happens inside requestAnimationFrame. */
export class Renderer {
  private ctx: CanvasRenderingContext2D;
  private k = 1; // canvas pixels per board unit
  private minWidth = MIN_CSS_WIDTH;
  private frame = 0;
  private needFull = false;
  private live: Live | null = null;

  constructor(
    private canvas: HTMLCanvasElement,
    private getStrokes: () => readonly Stroke[],
  ) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available');
    this.ctx = ctx;
  }

  /** Match the bitmap to the on-screen size. DPR is capped at 2: sharper costs cheap phones fill-rate for no visible gain. */
  resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(this.canvas.clientWidth * dpr);
    if (w === 0) return;
    this.canvas.width = w;
    this.canvas.height = Math.round((w * BOARD_H) / BOARD_W);
    this.k = w / (BOARD_W * SCALE);
    this.minWidth = MIN_CSS_WIDTH * dpr;
    this.drawAll(); // resizing clears the canvas, so redraw right away (no blank frame)
  }

  /** Redraw everything on the next frame (after undo, erase, a finished stroke). */
  requestRedraw(): void {
    this.needFull = true;
    this.schedule();
  }

  beginLive(color: number, width: number, x: number, y: number): void {
    this.live = { color, width, pts: [x, y], drawn: 0 };
    this.schedule();
  }

  extendLive(x: number, y: number): void {
    if (!this.live) return;
    this.live.pts.push(x, y);
    this.schedule();
  }

  endLive(): void {
    this.live = null; // the finished stroke is now in the board; its redraw request draws it
  }

  destroy(): void {
    cancelAnimationFrame(this.frame);
  }

  private schedule(): void {
    if (!this.frame) this.frame = requestAnimationFrame(this.onFrame);
  }

  private onFrame = () => {
    this.frame = 0;
    if (this.needFull) this.drawAll();
    else if (this.live) this.drawLiveTail(this.live);
  };

  private drawAll(): void {
    this.needFull = false;
    const { ctx, canvas } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const s of this.getStrokes()) this.drawStroke(s.color, s.width, s.points);
    if (this.live) {
      this.live.drawn = 0;
      this.drawLiveTail(this.live);
    }
  }

  /** A full stroke: a curve through the midpoints between samples (no corners from finger jitter). */
  private drawStroke(color: number, width: number, p: number[]): void {
    const ctx = this.setPen(color, width);
    const n = p.length / 2;
    if (n === 1) return this.dot(p[0]!, p[1]!);
    ctx.beginPath();
    ctx.moveTo(p[0]!, p[1]!);
    for (let i = 2; i < n; i++) this.quadTo(p, i);
    ctx.lineTo(p[2 * n - 2]!, p[2 * n - 1]!);
    ctx.stroke();
  }

  /** Only the new part of the stroke being drawn: same curve pieces as drawStroke, so no jump at the end. */
  private drawLiveTail(live: Live): void {
    const ctx = this.setPen(live.color, live.width);
    const p = live.pts;
    const n = p.length / 2;
    for (let i = live.drawn; i < n; i++) {
      if (i === 0) {
        this.dot(p[0]!, p[1]!);
      } else if (i >= 2) {
        ctx.beginPath();
        if (i === 2) ctx.moveTo(p[0]!, p[1]!);
        else ctx.moveTo((p[2 * i - 4]! + p[2 * i - 2]!) / 2, (p[2 * i - 3]! + p[2 * i - 1]!) / 2);
        this.quadTo(p, i);
        ctx.stroke();
      }
    }
    live.drawn = n;
  }

  /** Curve with control point i−1, ending at the midpoint of points i−1 and i. */
  private quadTo(p: number[], i: number): void {
    const cx = p[2 * i - 2]!;
    const cy = p[2 * i - 1]!;
    this.ctx.quadraticCurveTo(cx, cy, (cx + p[2 * i]!) / 2, (cy + p[2 * i + 1]!) / 2);
  }

  private dot(x: number, y: number): void {
    this.ctx.beginPath();
    this.ctx.arc(x, y, this.ctx.lineWidth / 2, 0, Math.PI * 2);
    this.ctx.fill();
  }

  private setPen(color: number, width: number): CanvasRenderingContext2D {
    const { ctx, k } = this;
    ctx.setTransform(k, 0, 0, k, 0, 0); // draw in board units; the transform scales to pixels
    ctx.lineWidth = Math.max(width, this.minWidth / k);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = ctx.fillStyle = PALETTE[color] ?? PALETTE[0];
    return ctx;
  }
}
