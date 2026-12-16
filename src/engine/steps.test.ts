import { describe, expect, it } from 'vitest';
import { cleanSteps, stepAt, stepRange } from './steps';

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
