import { describe, expect, it } from 'vitest';
import { cleanSteps, resumePoint, stepAt, stepRange } from './steps';

describe('steps', () => {
  const steps = [0, 1000, 2500];

  it('finds the step playing at a time, a boundary belonging to the step it starts', () => {
    expect(stepAt(steps, 0)).toBe(0);
    expect(stepAt(steps, 999)).toBe(0);
    expect(stepAt(steps, 1000)).toBe(1);
    expect(stepAt(steps, 9999)).toBe(2);
  });

  it('gives each step its start and end, the last one ending with the lesson', () => {
    expect(stepRange(steps, 0, 4000)).toEqual([0, 1000]);
    expect(stepRange(steps, 2, 4000)).toEqual([2500, 4000]);
  });

  it('a lesson with no pauses is one step', () => {
    expect(cleanSteps([0], 4000)).toEqual([0]);
    expect(stepAt([0], 3000)).toBe(0);
    expect(stepRange([0], 0, 4000)).toEqual([0, 4000]);
  });

  it('drops empty steps (two pauses at once) and a pause right at the end', () => {
    expect(cleanSteps([0, 0, 1000, 1000, 2500, 4000], 4000)).toEqual([0, 1000, 2500]);
  });
});

describe('resumePoint', () => {
  const steps = [0, 16_000, 38_000];
  it('continues from the start of the step the student was in', () => {
    expect(resumePoint(steps, 25_000, 53_000)).toBe(16_000);
    expect(resumePoint(steps, 40_000, 53_000)).toBe(38_000);
  });
  it('a stop exactly at a step end (step mode, or a question there) continues with the next step', () => {
    expect(resumePoint(steps, 16_000, 53_000)).toBe(16_000);
  });
  it('starts from the beginning when nothing was played, or the lesson was finished', () => {
    expect(resumePoint(steps, 0, 53_000)).toBe(0);
    expect(resumePoint(steps, 53_000, 53_000)).toBe(0);
    expect(resumePoint(steps, NaN, 53_000)).toBe(0);
    expect(resumePoint(steps, 9_000, 53_000)).toBe(0); // still in step 1
  });
});
