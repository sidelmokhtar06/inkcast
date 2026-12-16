import type { Checkpoint } from './format/types';

/**
 * The question the Player should stop at next when playing from time `from` (ms): the first one at
 * or after `from` that the student hasn't answered yet. -1 if none. Answered questions are not asked
 * again when the student replays a step.
 */
export function nextCheckpoint(checkpoints: readonly Checkpoint[], from: number, answered: ReadonlySet<number>): number {
  for (let i = 0; i < checkpoints.length; i++) {
    if (checkpoints[i]!.t >= from && !answered.has(i)) return i;
  }
  return -1;
}
