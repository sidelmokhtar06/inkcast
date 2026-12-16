import { describe, expect, it } from 'vitest';
import { toLesson, toVoice } from './timemap';

describe('timeMap', () => {
  it('the recorded voice is the identity', () => {
    const map = [[0, 0], [53_000, 53_000]] as const;
    expect(toLesson(map, 12_345)).toBe(12_345);
    expect(toVoice(map, 12_345)).toBe(12_345);
  });

  // A French voice: step 1 took 20 s instead of 16 s, step 2 took 18 s instead of 22 s.
  const fr = [[0, 0], [20_000, 16_000], [38_000, 38_000], [50_000, 53_000]] as const;

  it('stretches each step on its own, so steps start together in every voice', () => {
    expect(toLesson(fr, 20_000)).toBe(16_000); // step 2 starts at the same moment of the ink
    expect(toLesson(fr, 10_000)).toBe(8_000); // halfway through step 1
    expect(toLesson(fr, 29_000)).toBe(27_000); // halfway through step 2
    expect(toVoice(fr, 16_000)).toBe(20_000);
    expect(toVoice(fr, 27_000)).toBe(29_000);
  });

  it('goes there and back to the same time', () => {
    for (const ms of [0, 1_234, 16_000, 30_500, 52_999]) expect(toLesson(fr, toVoice(fr, ms))).toBeCloseTo(ms, 6);
  });

  it('holds at the ends instead of running past them', () => {
    expect(toLesson(fr, -5)).toBe(0);
    expect(toLesson(fr, 60_000)).toBe(53_000);
    expect(toVoice(fr, 99_000)).toBe(50_000);
  });

  it('two anchors at the same time (a jump) never divide by zero', () => {
    const jump = [[0, 0], [10_000, 10_000], [10_000, 12_000], [20_000, 22_000]] as const;
    expect(toLesson(jump, 10_000)).toBe(10_000);
    expect(toLesson(jump, 15_000)).toBe(17_000);
    expect(toVoice(jump, 11_000)).toBe(10_000);
  });
});
