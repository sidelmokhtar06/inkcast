import { RTL } from './format/encode';
import type { Lesson } from './format/types';

/** The most voices one lesson can carry (decode() accepts up to 8). */
export const MAX_VOICES = 8;
// When the new voice talks longer than a step's ink, the ink waits. It doesn't stop dead: it
// creeps through the last HOLD ms of the step (normally pen-up time, no ink), so the player only
// reaches the step's end when the voice does.
const HOLD = 200;

/**
 * The timeMap for a voice recorded over an existing lesson. `taps` is the voice time at which each
 * step began (taps[0] = 0; one per step); `voiceEnd` is the voice's length. Within a step the ink
 * plays at its normal speed, as the teacher saw it while recording; if they moved on before the ink
 * finished, the rest of it speeds up to fit.
 */
export function dubTimeMap(steps: readonly number[], duration: number, taps: readonly number[], voiceEnd: number): [number, number][] {
  const map: [number, number][] = [];
  const add = (v: number, l: number) => {
    const last = map[map.length - 1];
    if (last && v <= last[0]) return; // same moment as the anchor before: keep the first
    map.push([Math.round(v), Math.round(l)]);
  };
  steps.forEach((start, i) => {
    const end = steps[i + 1] ?? duration;
    const v = taps[i]!;
    const next = taps[i + 1] ?? voiceEnd;
    add(v, start);
    const len = end - start;
    if (next - v > len) {
      const h = Math.min(HOLD, len);
      add(v + len - h, end - h);
    }
  });
  add(voiceEnd, duration);
  return map;
}

/** Where the ink is while the teacher records step i: normal speed from the step start, then waiting. */
export function dubLessonTime(steps: readonly number[], duration: number, i: number, sinceStepStart: number): number {
  const end = steps[i + 1] ?? duration;
  return Math.min(steps[i]! + sinceStepStart, end - 1);
}

/** The voice languages a lesson can still take (none if it already has the most voices). */
export function canAddVoice(lesson: Lesson, lang: string): boolean {
  const tracks = lesson.manifest.tracks;
  return tracks.length < MAX_VOICES && !tracks.some((t) => t.lang === lang);
}

/** The lesson with one more voice. The ink, steps and questions don't change. */
export function withVoice(lesson: Lesson, lang: string, audio: Blob, duration: number, timeMap: [number, number][]): Lesson {
  if (!canAddVoice(lesson, lang)) throw new Error(`Can't add a ${lang} voice`);
  const ext = audio.type.includes('mp4') ? 'm4a' : audio.type.includes('ogg') ? 'ogg' : 'webm';
  const file = `audio/${lang}.${ext}`;
  const track = {
    lang,
    dir: RTL.has(lang.split('-')[0]!) ? ('rtl' as const) : ('ltr' as const),
    file,
    mime: audio.type,
    bytes: audio.size,
    duration,
    timeMap,
  };
  return {
    ...lesson,
    manifest: { ...lesson.manifest, tracks: [...lesson.manifest.tracks, track] },
    audio: { ...lesson.audio, [file]: audio },
  };
}
