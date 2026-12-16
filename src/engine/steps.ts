/**
 * Steps: a lesson is cut where the teacher paused the recording. manifest.steps holds each step's
 * start time (ms), the first is 0. Two pauses at the same moment give an empty step; it is skipped.
 */

/** The step starts with empty steps (and any at or after the end) removed. */
export function cleanSteps(steps: readonly number[], duration: number): number[] {
  const out = [0];
  for (const s of steps) if (s > out[out.length - 1]! && s < duration) out.push(s);
  return out;
}

/** Index of the step playing at time ms. */
export function stepAt(steps: readonly number[], ms: number): number {
  let i = 0;
  while (i + 1 < steps.length && steps[i + 1]! <= ms) i++;
  return i;
}

/** Start and end (ms) of step i; the last step ends with the lesson. */
export function stepRange(steps: readonly number[], i: number, duration: number): [number, number] {
  return [steps[i] ?? 0, steps[i + 1] ?? duration];
}

/**
 * Where a student continues a lesson they left at `at` (ms): the start of the step they were in, so
 * they hear the whole idea again rather than half a sentence. Nothing saved, or left at the very end:
 * the beginning.
 */
export function resumePoint(steps: readonly number[], at: number, duration: number): number {
  if (!(at > 0) || at >= duration) return 0;
  return steps[stepAt(steps, at)] ?? 0;
}
