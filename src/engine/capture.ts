import { BOARD_H, BOARD_W, SCALE, clamp } from './board';

export interface BoardRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

const MAX_X = BOARD_W * SCALE;
const MAX_Y = BOARD_H * SCALE;

/** Screen position → integer point on the board grid (× SCALE), clamped to the board. */
export function toBoard(clientX: number, clientY: number, rect: BoardRect): [number, number] {
  const x = Math.round(((clientX - rect.left) / rect.width) * MAX_X);
  const y = Math.round(((clientY - rect.top) / rect.height) * MAX_Y);
  return [clamp(x, 0, MAX_X), clamp(y, 0, MAX_Y)];
}

/**
 * Smooths finger jitter as points arrive: each kept point moves only part-way (alpha) toward
 * the new input, and points closer than minDist to the last kept one are dropped (smaller files).
 */
export class StrokeSmoother {
  private sx = 0;
  private sy = 0;
  private lastX = NaN;
  private lastY = NaN;
  private rawX = 0;
  private rawY = 0;
  private started = false;

  constructor(
    private alpha = 0.45,
    private minDist = 1.5 * SCALE,
  ) {}

  push(x: number, y: number): [number, number] | null {
    this.rawX = x;
    this.rawY = y;
    if (!this.started) {
      this.started = true;
      this.sx = x;
      this.sy = y;
      return this.keep(x, y);
    }
    this.sx += (x - this.sx) * this.alpha;
    this.sy += (y - this.sy) * this.alpha;
    const px = Math.round(this.sx);
    const py = Math.round(this.sy);
    if (Math.hypot(px - this.lastX, py - this.lastY) < this.minDist) return null;
    return this.keep(px, py);
  }

  /** Smoothing lags behind the finger, so end the stroke exactly where the finger lifted. */
  finish(): [number, number] | null {
    if (!this.started || (this.rawX === this.lastX && this.rawY === this.lastY)) return null;
    return this.keep(this.rawX, this.rawY);
  }

  private keep(x: number, y: number): [number, number] {
    this.lastX = x;
    this.lastY = y;
    return [x, y];
  }
}

export interface CaptureHandlers {
  down(x: number, y: number): void;
  move(x: number, y: number): void;
  up(): void;
}

/** Wires pointer events (finger, pen, mouse) on `el` to board-grid points. Returns a detach fn. */
export function attachCapture(el: HTMLElement, h: CaptureHandlers): () => void {
  let active: number | null = null; // one pointer at a time: a second finger or a palm is ignored
  let rect: BoardRect = el.getBoundingClientRect();

  const onDown = (e: PointerEvent) => {
    if (active !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
    active = e.pointerId;
    rect = el.getBoundingClientRect(); // read layout once per stroke, not once per point
    el.setPointerCapture(e.pointerId);
    h.down(...toBoard(e.clientX, e.clientY, rect));
  };

  const onMove = (e: PointerEvent) => {
    if (e.pointerId !== active) return;
    // Coalesced events are the extra points sampled between frames: smoother fast curves.
    // Not every browser has them, so fall back to the event itself.
    const batch = typeof e.getCoalescedEvents === 'function' ? e.getCoalescedEvents() : [];
    for (const p of batch.length > 0 ? batch : [e]) h.move(...toBoard(p.clientX, p.clientY, rect));
  };

  const onUp = (e: PointerEvent) => {
    if (e.pointerId !== active) return;
    active = null;
    h.up(); // pointercancel too: keep what was drawn rather than lose it
  };

  el.addEventListener('pointerdown', onDown);
  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerup', onUp);
  el.addEventListener('pointercancel', onUp);
  return () => {
    el.removeEventListener('pointerdown', onDown);
    el.removeEventListener('pointermove', onMove);
    el.removeEventListener('pointerup', onUp);
    el.removeEventListener('pointercancel', onUp);
  };
}
