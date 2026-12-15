// Board grid: one fixed 4:3 shape for every lesson, so a lesson recorded on a laptop
// looks the same on a student's portrait phone. (Moves into format/types.ts with the file format.)
export const BOARD_W = 800;
export const BOARD_H = 600;
// Points are stored as integers on (grid × SCALE): half-unit precision without floats.
export const SCALE = 2;

export interface Stroke {
  id: number; // creation order; lets undo put erased strokes back in their original layer order
  color: number; // palette index, never hex
  width: number; // in grid × SCALE units
  points: number[]; // flat [x0, y0, x1, y1, …], integers in grid × SCALE units
  times: number[]; // ms from the start of the recording, one per point
}

/** What changed on the board, as the recorder logs it. Undo becomes remove/restore. */
export type BoardOp =
  | { kind: 'stroke'; stroke: Stroke }
  | { kind: 'remove'; ids: number[] }
  | { kind: 'restore'; ids: number[] };

type Action = { kind: 'add'; stroke: Stroke } | { kind: 'erase'; removed: Stroke[] };

/** The strokes on the board plus undo history. Plain TS: components only read `canUndo`. */
export class Board {
  strokes: Stroke[] = [];
  onOp: ((op: BoardOp) => void) | null = null; // the recorder listens here
  private undoStack: Action[] = [];
  private erasing: Stroke[] = []; // strokes removed by the current eraser drag (one undo step)
  private listeners = new Set<() => void>();
  private nextId = 1;

  addStroke(color: number, width: number, points: number[], times: number[]): void {
    const stroke = { id: this.nextId++, color, width, points, times };
    this.strokes.push(stroke);
    this.undoStack.push({ kind: 'add', stroke });
    this.onOp?.({ kind: 'stroke', stroke });
    this.emit();
  }

  /** Removes every stroke the eraser circle touches. Call endErase() when the finger lifts. */
  eraseAt(x: number, y: number, radius: number): void {
    const hit = this.strokes.filter((s) => touches(s, x, y, radius));
    if (hit.length === 0) return;
    this.strokes = this.strokes.filter((s) => !hit.includes(s));
    this.erasing.push(...hit);
    this.onOp?.({ kind: 'remove', ids: hit.map((s) => s.id) });
    this.emit();
  }

  endErase(): void {
    if (this.erasing.length === 0) return;
    this.undoStack.push({ kind: 'erase', removed: this.erasing });
    this.erasing = [];
    this.emit();
  }

  undo(): void {
    const action = this.undoStack.pop();
    if (!action) return;
    if (action.kind === 'add') {
      this.strokes = this.strokes.filter((s) => s !== action.stroke);
      this.onOp?.({ kind: 'remove', ids: [action.stroke.id] });
    } else {
      this.strokes = [...this.strokes, ...action.removed].sort((a, b) => a.id - b.id);
      this.onOp?.({ kind: 'restore', ids: action.removed.map((s) => s.id) });
    }
    this.emit();
  }

  // Arrow properties so they can be passed straight to useSyncExternalStore.
  readonly subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  readonly canUndo = (): boolean => this.undoStack.length > 0;

  private emit(): void {
    for (const fn of this.listeners) fn();
  }
}

/** True if the circle (x, y, radius) touches the stroke's line, not just its sampled points. */
export function touches(s: Stroke, x: number, y: number, radius: number): boolean {
  const r = radius + s.width / 2;
  const p = s.points;
  if (p.length === 2) return Math.hypot(p[0]! - x, p[1]! - y) <= r;
  for (let i = 2; i < p.length; i += 2) {
    if (segmentDistance(x, y, p[i - 2]!, p[i - 1]!, p[i]!, p[i + 1]!) <= r) return true;
  }
  return false;
}

function segmentDistance(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  // t = how far along the segment the closest point is (0 = a, 1 = b).
  const t = len2 === 0 ? 0 : clamp(((px - ax) * dx + (py - ay) * dy) / len2, 0, 1);
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}
