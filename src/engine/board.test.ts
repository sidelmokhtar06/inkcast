import { describe, expect, it, vi } from 'vitest';
import { Board, ERASER_R, splitStroke, type Stroke } from './board';
import type { BoardOp } from './format/types';

/** A straight line from (x0, y) to (x1, y), a point every 100 units, 10 ms apart. */
function hline(board: Board, x0: number, x1: number, y: number, color = 0): void {
  const points: number[] = [];
  const times: number[] = [];
  for (let x = x0, i = 0; x <= x1; x += 100, i++) {
    points.push(x, y);
    times.push(i * 10);
  }
  board.addStroke(color, 8, points, times);
}

describe('splitStroke', () => {
  const line: Stroke = { id: 1, color: 0, width: 8, points: [0, 0, 1000, 0], times: [0, 1000] };

  it('cuts a hole in the middle: two pieces, ending exactly at the circle', () => {
    const pieces = splitStroke(line, 500, 0, 60)!;
    expect(pieces).toEqual([
      { points: [0, 0, 440, 0], times: [0, 440] }, // time is interpolated at the cut
      { points: [560, 0, 1000, 0], times: [560, 1000] },
    ]);
  });

  it('trims an end: one piece', () => {
    expect(splitStroke(line, 1000, 0, 60)).toEqual([{ points: [0, 0, 940, 0], times: [0, 940] }]);
  });

  it('returns null when the circle misses', () => {
    expect(splitStroke(line, 500, 200, 60)).toBeNull();
  });

  it('removes a dot that is inside', () => {
    expect(splitStroke({ ...line, points: [5, 5], times: [0] }, 0, 0, 60)).toEqual([]);
  });
});

describe('Board', () => {
  it('adds strokes and undoes them', () => {
    const b = new Board();
    hline(b, 0, 500, 0);
    hline(b, 0, 500, 500);
    b.undo();
    expect(b.strokes).toHaveLength(1);
    b.undo();
    expect(b.canUndo()).toBe(false);
  });

  it('erases only what the eraser touches, keeping colour and place in the stack', () => {
    const b = new Board();
    hline(b, 0, 1000, 0, 2);
    hline(b, 0, 1000, 800, 1);
    b.eraseStart(500, 0, 0);
    b.eraseEnd();
    expect(b.strokes.map((s) => [s.id, s.color])).toEqual([
      [3, 2], // the two pieces of stroke 1, still below stroke 2
      [4, 2],
      [2, 1],
    ]);
  });

  it('a fast swipe still cuts a line it jumps over', () => {
    const b = new Board();
    b.addStroke(0, 8, [500, 0, 500, 2000], [0, 10]); // vertical line
    b.eraseStart(0, 1000, 0);
    b.eraseMove(1000, 1000, 10); // one big jump straight across
    b.eraseEnd();
    expect(b.strokes).toHaveLength(2);
  });

  it('one eraser drag is one undo step, and undo puts the exact original back', () => {
    const b = new Board();
    hline(b, 0, 1000, 0);
    hline(b, 0, 1000, 100);
    const before = b.strokes;
    b.eraseStart(500, 0, 0);
    b.eraseMove(500, 100, 10);
    b.eraseEnd();
    expect(b.strokes).toHaveLength(4);
    b.undo();
    expect(b.strokes).toBe(before);
  });

  it('an eraser drag that touches nothing adds no undo step and logs nothing', () => {
    const b = new Board();
    const ops: BoardOp[] = [];
    hline(b, 0, 500, 0);
    b.onOp = (op) => ops.push(op);
    b.eraseStart(900, 2000, 0);
    b.eraseEnd();
    expect(ops).toEqual([]);
    b.undo(); // undoes the stroke, not the empty drag
    expect(b.strokes).toHaveLength(0);
  });

  it('logs strokes, eraser drags and undos', () => {
    const b = new Board();
    const kinds: string[] = [];
    b.onOp = (op) => kinds.push(op.kind);
    hline(b, 0, 1000, 0);
    b.eraseStart(500, 0, 100);
    b.eraseEnd();
    b.undo();
    expect(kinds).toEqual(['stroke', 'erase', 'undo']);
  });

  it('shows where the eraser is during a drag', () => {
    const b = new Board();
    b.eraseStart(10, 20, 0);
    b.eraseMove(30, 40, 5);
    expect(b.eraserAt()).toEqual({ x: 30, y: 40, r: ERASER_R });
    b.eraseEnd();
    expect(b.eraserAt()).toBeNull();
  });

  it('a clone can change without touching the original (playback shows ops in progress on one)', () => {
    const b = new Board();
    hline(b, 0, 1000, 0);
    const copy = b.clone();
    hline(copy, 0, 1000, 500);
    copy.eraseStart(500, 0, 0);
    copy.eraseEnd();
    expect(b.strokes).toHaveLength(1);
    expect(b.strokes[0]!.points).toHaveLength(22);
  });

  it('each page has its own strokes and its own undo', () => {
    const b = new Board();
    hline(b, 0, 1000, 0);
    expect(b.canAddPage()).toBe(true);
    b.showPage(1); // a new page
    expect([b.page(), b.pageCount(), b.strokes.length]).toEqual([1, 2, 0]);
    expect(b.canAddPage()).toBe(false); // the new page is still empty
    expect(b.canUndo()).toBe(false); // undo never reaches back to page 1
    hline(b, 0, 1000, 500);
    b.showPage(0);
    b.eraseStart(500, 500, 0); // the line on page 2 is not here to erase
    b.eraseEnd();
    expect(b.strokesOn(1)).toHaveLength(1);
    b.undo(); // undoes page 1's line
    expect(b.strokes).toHaveLength(0);
    expect(b.strokesOn(1)).toHaveLength(1);
  });

  it('only goes to an existing page or the next new one, and logs each flip', () => {
    const b = new Board();
    const ops: BoardOp[] = [];
    b.onOp = (op) => ops.push(op);
    b.showPage(5);
    b.showPage(-1);
    b.showPage(0); // already there
    b.showPage(1);
    expect(b.pageCount()).toBe(2);
    expect(ops).toEqual([{ kind: 'page', n: 1 }]);
  });

  it('does not flip in the middle of an eraser drag', () => {
    const b = new Board();
    b.eraseStart(0, 0, 0);
    b.showPage(1);
    b.eraseEnd();
    expect(b.pageCount()).toBe(1);
  });

  it('a clone keeps every page', () => {
    const b = new Board();
    hline(b, 0, 1000, 0);
    b.showPage(1);
    const copy = b.clone();
    expect([copy.page(), copy.pageCount(), copy.strokesOn(0).length]).toEqual([1, 2, 1]);
  });

  it('notifies subscribers on change', () => {
    const b = new Board();
    const fn = vi.fn();
    const off = b.subscribe(fn);
    hline(b, 0, 100, 0);
    off();
    b.undo();
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
