import { deflateSync, strToU8 } from 'fflate';
import { describe, expect, it } from 'vitest';
import { BOARD_H, BOARD_W, SCALE } from '../engine/board';
import { toRawEvents } from '../engine/format/encode';
import { welcomeOps } from './welcomeInk';

describe('welcome ink', () => {
  const ops = welcomeOps();

  it('stays on the page and in time order, so playback can draw it', () => {
    let last = 0;
    for (const op of ops) {
      if (op.kind !== 'stroke') throw new Error('only strokes');
      expect(op.t).toBeGreaterThanOrEqual(last);
      op.times.forEach((t, i) => i > 0 && expect(t).toBeGreaterThanOrEqual(op.times[i - 1]!));
      op.points.forEach((v, i) => {
        expect(Number.isInteger(v)).toBe(true);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual((i % 2 === 0 ? BOARD_W : BOARD_H) * SCALE);
      });
      last = op.times[op.times.length - 1]!;
    }
    expect(last).toBeLessThan(8000); // written in a few seconds
  });

  it('is a few KB, like it says on the page', () => {
    const bytes = deflateSync(strToU8(JSON.stringify(toRawEvents(ops)))).length;
    expect(bytes).toBeLessThan(5000);
  });
});
