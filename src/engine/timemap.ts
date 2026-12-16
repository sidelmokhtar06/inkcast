/**
 * A voice's timeMap lines it up with the lesson: [voiceMs, lessonMs] anchors, in order, with straight
 * lines between them. The recorded voice is [[0, 0], [d, d]]. A second voice in another language is
 * anchored at every step start, so within each step the ink speeds up or slows down to match it.
 */
export type TimeMap = readonly (readonly [number, number])[];

/** Lesson time (ms) at voice time `ms`. */
export function toLesson(map: TimeMap, ms: number): number {
  return along(map, ms, 0, 1);
}

/** Voice time (ms) at lesson time `ms`: where to put the audio to show that moment. */
export function toVoice(map: TimeMap, ms: number): number {
  return along(map, ms, 1, 0);
}

/** Reads column `to` at the point where column `from` is ms, between the anchors around it. */
function along(map: TimeMap, ms: number, from: 0 | 1, to: 0 | 1): number {
  const first = map[0];
  const last = map[map.length - 1];
  if (!first || !last) return ms;
  if (ms <= first[from]) return first[to];
  if (ms >= last[from]) return last[to];
  let i = 1;
  while (map[i]![from] < ms) i++; // the first anchor at or past ms (one exists: ms < last)
  const a = map[i - 1]!;
  const b = map[i]!;
  const span = b[from] - a[from];
  if (span === 0) return b[to]; // two anchors at the same time: a jump, take the later one
  return a[to] + ((ms - a[from]) / span) * (b[to] - a[to]);
}
