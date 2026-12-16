import { describe, expect, it } from 'vitest';
import { canAddVoice, dubLessonTime, dubTimeMap, withVoice } from './dub';
import { lessonFromTake } from './format/encode';
import { stepAt } from './steps';
import { toLesson, toVoice } from './timemap';

// A lesson of two steps: 0–1000 and 1000–3000 ms.
const steps = [0, 1000];
const duration = 3000;

describe('dubTimeMap', () => {
  it('waits for a slower voice, and reaches each step start exactly at its tap', () => {
    const map = dubTimeMap(steps, duration, [0, 2500], 6000);
    expect(map).toEqual([[0, 0], [800, 800], [2500, 1000], [4300, 2800], [6000, 3000]]);
    expect(toLesson(map, 500)).toBe(500); // normal speed while the ink is drawn
    expect(toVoice(map, 1000)).toBe(2500); // step 2 starts when the teacher tapped Next
    // The player stops a step when lesson time reaches its end: only when the voice gets there
    // (give or take the player rounding to whole ms: a few ms early at most).
    expect(stepAt(steps, Math.round(toLesson(map, 2495)))).toBe(0);
    expect(toLesson(map, 6000)).toBe(3000);
  });

  it('speeds the ink up when the voice moved on early', () => {
    const map = dubTimeMap(steps, duration, [0, 500], 1500);
    expect(map).toEqual([[0, 0], [500, 1000], [1500, 3000]]);
  });

  it('is in order, as decode() requires', () => {
    const map = dubTimeMap([0, 100, 150], 400, [0, 1000, 1001], 1002);
    map.forEach(([v, l], i) => i && expect(v > map[i - 1]![0] && l >= map[i - 1]![1]).toBe(true));
  });
});

describe('dubLessonTime', () => {
  it('draws at normal speed, then waits just before the step ends', () => {
    expect(dubLessonTime(steps, duration, 0, 300)).toBe(300);
    expect(dubLessonTime(steps, duration, 0, 5000)).toBe(999);
    expect(dubLessonTime(steps, duration, 1, 500)).toBe(1500);
  });
});

describe('withVoice', () => {
  const lesson = lessonFromTake(
    { ops: [], audio: new Blob(['en'], { type: 'audio/webm;codecs=opus' }), duration, steps },
    { title: 'T', subject: 'maths', lang: 'en' },
  );

  it('adds a track and its audio, nothing else changes', () => {
    const audio = new Blob(['ar!'], { type: 'audio/mp4' });
    const out = withVoice(lesson, 'ar', audio, 6000, [[0, 0], [6000, 3000]]);
    expect(out.manifest.tracks.map((t) => [t.lang, t.dir, t.file])).toEqual([['en', 'ltr', 'audio/en.webm'], ['ar', 'rtl', 'audio/ar.m4a']]);
    expect(out.audio['audio/ar.m4a']).toBe(audio);
    expect(out.manifest.steps).toBe(lesson.manifest.steps);
    expect(lesson.manifest.tracks).toHaveLength(1); // the original isn't changed
  });

  it("won't add a language the lesson already has", () => {
    expect(canAddVoice(lesson, 'en')).toBe(false);
    expect(() => withVoice(lesson, 'en', new Blob(), 1, [[0, 0], [1, 3000]])).toThrow();
  });
});
