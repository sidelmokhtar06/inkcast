import { Board, type Stroke } from './board';
import type { BoardOp, TimedOp } from './format/types';
import { Renderer } from './render';

/** How many of a path's points are drawn by time t. `times` is sorted, so binary search. */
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

/** When an op is finished: its last point, or at once for undo and page flips. */
export function opEnd(op: TimedOp): number {
  return op.kind === 'undo' || op.kind === 'page' ? op.t : op.times[op.times.length - 1]!;
}

/** The part of an op done by time t: a stroke or eraser path cut to the points made so far. */
export function opUntil(op: TimedOp, t: number): BoardOp {
  if (op.kind === 'undo' || op.kind === 'page') return op;
  const n = pointsAt(op.times, t);
  return { ...op, points: op.points.slice(0, 2 * n), times: op.times.slice(0, n) };
}

/** The board at time t, rebuilt from scratch (used by the tests; Playback does it incrementally). */
export function boardAt(ops: TimedOp[], t: number): Board {
  const b = new Board();
  for (const op of ops) {
    if (op.t > t) break;
    b.apply(opEnd(op) <= t ? op : opUntil(op, t));
  }
  return b;
}

/**
 * Draws the board for a given time. Moving forward only draws the new bits of ink; seeking back,
 * an erase or an undo redraws the whole board.
 */
export class Playback {
  private renderer: Renderer;
  private base = new Board(); // every op finished by time `t`
  private next = 0; // first op not in `base`
  private t = 0;
  private shown: Stroke[] = []; // what a full redraw draws
  private live: { op: TimedOp; drawn: number } | null = null; // stroke being written, drawn bit by bit
  private looking: number | null = null; // a page the student chose to look at, instead of the teacher's
  // An eraser drag in progress, carried forward frame by frame on its own copy of the board, so each
  // frame only erases along the new points (replaying the whole drag every frame stutters on cheap
  // phones). Same calls in the same order as the teacher's board made, so the same result.
  private erasing: { op: TimedOp; next: number; view: Board; done: number } | null = null;

  constructor(
    private ops: TimedOp[],
    canvas: HTMLCanvasElement,
  ) {
    this.renderer = new Renderer(canvas, () => this.shown);
  }

  resize(): void {
    this.renderer.resize();
    this.drawFull(this.t);
  }

  /** The teacher's page at the last rendered time, and how many pages exist by then. */
  page(): number {
    return this.base.page();
  }
  pageCount(): number {
    return this.base.pageCount();
  }

  /** Show another page as it is at the current time (null = follow the teacher again). */
  look(page: number | null): void {
    this.looking = page === null || page === this.base.page() ? null : page;
    this.drawFull(this.t);
  }
  lookingAt(): number | null {
    return this.looking;
  }

  render(t: number): void {
    let full = false;
    if (t < this.t) {
      this.base = new Board();
      this.next = 0;
      this.erasing = null;
      full = true;
    }
    this.t = t;

    // Ops finished by now go into the base board.
    const finished: { op: TimedOp; stroke: Stroke }[] = [];
    while (this.next < this.ops.length && opEnd(this.ops[this.next]!) <= t) {
      const op = this.ops[this.next++]!;
      this.base.apply(op);
      if (op.kind === 'stroke') finished.push({ op, stroke: this.base.strokes[this.base.strokes.length - 1]! });
      else full = true; // an erase, undo or page flip changes what's already drawn
    }
    const cur = this.current();
    if (full || cur?.kind === 'erase' || this.looking !== null) return this.drawFull(t);

    // Only new ink: finish strokes that completed, then extend the one being written.
    for (const { op, stroke } of finished) {
      const from = this.live?.op === op ? this.live.drawn : 0;
      this.renderer.drawRange(stroke, from, stroke.times.length, true);
      if (this.live?.op === op) this.live = null;
    }
    if (cur?.kind === 'stroke') {
      if (this.live?.op !== cur) this.live = { op: cur, drawn: 0 };
      const n = pointsAt(cur.times, t);
      if (n > this.live.drawn) this.renderer.drawRange(cur, this.live.drawn, n, false);
      this.live.drawn = n;
    }
  }

  destroy(): void {
    this.renderer.destroy();
  }

  /** The op in progress at time t (at most one: the teacher only uses one finger at a time). */
  private current(): TimedOp | null {
    const op = this.ops[this.next];
    return op && op.t <= this.t ? op : null;
  }

  private drawFull(t: number): void {
    const cur = this.current();
    let view = this.base;
    if (cur) {
      // Show the op in progress on a copy, so the base board stays "finished ops only".
      if (cur.kind === 'erase') {
        // The drag stays open so the board knows where the eraser is (for its ring).
        const n = pointsAt(cur.times, t);
        let e = this.erasing;
        if (!e || e.op !== cur || e.next !== this.next || n < e.done) {
          const fresh = this.base.clone();
          fresh.eraseStart(cur.points[0]!, cur.points[1]!, cur.times[0]!, cur.r);
          e = this.erasing = { op: cur, next: this.next, view: fresh, done: 1 };
        }
        for (; e.done < n; e.done++) e.view.eraseMove(cur.points[e.done * 2]!, cur.points[e.done * 2 + 1]!, 0);
        view = e.view;
      } else {
        // Show the op in progress on a copy, so the base board stays "finished ops only".
        view = this.base.clone();
        view.apply(opUntil(cur, t));
      }
    }
    if (this.looking !== null && this.looking < view.pageCount()) {
      // Another page: no ink in progress there, so nothing is drawn bit by bit.
      this.shown = view.strokesOn(this.looking);
      this.renderer.setRing(null);
      this.live = null;
    } else {
      this.shown = view.strokes;
      this.renderer.setRing(view.eraserAt());
      this.live = cur?.kind === 'stroke' ? { op: cur, drawn: pointsAt(cur.times, t) } : null;
    }
    this.renderer.drawAll();
  }
}

/** A stroke as a cover needs it: no ids, no times (smaller to keep). */
export type CoverStroke = { color: number; width: number; points: number[] };

/**
 * The lesson's cover for the Library: the page with the most ink at the end of the lesson
 * (counted in points), as it looked when the teacher finished. Ties go to the earlier page.
 */
export function coverOf(ops: readonly TimedOp[]): CoverStroke[] {
  const b = new Board();
  for (const op of ops) b.apply(op);
  let best: CoverStroke[] = [];
  let most = 0;
  for (let p = 0; p < b.pageCount(); p++) {
    const strokes = b.strokesOn(p);
    const ink = strokes.reduce((sum, s) => sum + s.points.length, 0);
    if (ink > most) [best, most] = [strokes, ink];
  }
  return best.map(({ color, width, points }) => ({ color, width, points }));
}
