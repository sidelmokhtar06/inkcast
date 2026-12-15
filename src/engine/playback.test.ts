import { describe, expect, it } from 'vitest';
import type { Stroke } from './board';
import { pointsAt, visibleAt } from './playback';
import { Recorder, type TimedOp } from './recorder';

// A stroke whose points are drawn at the given times (x = index, y = 0).
function stroke(id: number, times: number[]): Stroke {
  return { id, color: 0, width: 8, points: times.flatMap((_, i) => [i, 0]), times };
}

describe('pointsAt', () => {
  it('counts the points drawn by time t', () => {
    const times = [100, 200, 300];
    expect(pointsAt(times, 50)).toBe(0);
    expect(pointsAt(times, 100)).toBe(1);
    expect(pointsAt(times, 250)).toBe(2);
    expect(pointsAt(times, 999)).toBe(3);
  });

  it('counts every point drawn at the same moment (ink drawn while paused)', () => {
    expect(pointsAt([500, 500, 500], 500)).toBe(3);
  });
});

describe('visibleAt', () => {
  const a = stroke(1, [0, 100, 200]);
  const b = stroke(2, [1000, 1100]);
  const ops: TimedOp[] = [
    { t: 0, kind: 'stroke', stroke: a },
    { t: 1000, kind: 'stroke', stroke: b },
    { t: 2000, kind: 'remove', ids: [1] }, // erased
    { t: 3000, kind: 'restore', ids: [1] }, // undo of the erase
  ];
  const ids = (t: number) => visibleAt(ops, t).map((s) => s.id);

  it('shows nothing before the first stroke starts', () => {
    expect(visibleAt([{ t: 500, kind: 'stroke', stroke: stroke(1, [500]) }], 100)).toEqual([]);
  });

  it('cuts a stroke to the points drawn so far', () => {
    const [s] = visibleAt(ops, 150);
    expect(s!.points).toEqual([0, 0, 1, 0]);
    expect(s!.times).toEqual([0, 100]);
  });

  it('follows erase and undo', () => {
    expect(ids(1500)).toEqual([1, 2]);
    expect(ids(2500)).toEqual([2]);
    expect(ids(3500)).toEqual([1, 2]); // back in its original layer order
  });
});

describe('Recorder.log', () => {
  it('times a stroke by its first point, even though it is logged when the finger lifts', () => {
    const r = new Recorder();
    const ops: TimedOp[] = [];
    r.log({ kind: 'stroke', stroke: stroke(1, [40, 90]) });
    r.log({ kind: 'remove', ids: [1] }); // before recording starts, time is 0
    // Read the private log through the type the playback uses.
    ops.push(...(r as unknown as { ops: TimedOp[] }).ops);
    expect(ops.map((o) => o.t)).toEqual([40, 0]);
  });
});
