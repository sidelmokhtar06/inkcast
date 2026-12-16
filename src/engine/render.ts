import { BOARD_H, BOARD_W, SCALE, type Stroke } from './board';

/** Paper theme ink colours (graphite, red, blue, green). Events store the index only. */
export const PALETTE = ['#2B2B2B', '#C8423B', '#2F5DA8', '#2E7D5B'] as const;
/** High contrast on white: the same 4 inks, darker and stronger (each ≥ 7:1 on white). */
export const CONTRAST_PALETTE = ['#000000', '#A1001F', '#0035B3', '#005C26'] as const;
/** High contrast on black: the same 4 inks, light and bright (each ≥ 7:1 on black). */
export const DARK_PALETTE = ['#FFFFFF', '#FF8A80', '#8AB4FF', '#7EE2A0'] as const;

/** paper = the notebook look; contrast = black on white; dark = white on black. */
export type InkTheme = 'paper' | 'contrast' | 'dark';

const INK_THEMES: Record<InkTheme, { palette: readonly string[]; boost: number; ring: string }> = {
  paper: { palette: PALETTE, boost: 1, ring: '#1F2A44' },
  contrast: { palette: CONTRAST_PALETTE, boost: 1.5, ring: '#000000' }, // thicker ink is easier to see
  dark: { palette: DARK_PALETTE, boost: 1.5, ring: '#FFFFFF' },
};

// The theme only remaps colours and widths at draw time, so every lesson, old or new, follows it.
let ink = INK_THEMES.paper;
const renderers = new Set<Renderer>();

/** Switch every board to another look; boards on screen redraw at once. */
export function setInkTheme(theme: InkTheme): void {
  ink = INK_THEMES[theme];
  for (const r of renderers) r.requestRedraw();
}

/** The colour of ink i in the current theme. */
export function inkColor(i: number): string {
  return ink.palette[i] ?? ink.palette[0]!;
}

// Lines never get thinner than this on screen (CSS px), so writing stays readable on small phones.
const MIN_CSS_WIDTH = 1.5;
// The eraser ring is UI, not ink, so it isn't a palette colour: the app's text colour (ink.ring).

type Ink = Pick<Stroke, 'color' | 'width' | 'points'>;
type Ring = { x: number; y: number; r: number } | null;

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
  private ring: Ring = null;

  constructor(
    private canvas: HTMLCanvasElement,
    private getStrokes: () => readonly Ink[], // only colour, width and points are drawn
  ) {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D is not available');
    this.ctx = ctx;
    renderers.add(this);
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

  /** Show (or hide, with null) the eraser ring. Takes effect on the next full redraw. */
  setRing(ring: Ring): void {
    this.ring = ring;
  }

  endLive(): void {
    this.live = null; // the finished stroke is now in the board; its redraw request draws it
  }

  destroy(): void {
    cancelAnimationFrame(this.frame);
    renderers.delete(this);
  }

  private schedule(): void {
    if (!this.frame) this.frame = requestAnimationFrame(this.onFrame);
  }

  private onFrame = () => {
    this.frame = 0;
    if (this.needFull) this.drawAll();
    else if (this.live) this.drawLiveTail(this.live);
  };

  /** Draws points [from, to) of a stroke on top of what is there (playback). */
  drawRange(s: Ink, from: number, to: number, finished: boolean): void {
    this.drawSegments(s.color, s.width, s.points, from, to, finished);
  }

  drawAll(): void {
    this.needFull = false;
    const { ctx, canvas } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const s of this.getStrokes()) this.drawStroke(s.color, s.width, s.points);
    if (this.live) {
      this.live.drawn = 0;
      this.drawLiveTail(this.live);
    }
    if (this.ring) this.drawRing(this.ring);
  }

  /** A thin circle showing how big the eraser is, under the finger. */
  private drawRing({ x, y, r }: NonNullable<Ring>): void {
    const { ctx, k } = this;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.lineWidth = this.minWidth / k;
    ctx.strokeStyle = ink.ring;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();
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

  private drawLiveTail(live: Live): void {
    const n = live.pts.length / 2;
    this.drawSegments(live.color, live.width, live.pts, live.drawn, n, false);
    live.drawn = n;
  }

  /**
   * Draws points [from, to) piece by piece: the same curve pieces as drawStroke, so a stroke
   * drawn bit by bit looks the same as one drawn whole. `finished` adds the last straight piece.
   */
  private drawSegments(color: number, width: number, p: number[], from: number, to: number, finished: boolean): void {
    const ctx = this.setPen(color, width);
    for (let i = from; i < to; i++) {
      if (i === 0) {
        this.dot(p[0]!, p[1]!);
      } else if (i >= 2) {
        ctx.beginPath();
        this.moveToPieceStart(p, i);
        this.quadTo(p, i);
        ctx.stroke();
      }
    }
    if (finished && to >= 2) {
      ctx.beginPath();
      this.moveToPieceStart(p, to);
      ctx.lineTo(p[2 * to - 2]!, p[2 * to - 1]!);
      ctx.stroke();
    }
  }

  /** Piece i starts at the first point (i = 2) or at the midpoint of points i−2 and i−1. */
  private moveToPieceStart(p: number[], i: number): void {
    if (i === 2) this.ctx.moveTo(p[0]!, p[1]!);
    else this.ctx.moveTo((p[2 * i - 4]! + p[2 * i - 2]!) / 2, (p[2 * i - 3]! + p[2 * i - 1]!) / 2);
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
    ctx.lineWidth = Math.max(width * ink.boost, this.minWidth / k);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = ctx.fillStyle = inkColor(color);
    return ctx;
  }
}
