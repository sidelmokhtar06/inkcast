import type { BoardOp } from './format/types';

// Board grid: one fixed 4:5 portrait page for every lesson, so it looks the same on a laptop
// and on a student's phone held upright.
export const BOARD_W = 1000;
export const BOARD_H = 1250;
// Points are stored as integers on (grid × SCALE): half-unit precision without floats.
export const SCALE = 2;
// Eraser radius: 30 grid units, the same on every device, so a replay cuts exactly the same.
export const ERASER_R = 30 * SCALE;

export interface Stroke {
  id: number; // 1, 2, 3… in creation order (pieces left by the eraser get new ids)
  color: number; // palette index, never hex
  width: number; // in grid × SCALE units
  points: number[]; // flat [x0, y0, x1, y1, …], integers in grid × SCALE units
  times: number[]; // ms from the start of the recording, one per point
}

type Action = { kind: 'add'; stroke: Stroke } | { kind: 'erase'; before: Stroke[] };

/** One sheet of paper: its strokes and its own undo history (undo never jumps to another page). */
interface Page {
  strokes: Stroke[];
  undo: Action[];
}

interface Drag {
  r: number;
  points: number[];
  times: number[];
  before: Stroke[]; // the board before this drag: undo puts exactly this back
  changed: boolean;
}

/**
 * The strokes on the board plus undo history. The Studio and playback both use it: replaying the
 * logged ops on an empty Board rebuilds exactly what the teacher saw. Plain TS, no Preact.
 */
export class Board {
  onOp: ((op: BoardOp) => void) | null = null; // the recorder listens here
  private pages: Page[] = [{ strokes: [], undo: [] }];
  private cur = 0; // the page on screen
  private drag: Drag | null = null;
  private listeners = new Set<() => void>();
  private nextId = 1;

  /** Strokes on the page on screen, bottom to top. */
  get strokes(): Stroke[] {
    return this.pages[this.cur]!.strokes;
  }
  set strokes(v: Stroke[]) {
    this.pages[this.cur]!.strokes = v;
  }
  private get undoStack(): Action[] {
    return this.pages[this.cur]!.undo;
  }

  /** Strokes on any page (playback's page strip, tests). */
  strokesOn(page: number): Stroke[] {
    return this.pages[page]?.strokes ?? [];
  }

  /** Go to page n; n = pageCount() adds a new page. Not in the middle of an eraser drag. */
  showPage(n: number): void {
    if (this.drag || n < 0 || n > this.pages.length || n === this.cur) return;
    if (n === this.pages.length) this.pages.push({ strokes: [], undo: [] });
    this.cur = n;
    this.onOp?.({ kind: 'page', n });
    this.emit();
  }

  // Arrow properties so they can be passed straight to useSyncExternalStore.
  readonly page = (): number => this.cur;
  readonly pageCount = (): number => this.pages.length;
  /** A new page only makes sense if the last one has something on it. */
  readonly canAddPage = (): boolean => this.pages[this.pages.length - 1]!.strokes.length > 0;

  addStroke(color: number, width: number, points: number[], times: number[]): void {
    const stroke = { id: this.nextId++, color, width, points, times };
    this.strokes.push(stroke);
    this.undoStack.push({ kind: 'add', stroke });
    this.onOp?.({ kind: 'stroke', color, width, points, times });
    this.emit();
  }

  /** One eraser drag: eraseStart, eraseMove for each new point, eraseEnd when the finger lifts. */
  eraseStart(x: number, y: number, t: number, r = ERASER_R): void {
    this.drag = { r, points: [x, y], times: [t], before: this.strokes, changed: false };
    this.cutAt(x, y);
  }

  eraseMove(x: number, y: number, t: number): void {
    const d = this.drag;
    if (!d) return;
    const px = d.points[d.points.length - 2]!;
    const py = d.points[d.points.length - 1]!;
    if (x === px && y === py) return; // finger didn't move: nothing to cut, nothing to store
    d.points.push(x, y);
    d.times.push(t);
    // Cut every r/2 along the way, so a fast swipe can't jump over a line.
    // (Math.sqrt, not Math.hypot: sqrt is exact on every device, so replays cut identically.)
    const dx = x - px;
    const dy = y - py;
    const steps = Math.ceil(Math.sqrt(dx * dx + dy * dy) / (d.r / 2));
    for (let k = 1; k <= steps; k++) this.cutAt(px + (dx * k) / steps, py + (dy * k) / steps);
  }

  eraseEnd(): void {
    const d = this.drag;
    this.drag = null;
    if (!d?.changed) return; // erased nothing: no undo step, nothing logged
    this.undoStack.push({ kind: 'erase', before: d.before });
    this.onOp?.({ kind: 'erase', r: d.r, points: d.points, times: d.times });
    this.emit();
  }

  undo(): void {
    if (this.drag) return; // not in the middle of an eraser drag
    const action = this.undoStack.pop();
    if (!action) return;
    if (action.kind === 'add') this.strokes = this.strokes.filter((s) => s !== action.stroke);
    else this.strokes = action.before;
    this.onOp?.({ kind: 'undo' });
    this.emit();
  }

  /** Replays one logged op (playback). */
  apply(op: BoardOp): void {
    if (op.kind === 'stroke') return this.addStroke(op.color, op.width, op.points, op.times);
    if (op.kind === 'undo') return this.undo();
    if (op.kind === 'page') return this.showPage(op.n);
    const p = op.points;
    if (p.length === 0) return;
    this.eraseStart(p[0]!, p[1]!, op.times[0]!, op.r);
    for (let i = 2; i < p.length; i += 2) this.eraseMove(p[i]!, p[i + 1]!, op.times[i / 2]!);
    this.eraseEnd();
  }

  /** A copy to show an op that is still in progress, without touching this board. */
  clone(): Board {
    const b = new Board();
    // Its own arrays: adding a stroke to the copy must not touch this board.
    b.pages = this.pages.map((p) => ({ strokes: p.strokes.slice(), undo: [] }));
    b.cur = this.cur;
    b.nextId = this.nextId;
    return b;
  }

  /** Where the eraser is right now (to draw its ring), or null. */
  eraserAt(): { x: number; y: number; r: number } | null {
    const d = this.drag;
    if (!d) return null;
    return { x: d.points[d.points.length - 2]!, y: d.points[d.points.length - 1]!, r: d.r };
  }

  // Arrow properties so they can be passed straight to useSyncExternalStore.
  readonly subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  readonly canUndo = (): boolean => this.undoStack.length > 0;

  private cutAt(cx: number, cy: number): void {
    const d = this.drag!;
    let changed = false;
    const next: Stroke[] = [];
    for (const s of this.strokes) {
      const pieces = splitStroke(s, cx, cy, d.r + s.width / 2); // + half the ink: touching its edge counts
      if (!pieces) {
        next.push(s);
        continue;
      }
      changed = true;
      // The pieces take the stroke's place in the stack, so nothing jumps above or below.
      for (const p of pieces) next.push({ id: this.nextId++, color: s.color, width: s.width, ...p });
    }
    if (!changed) return;
    this.strokes = next; // a new array: `before` keeps the old one intact for undo
    d.changed = true;
    this.emit();
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }
}

type Piece = { points: number[]; times: number[] };

/**
 * Cuts the circle (cx, cy, R) out of a stroke. Returns null if the circle misses it, else the
 * pieces left outside (maybe none). Each segment is cut exactly where it crosses the circle;
 * cut points are rounded to the integer grid and their times are interpolated.
 */
export function splitStroke(s: Stroke, cx: number, cy: number, R: number): Piece[] | null {
  const p = s.points;
  const t = s.times;
  const n = t.length;
  const R2 = R * R;
  const inside = (i: number) => (p[2 * i]! - cx) ** 2 + (p[2 * i + 1]! - cy) ** 2 < R2;

  if (n === 1) return inside(0) ? [] : null;

  const pieces: Piece[] = [];
  let touched = inside(0);
  let cur: Piece | null = touched ? null : { points: [p[0]!, p[1]!], times: [t[0]!] };

  for (let i = 1; i < n; i++) {
    const ax = p[2 * i - 2]!;
    const ay = p[2 * i - 1]!;
    const bx = p[2 * i]!;
    const by = p[2 * i + 1]!;
    // Where does A + u·(B − A) cross the circle? Solve the quadratic a·u² + b·u + c = 0.
    const dx = bx - ax;
    const dy = by - ay;
    const a = dx * dx + dy * dy;
    const b = 2 * (dx * (ax - cx) + dy * (ay - cy));
    const c = (ax - cx) ** 2 + (ay - cy) ** 2 - R2;
    const disc = b * b - 4 * a * c;
    const u1 = a === 0 || disc <= 0 ? Infinity : (-b - Math.sqrt(disc)) / (2 * a);
    const u2 = a === 0 || disc <= 0 ? -Infinity : (-b + Math.sqrt(disc)) / (2 * a);

    // A is not strictly inside (c >= 0) but no piece is open (it sat exactly on the edge): open one.
    if (!cur && c >= 0) cur = { points: [ax, ay], times: [t[i - 1]!] };

    if (u1 >= 1 || u2 <= 0) {
      // This segment stays outside the circle.
      cur?.points.push(bx, by);
      cur?.times.push(t[i]!);
      continue;
    }
    touched = true;
    const at = (u: number): [number, number, number] => [
      Math.round(ax + u * dx),
      Math.round(ay + u * dy),
      Math.round(t[i - 1]! + u * (t[i]! - t[i - 1]!)),
    ];
    if (u1 > 0 && cur) {
      // Enters the circle: the piece so far ends at the edge.
      const [x, y, tt] = at(u1);
      cur.points.push(x, y);
      cur.times.push(tt);
      pieces.push(cur);
      cur = null;
    }
    if (u2 < 1) {
      // Leaves the circle: a new piece starts at the edge.
      const [x, y, tt] = at(u2);
      cur = { points: [x, y, bx, by], times: [tt, t[i]!] };
    }
  }
  if (cur) pieces.push(cur);
  if (!touched) return null;
  // Drop crumbs: pieces that rounding left with no length at all.
  return pieces.filter((pc) => pc.points.some((v, i) => v !== pc.points[i % 2]));
}

export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}
