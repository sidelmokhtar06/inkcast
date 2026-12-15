import { describe, expect, it } from 'vitest';
import { StrokeSmoother, toBoard } from './capture';

// A board shown at 400×500 CSS px (4:5), 10 px from the left and 20 px from the top.
const rect = { left: 10, top: 20, width: 400, height: 500 };

describe('toBoard', () => {
  it('maps the board corners and centre to grid × SCALE integers', () => {
    expect(toBoard(10, 20, rect)).toEqual([0, 0]);
    expect(toBoard(410, 520, rect)).toEqual([2000, 2500]);
    expect(toBoard(210, 270, rect)).toEqual([1000, 1250]);
  });

  it('gives the same point whatever size the board is shown at', () => {
    const big = { left: 0, top: 0, width: 1200, height: 1500 };
    expect(toBoard(600, 750, big)).toEqual(toBoard(210, 270, rect));
  });

  it('always returns integers', () => {
    const [x, y] = toBoard(10.37, 20.91, rect);
    expect(Number.isInteger(x) && Number.isInteger(y)).toBe(true);
  });

  it('clamps points outside the board to its edge', () => {
    expect(toBoard(-50, 999, rect)).toEqual([0, 2500]);
  });
});

describe('StrokeSmoother', () => {
  it('keeps the first point as is', () => {
    expect(new StrokeSmoother().push(100, 100)).toEqual([100, 100]);
  });

  it('drops points too close to the last kept one', () => {
    const s = new StrokeSmoother(1, 3);
    s.push(0, 0);
    expect(s.push(1, 1)).toBeNull();
    expect(s.push(10, 0)).toEqual([10, 0]);
  });

  it('reduces zig-zag jitter', () => {
    const s = new StrokeSmoother();
    const ys: number[] = [];
    for (let i = 0; i < 40; i++) {
      const p = s.push(i * 10, i % 2 === 0 ? 0 : 20); // ±10 jitter around y = 10
      if (p) ys.push(p[1]);
    }
    const late = ys.slice(10);
    expect(Math.max(...late) - Math.min(...late)).toBeLessThan(20);
  });

  it('finishes exactly where the finger lifted', () => {
    const s = new StrokeSmoother();
    s.push(0, 0);
    s.push(100, 0);
    expect(s.finish()).toEqual([100, 0]);
    expect(s.finish()).toBeNull(); // already there
  });
});
