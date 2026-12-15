import type { Stroke } from './board';
import type { TimedOp } from './recorder';
import { Renderer } from './render';

/** How many of a stroke's points are drawn by time t. `times` is sorted, so binary search. */
export function pointsAt(times: number[], t: number): number {
  let lo = 0;
  let hi = times.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid]! <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** The board at time t: strokes still on it, each cut to the points drawn so far, in layer order. */
export function visibleAt(ops: TimedOp[], t: number): Stroke[] {
  const byId = new Map<number, Stroke>();
  const alive = new Set<number>();
  for (const op of ops) {
    if (op.t > t) break;
    if (op.kind === 'stroke') {
      byId.set(op.stroke.id, op.stroke);
      alive.add(op.stroke.id);
    } else if (op.kind === 'remove') {
      for (const id of op.ids) alive.delete(id);
    } else {
      for (const id of op.ids) alive.add(id);
    }
  }
  return [...alive]
    .sort((a, b) => a - b)
    .map((id) => {
      const s = byId.get(id)!;
      const n = pointsAt(s.times, t);
      if (n === s.times.length) return s;
      return { ...s, points: s.points.slice(0, 2 * n), times: s.times.slice(0, n) };
    });
}

/**
 * Draws the board for a given time. Moving forward only draws the new bits of ink;
 * seeking back, an erase or an undo redraws the whole board.
 */
export class Playback {
  private renderer: Renderer;
  private t = 0;
  private next = 0; // first op not applied yet
  private shown: Stroke[] = []; // what a full redraw draws
  private growing: { s: Stroke; n: number }[] = []; // strokes not fully drawn yet

  constructor(
    private ops: TimedOp[],
    canvas: HTMLCanvasElement,
  ) {
    this.renderer = new Renderer(canvas, () => this.shown);
  }

  resize(): void {
    this.shown = visibleAt(this.ops, this.t);
    this.renderer.resize();
  }

  render(t: number): void {
    if (t < this.t || this.editBefore(t)) return this.full(t);
    while (this.next < this.ops.length && this.ops[this.next]!.t <= t) {
      const op = this.ops[this.next++]!;
      if (op.kind === 'stroke') this.growing.push({ s: op.stroke, n: 0 });
    }
    for (const g of this.growing) {
      const n = pointsAt(g.s.times, t);
      if (n > g.n) this.renderer.drawRange(g.s, g.n, n, n === g.s.times.length);
      g.n = n;
    }
    this.growing = this.growing.filter((g) => g.n < g.s.times.length);
    this.t = t;
  }

  /** True if an erase or undo happens between the last drawn time and t. */
  private editBefore(t: number): boolean {
    for (let i = this.next; i < this.ops.length && this.ops[i]!.t <= t; i++) {
      if (this.ops[i]!.kind !== 'stroke') return true;
    }
    return false;
  }

  private full(t: number): void {
    this.t = t;
    this.shown = visibleAt(this.ops, t);
    this.next = this.ops.findIndex((op) => op.t > t);
    if (this.next === -1) this.next = this.ops.length;
    // Partly drawn strokes (still on the board) keep growing from where the full redraw left them.
    const onBoard = new Set(this.shown.map((s) => s.id));
    this.growing = [];
    for (const op of this.ops.slice(0, this.next)) {
      if (op.kind !== 'stroke' || !onBoard.has(op.stroke.id)) continue;
      const n = pointsAt(op.stroke.times, t);
      if (n < op.stroke.times.length) this.growing.push({ s: op.stroke, n });
    }
    this.renderer.drawAll();
  }

  destroy(): void {
    this.renderer.destroy();
  }
}
