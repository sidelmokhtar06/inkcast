import { describe, expect, it } from 'vitest';
import { nextCheckpoint } from './checkpoints';
import type { Checkpoint } from './format/types';
import { complete } from './recorder';

const cp = (t: number): Checkpoint => ({ t, question: { en: 'q' }, choices: [{ en: 'a' }, { en: 'b' }], answer: 0 });

describe('nextCheckpoint', () => {
  const cps = [cp(2000), cp(5000)];

  it('finds the next question at or after the current time', () => {
    expect(nextCheckpoint(cps, 0, new Set())).toBe(0);
    expect(nextCheckpoint(cps, 2000, new Set())).toBe(0); // stopped exactly on it, not answered yet
    expect(nextCheckpoint(cps, 2001, new Set())).toBe(1);
    expect(nextCheckpoint(cps, 6000, new Set())).toBe(-1);
  });

  it('skips questions already answered (replaying a step does not ask again)', () => {
    expect(nextCheckpoint(cps, 0, new Set([0]))).toBe(1);
    expect(nextCheckpoint(cps, 0, new Set([0, 1]))).toBe(-1);
  });
});

describe('complete (a question typed by the teacher)', () => {
  const draft = { question: ' What next? ', choices: ['Subtract 3', '', 'Divide by 2'], answer: 2, hint: '', explain: ' ' };

  it('drops empty answers and keeps the right one pointing at the same text', () => {
    const q = complete(draft, 1500)!;
    expect(q).toEqual({ t: 1500, question: 'What next?', choices: ['Subtract 3', 'Divide by 2'], answer: 1, hint: '', explain: '' });
  });

  it('cannot be asked without a question, two answers, or a right answer that exists', () => {
    expect(complete({ ...draft, question: '  ' }, 0)).toBeNull();
    expect(complete({ ...draft, choices: ['Subtract 3', '', ''] , answer: 0 }, 0)).toBeNull();
    expect(complete({ ...draft, answer: 1 }, 0)).toBeNull(); // the "right" answer is the empty one
  });
});
