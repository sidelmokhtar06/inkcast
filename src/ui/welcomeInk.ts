import { SCALE } from '../engine/board';
import type { TimedOp } from '../engine/format/types';

// The word "Inkcast" written on the Welcome page, as ordinary ink ops so the real playback engine
// draws it. A stand-in built from simple letter paths; it can be swapped for real handwriting later.

type Pt = [number, number];

// Each letter in a 100-wide box: x-height at y = 60, baseline at y = 150 (grid units, y down).
const arc = (cx: number, cy: number, r: number, from: number, to: number): Pt[] => {
  const pts: Pt[] = [];
  for (let i = 0; i <= 16; i++) {
    const a = ((from + ((to - from) * i) / 16) * Math.PI) / 180;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return pts;
};

const LETTERS: { advance: number; strokes: Pt[][] }[] = [
  // I
  { advance: 45, strokes: [[[20, 0], [20, 150]]] },
  // n: down, then back up and over the arch
  {
    advance: 100,
    strokes: [[[15, 60], [15, 150], [15, 105], [25, 76], [48, 62], [72, 68], [84, 92], [84, 150]]],
  },
  // k
  { advance: 90, strokes: [[[15, 0], [15, 150]], [[78, 62], [20, 112], [82, 150]]] },
  // c: open on the right
  { advance: 95, strokes: [arc(55, 105, 44, -40, -320)] },
  // a: round body, then the stem
  { advance: 105, strokes: [[...arc(50, 105, 43, -20, -380), [93, 60], [93, 150]]] },
  // s
  {
    advance: 95,
    strokes: [[[82, 72], [62, 61], [35, 62], [20, 78], [34, 97], [64, 110], [82, 128], [68, 147], [38, 150], [14, 138]]],
  },
  // t: stem with a little hook, then the cross bar
  { advance: 85, strokes: [[[40, 15], [40, 132], [50, 148], [72, 148]], [[18, 60], [74, 60]]] },
];

const SIZE = 1.25; // letters scaled up on the page
const LEFT = 140; // after the red margin
const TOP = 420;
const SPEED = 0.9; // grid units per ms: a calm hand
const LIFT = 140; // ms between strokes
const STEP = 8; // a point every 8 grid units, so lines grow smoothly instead of appearing whole

/** Inkcast, written once (graphite), then underlined (red). */
export function welcomeOps(): TimedOp[] {
  const ops: TimedOp[] = [];
  let t = 0;
  const write = (pts: Pt[], color: number) => {
    const points: number[] = [];
    const times: number[] = [];
    for (let i = 0; i < pts.length; i++) {
      const [x, y] = pts[i]!;
      if (i > 0) {
        // Fill in points along the segment, timed at writing speed.
        const [px, py] = pts[i - 1]!;
        const len = Math.hypot(x - px, y - py);
        const n = Math.max(1, Math.ceil(len / STEP));
        for (let k = 1; k <= n; k++) {
          points.push(Math.round((px + ((x - px) * k) / n) * SCALE), Math.round((py + ((y - py) * k) / n) * SCALE));
          times.push(Math.round(t + (len * k) / n / SPEED));
        }
        t += len / SPEED;
      } else {
        points.push(Math.round(x * SCALE), Math.round(y * SCALE));
        times.push(Math.round(t));
      }
    }
    ops.push({ t: times[0]!, kind: 'stroke', color, width: 10 * SCALE, points, times });
    t += LIFT;
  };

  let x0 = LEFT;
  for (const letter of LETTERS) {
    for (const s of letter.strokes) write(s.map(([x, y]) => [x0 + x * SIZE, TOP + y * SIZE]), 0);
    x0 += letter.advance * SIZE;
  }
  write([[LEFT - 10, TOP + 230], [x0 - 120, TOP + 222], [x0 - 20, TOP + 226]], 1); // underline
  return ops;
}
