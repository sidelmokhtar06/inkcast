import { describe, expect, it, vi } from 'vitest';
import { Board } from './board';
import type { TimedOp } from './format/types';
import { boardAt, coverOf, opEnd, pointsAt } from './playback';
import { Recorder } from './recorder';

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

/**
 * A teacher's session on a live board, logged like the recorder does (each op timed by its first
 * point; undo by a given time). Returns the live board and the log.
 */
function session(): { live: Board; ops: TimedOp[] } {
  const live = new Board();
  const ops: TimedOp[] = [];
  let undoAt = 0;
  live.onOp = (op) => ops.push({ ...op, t: op.kind === 'undo' || op.kind === 'page' ? undoAt : op.times[0]! });

  live.addStroke(0, 12, [0, 500, 500, 500, 1000, 500, 1500, 500], [0, 100, 200, 300]); // a line
  live.addStroke(1, 12, [700, 0, 700, 2000], [400, 500]); // crossing it
  live.eraseStart(700, 500, 1000); // erase the crossing
  live.eraseMove(700, 600, 1100);
  live.eraseEnd();
  undoAt = 1500;
  live.undo(); // bring it back
  live.eraseStart(200, 500, 2000); // erase a bit of the line instead
  live.eraseMove(300, 500, 2100);
  live.eraseEnd();
  live.addStroke(2, 12, [100, 1000, 900, 1000], [3000, 3100]);
  return { live, ops };
}

describe('replay = what the teacher saw', () => {
  it('rebuilds the exact live board from the log (strokes, erases, undo)', () => {
    const { live, ops } = session();
    expect(boardAt(ops, Infinity).strokes).toEqual(live.strokes);
  });

  it('follows page flips: every page ends up as the teacher left it', () => {
    const { live, ops } = session();
    let t = 4000;
    live.onOp = (op) => ops.push({ ...op, t: op.kind === 'undo' || op.kind === 'page' ? t : op.times[0]! });
    live.showPage(1);
    live.addStroke(3, 12, [100, 100, 900, 100], [4100, 4200]);
    t = 4300;
    live.undo();
    live.addStroke(0, 12, [100, 200, 900, 200], [4400, 4500]);
    t = 4600;
    live.showPage(0);
    const end = boardAt(ops, Infinity);
    expect(end.page()).toBe(0);
    expect(end.strokesOn(0)).toEqual(live.strokesOn(0));
    expect(end.strokesOn(1)).toEqual(live.strokesOn(1));
    expect(boardAt(ops, 4450).page()).toBe(1); // mid-way, the student sees page 2
  });

  it('shows a stroke cut to the points written so far', () => {
    const { ops } = session();
    const first = boardAt(ops, 150).strokes[0]!;
    expect(first.points).toEqual([0, 500, 500, 500]);
  });

  it('shows an erase in progress as far as the eraser has gone', () => {
    const { ops } = session();
    // At 2050 the second erase has only its first point: it has cut at (200, 500), not yet (300, 500).
    const mid = new Board();
    mid.addStroke(0, 12, [0, 500, 500, 500, 1000, 500, 1500, 500], [0, 100, 200, 300]);
    mid.addStroke(1, 12, [700, 0, 700, 2000], [400, 500]);
    mid.eraseStart(700, 500, 1000);
    mid.eraseMove(700, 600, 1100);
    mid.eraseEnd();
    mid.undo();
    mid.eraseStart(200, 500, 2000);
    mid.eraseEnd();
    expect(boardAt(ops, 2050).strokes).toEqual(mid.strokes);
  });

  it('knows when each op is finished', () => {
    const { ops } = session();
    expect(ops.map(opEnd)).toEqual([300, 500, 1100, 1500, 2100, 3100]);
  });
});

describe('Recorder.log', () => {
  it('times a stroke by its first point, even though it is logged when the finger lifts', () => {
    const r = new Recorder();
    r.log({ kind: 'stroke', color: 0, width: 8, points: [0, 0, 5, 5], times: [40, 90] });
    r.log({ kind: 'undo' }); // before recording starts, time is 0
    const ops = (r as unknown as { ops: TimedOp[] }).ops;
    expect(ops.map((o) => o.t)).toEqual([40, 0]);
  });

  it('starts a new step at each page flip, never two at the same moment', () => {
    const r = new Recorder();
    let now = 1500;
    (r as unknown as { time: () => number }).time = () => now;
    r.log({ kind: 'page', n: 1 });
    r.log({ kind: 'page', n: 0 }); // flipping back at the same moment adds no empty step
    now = 3000;
    r.log({ kind: 'page', n: 1 });
    expect((r as unknown as { steps: number[] }).steps).toEqual([0, 1500, 3000]);
    expect(r.stepCount()).toBe(3);
  });
});

describe('Playback, frame by frame', () => {
  // A stand-in canvas: every drawing call is a no-op; we only watch what Playback asks to draw.
  const ctx = new Proxy({}, { get: (target, key) => (key in target ? (target as never)[key] : () => {}) });
  const canvas = { getContext: () => ctx, width: 100, height: 125, clientWidth: 100 } as unknown as HTMLCanvasElement;

  it('draws every point of every stroke exactly once while playing forward', async () => {
    const { Playback } = await import('./playback');
    const { Renderer } = await import('./render');
    const drawn = new Map<number[], number>(); // stroke points → how many points drawn so far
    const spy = vi.spyOn(Renderer.prototype, 'drawRange').mockImplementation((s, from, to) => {
      expect(from).toBe(drawn.get(s.points) ?? 0); // continues exactly where it stopped
      drawn.set(s.points, to);
    });
    const ops: TimedOp[] = [
      { t: 0, kind: 'stroke', color: 0, width: 8, points: [0, 0, 10, 0, 20, 0, 30, 0], times: [0, 20, 40, 60] },
      { t: 100, kind: 'stroke', color: 0, width: 8, points: [0, 50, 40, 50, 80, 50], times: [100, 130, 160] },
    ];
    const p = new Playback(ops, canvas);
    for (let t = 0; t <= 200; t += 16) p.render(t);
    expect([...drawn.values()]).toEqual([4, 3]);
    spy.mockRestore();
  });

  it('shows exactly the from-scratch board on every frame, erases included (and after seeking back)', async () => {
    const { Playback } = await import('./playback');
    const { Renderer } = await import('./render');
    let shown: readonly unknown[] = [];
    const spy = vi.spyOn(Renderer.prototype, 'drawAll').mockImplementation(function (this: unknown) {
      shown = (this as { getStrokes: () => unknown[] }).getStrokes();
    });
    const draw = vi.spyOn(Renderer.prototype, 'drawRange').mockImplementation(() => {});
    const { ops } = session();
    // Plus a long eraser swipe (many points) across five lines, so frames land mid-way through it.
    for (let i = 0; i < 5; i++) ops.push({ t: 4000 + i * 100, kind: 'stroke', color: 0, width: 12, points: [0, 1200 + i * 100, 2000, 1200 + i * 100], times: [4000 + i * 100, 4050 + i * 100] });
    const swipe = { points: [] as number[], times: [] as number[] };
    for (let i = 0; i < 60; i++) swipe.points.push(100 + i * 30, 1150 + (i % 2) * 500), swipe.times.push(5000 + i * 16);
    ops.push({ t: 5000, kind: 'erase', r: 40, ...swipe });
    const p = new Playback(ops, canvas);
    const check = (t: number) => {
      p.render(t);
      if (ops.some((op) => op.kind === 'erase' && op.t <= t && opEnd(op) > t)) {
        expect(shown).toEqual(boardAt(ops, t).strokes); // mid-erase frames are full redraws
      }
    };
    for (let t = 0; t <= 6000; t += 7) check(t);
    for (let t = 1050; t <= 2200; t += 13) check(t); // seek back into the first erase, play on
    spy.mockRestore();
    draw.mockRestore();
  });

  it('lets the student look at an earlier page, then follows the teacher again', async () => {
    const { Playback } = await import('./playback');
    const { Renderer } = await import('./render');
    let shown: readonly { color: number }[] = [];
    const spy = vi.spyOn(Renderer.prototype, 'drawAll').mockImplementation(function (this: unknown) {
      shown = (this as unknown as { getStrokes: () => { color: number }[] }).getStrokes();
    });
    const draw = vi.spyOn(Renderer.prototype, 'drawRange').mockImplementation(() => {});
    const ops: TimedOp[] = [
      { t: 0, kind: 'stroke', color: 1, width: 8, points: [0, 0, 10, 0], times: [0, 20] },
      { t: 100, kind: 'page', n: 1 },
      { t: 200, kind: 'stroke', color: 2, width: 8, points: [0, 50, 40, 50], times: [200, 230] },
    ];
    const p = new Playback(ops, canvas);
    p.render(300);
    expect([p.page(), p.pageCount()]).toEqual([1, 2]);
    p.look(0);
    expect(p.lookingAt()).toBe(0);
    expect(shown.map((s) => s.color)).toEqual([1]); // page 1's ink
    p.look(null);
    expect(shown.map((s) => s.color)).toEqual([2]); // back on the teacher's page
    p.look(1); // looking at the teacher's own page is just following
    expect(p.lookingAt()).toBeNull();
    spy.mockRestore();
    draw.mockRestore();
  });
});

describe('coverOf', () => {
  // A stroke of n points starting at time t (only the number of points matters here).
  const stroke = (t: number, n: number, color = 0): TimedOp => ({
    kind: 'stroke',
    color,
    width: 6,
    t,
    points: Array.from({ length: 2 * n }, (_, i) => i * 10),
    times: Array.from({ length: n }, (_, i) => t + i),
  });

  it('is the page with the most ink at the end, without times', () => {
    const ops: TimedOp[] = [stroke(0, 3), { kind: 'page', n: 1, t: 10 }, stroke(20, 5, 2), stroke(30, 2), { kind: 'page', n: 0, t: 40 }];
    const cover = coverOf(ops);
    expect(cover.map((s) => s.color)).toEqual([2, 0]);
    expect(cover[0]).toEqual({ color: 2, width: 6, points: [0, 10, 20, 30, 40, 50, 60, 70, 80, 90] });
  });

  it('counts ink after undo, and keeps the first page on a tie', () => {
    const ops: TimedOp[] = [stroke(0, 4, 1), { kind: 'page', n: 1, t: 10 }, stroke(20, 4, 3), stroke(30, 9), { kind: 'undo', t: 40 }];
    expect(coverOf(ops).map((s) => s.color)).toEqual([1]);
  });

  it('is empty for a lesson with no ink', () => {
    expect(coverOf([])).toEqual([]);
  });
});
