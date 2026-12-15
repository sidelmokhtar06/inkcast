import { describe, expect, it, vi } from 'vitest';
import { Board, touches } from './board';

describe('Board', () => {
  it('adds strokes and undoes them', () => {
    const b = new Board();
    b.addStroke(0, 8, [0, 0, 10, 10], [0, 0]);
    b.addStroke(1, 8, [50, 50, 60, 60], [0, 0]);
    expect(b.strokes).toHaveLength(2);
    b.undo();
    expect(b.strokes.map((s) => s.color)).toEqual([0]);
    expect(b.canUndo()).toBe(true);
    b.undo();
    expect(b.canUndo()).toBe(false);
  });

  it('erases only touched strokes, and undo puts them back in their original order', () => {
    const b = new Board();
    b.addStroke(0, 8, [0, 0, 100, 0], [0, 0]);
    b.addStroke(1, 8, [0, 500, 100, 500], [0, 0]);
    b.addStroke(2, 8, [0, 1000, 100, 1000], [0, 0]);
    b.eraseAt(50, 500, 10);
    b.endErase();
    expect(b.strokes.map((s) => s.color)).toEqual([0, 2]);
    b.undo();
    expect(b.strokes.map((s) => s.color)).toEqual([0, 1, 2]);
  });

  it('treats one eraser drag as one undo step', () => {
    const b = new Board();
    b.addStroke(0, 8, [0, 0, 100, 0], [0, 0]);
    b.addStroke(1, 8, [0, 100, 100, 100], [0, 0]);
    b.eraseAt(50, 0, 10);
    b.eraseAt(50, 100, 10);
    b.endErase();
    expect(b.strokes).toHaveLength(0);
    b.undo();
    expect(b.strokes).toHaveLength(2);
  });

  it('notifies subscribers on change', () => {
    const b = new Board();
    const fn = vi.fn();
    const off = b.subscribe(fn);
    b.addStroke(0, 8, [0, 0], [0]);
    off();
    b.undo();
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe('Board ops (what the recorder logs)', () => {
  it('reports strokes, erases and undos as stroke / remove / restore', () => {
    const b = new Board();
    const ops: string[] = [];
    b.onOp = (op) => ops.push(op.kind === 'stroke' ? `stroke ${op.stroke.id}` : `${op.kind} ${op.ids.join(',')}`);
    b.addStroke(0, 8, [0, 0, 100, 0], [0, 10]);
    b.eraseAt(50, 0, 10);
    b.endErase();
    b.undo(); // brings the erased stroke back
    b.undo(); // removes the stroke
    expect(ops).toEqual(['stroke 1', 'remove 1', 'restore 1', 'remove 1']);
  });
});

describe('touches', () => {
  const s = { id: 1, color: 0, width: 8, points: [0, 0, 1000, 0], times: [0, 0] };

  it('hits the line between two far-apart points', () => {
    expect(touches(s, 500, 5, 4)).toBe(true);
  });

  it('misses when the eraser is clear of the line', () => {
    expect(touches(s, 500, 50, 4)).toBe(false);
  });

  it('hits a single-point stroke (a dot)', () => {
    expect(touches({ ...s, points: [10, 10], times: [0] }, 12, 12, 2)).toBe(true);
  });
});
