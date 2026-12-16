import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { DecodeError, decode } from './decode';
import { encode, isolateMath, lessonFromTake, toRawEvents } from './encode';
import type { Lesson, TimedOp } from './types';

function stroke(color: number, pts: [number, number, number][]): TimedOp {
  const points = pts.flatMap(([x, y]) => [x, y]);
  const times = pts.map(([, , t]) => t);
  return { t: times[0]!, kind: 'stroke', color, width: 8, points, times };
}

function sampleLesson(): Lesson {
  const ops: TimedOp[] = [
    stroke(1, [[100, 100, 0], [110, 105, 16], [130, 112, 33]]),
    stroke(2, [[800, 600, 1200]]), // a dot
    { t: 2000, kind: 'erase', r: 60, points: [110, 105, 120, 105], times: [2000, 2050] },
    { t: 2500, kind: 'undo' },
    { t: 2600, kind: 'page', n: 1 }, // a new page
    stroke(0, [[300, 300, 2700]]),
    { t: 2800, kind: 'page', n: 0 }, // back to the first
  ];
  const audio = new Blob([new Uint8Array([1, 2, 3, 4, 5])], { type: 'audio/webm;codecs=opus' });
  return lessonFromTake(
    { ops, audio, duration: 3000, steps: [0, 1500] },
    { title: 'Solving 2x + 3 = 11', subject: 'maths', lang: 'en' },
  );
}

/** Encode a good lesson, change its manifest/events JSON, zip it again. */
async function tampered(edit: (m: any, events: any[]) => void): Promise<Uint8Array> {
  const files = unzipSync(await encode(sampleLesson()));
  const m = JSON.parse(strFromU8(files['manifest.json']!));
  const events = JSON.parse(strFromU8(files['events.json']!));
  edit(m, events);
  files['manifest.json'] = strToU8(JSON.stringify(m));
  files['events.json'] = strToU8(JSON.stringify(events));
  return zipSync(files);
}

function codeOf(bytes: Uint8Array): string {
  try {
    decode(bytes);
    return 'ok';
  } catch (e) {
    return e instanceof DecodeError ? e.code : `unexpected: ${String(e)}`;
  }
}

describe('round trip', () => {
  it('decode(encode(lesson)) gives the same lesson back', async () => {
    const lesson = sampleLesson();
    const back = decode(await encode(lesson));
    expect(back.manifest).toEqual(lesson.manifest);
    expect(back.ops).toEqual(lesson.ops);
    const file = lesson.manifest.tracks[0]!.file;
    expect(new Uint8Array(await back.audio[file]!.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3, 4, 5]));
  });

  it('keeps step notes as captions in the voice language, and none when there are none', async () => {
    const audio = new Blob([new Uint8Array([1])], { type: 'audio/webm' });
    const info = { title: 'x', subject: 'maths' as const, lang: 'ar' };
    const take = { ops: [], audio, duration: 3000, steps: [0, 1500] };
    const withNotes = lessonFromTake({ ...take, notes: ['اطرح 3', ''] }, info);
    expect(decode(await encode(withNotes)).manifest.captions).toEqual({ ar: ['اطرح 3', ''] });
    const without = lessonFromTake({ ...take, notes: ['', ''] }, info);
    expect(decode(await encode(without)).manifest.captions).toEqual({});
  });

  it('keeps questions as checkpoints in the voice language, hint and explanation only when given', async () => {
    const audio = new Blob([new Uint8Array([1])], { type: 'audio/webm' });
    const questions = [
      { t: 1500, question: 'What next?', choices: ['Subtract 3', 'Add 3'], answer: 0, hint: 'Undo the + 3', explain: '' },
    ];
    const lesson = lessonFromTake(
      { ops: [], audio, duration: 3000, steps: [0, 1500], questions },
      { title: 'x', subject: 'maths', lang: 'fr' },
    );
    expect(decode(await encode(lesson)).manifest.checkpoints).toEqual([
      { t: 1500, question: { fr: 'What next?' }, choices: [{ fr: 'Subtract 3' }, { fr: 'Add 3' }], answer: 0, hint: { fr: 'Undo the + 3' } },
    ]);
  });

  it('puts manifest and events before the audio in the zip', async () => {
    const names = Object.keys(unzipSync(await encode(sampleLesson())));
    expect(names).toEqual(['manifest.json', 'events.json', 'audio/en.webm']);
  });

  it('stores points after the first as differences', () => {
    const [raw] = toRawEvents(sampleLesson().ops);
    expect(raw).toEqual(['s', 1, 8, [100, 100, 0, 10, 5, 16, 20, 7, 17]]);
  });

  it('marks Arabic voices right-to-left and names iPhone audio .m4a', () => {
    const l = lessonFromTake(
      { ops: [], audio: new Blob([], { type: 'audio/mp4' }), duration: 0, steps: [0] },
      { title: 'x', subject: 'other', lang: 'ar' },
    );
    expect(l.manifest.tracks[0]).toMatchObject({ dir: 'rtl', file: 'audio/ar.m4a' });
  });
});

describe('older files', () => {
  it('still opens a version 2 lesson (one page, no page events)', async () => {
    const bytes = await tampered((m, ev) => {
      m.version = 2;
      ev.splice(4); // drop the page flips and the stroke on page 2
    });
    const back = decode(bytes);
    expect(back.manifest.version).toBe(2);
    expect(back.ops.some((op) => op.kind === 'page')).toBe(false);
  });
});

describe('decode rejects bad files', () => {
  it('not a zip', () => {
    expect(codeOf(strToU8('hello'))).toBe('not-inkcast');
  });

  it('a zip that is not a lesson', () => {
    expect(codeOf(zipSync({ 'photo.jpg': new Uint8Array([1]) }))).toBe('not-inkcast');
  });

  it('a lesson from a newer Inkcast', async () => {
    expect(codeOf(await tampered((m) => (m.version = 4)))).toBe('newer-version');
  });

  it('a version 1 file (never released)', async () => {
    expect(codeOf(await tampered((m) => (m.version = 1)))).toBe('bad-manifest');
  });

  it('a board that is not the 4:5 page', async () => {
    expect(codeOf(await tampered((m) => (m.board = { width: 800, height: 600, scale: 2 })))).toBe('bad-manifest');
  });

  it('an unknown subject', async () => {
    expect(codeOf(await tampered((m) => (m.subject = 'magic')))).toBe('bad-manifest');
  });

  it('a "__proto__" language key', async () => {
    const bytes = await tampered(() => {});
    const files = unzipSync(bytes);
    const text = strFromU8(files['manifest.json']!).replace('"title":{', '"title":{"__proto__":"x",');
    files['manifest.json'] = strToU8(text);
    expect(codeOf(zipSync(files))).toBe('bad-manifest');
  });

  it('steps that go backwards', async () => {
    expect(codeOf(await tampered((m) => (m.steps = [0, 2000, 1000])))).toBe('bad-manifest');
  });

  it('a point off the board', async () => {
    expect(codeOf(await tampered((_, ev) => (ev[0][3][0] = 99_999)))).toBe('bad-events');
  });

  it('a difference that walks off the board', async () => {
    expect(codeOf(await tampered((_, ev) => (ev[0][3][3] = 2000)))).toBe('bad-events');
  });

  it('time going backwards inside a stroke', async () => {
    expect(codeOf(await tampered((_, ev) => (ev[0][3][5] = -5)))).toBe('bad-events');
  });

  it('an ink colour outside the palette', async () => {
    expect(codeOf(await tampered((_, ev) => (ev[0][1] = 9)))).toBe('bad-events');
  });

  it('an eraser with no size', async () => {
    expect(codeOf(await tampered((_, ev) => (ev[2][1] = 0)))).toBe('bad-events');
  });

  it('an eraser path off the board', async () => {
    expect(codeOf(await tampered((_, ev) => (ev[2][2][1] = -1)))).toBe('bad-events');
  });

  it('events out of time order', async () => {
    expect(codeOf(await tampered((_, ev) => (ev[3][1] = 100)))).toBe('bad-events');
  });

  it('an event after the end of the lesson', async () => {
    expect(codeOf(await tampered((_, ev) => (ev[3][1] = 99_000)))).toBe('bad-events');
  });

  it('a page that skips ahead (page 3 when there are 2)', async () => {
    expect(codeOf(await tampered((_, ev) => (ev[4][2] = 2)))).toBe('bad-events');
  });

  it('a page event in a version 2 file', async () => {
    expect(codeOf(await tampered((m) => (m.version = 2)))).toBe('bad-events');
  });

  it('more than 50 pages', async () => {
    const flips = (n: number) => Array.from({ length: n }, (_, i) => ['p', 2900, i + 1]);
    expect(codeOf(await tampered((_, ev) => ev.push(...flips(49))))).toBe('ok'); // 50 pages
    expect(codeOf(await tampered((_, ev) => ev.push(...flips(50))))).toBe('bad-events');
  });

  it('a question whose right answer is not one of its answers', async () => {
    const bad = (m: any) => (m.checkpoints = [{ t: 100, question: { en: 'q' }, choices: [{ en: 'a' }, { en: 'b' }], answer: 2 }]);
    expect(codeOf(await tampered(bad))).toBe('bad-manifest');
  });

  it('an unknown event', async () => {
    expect(codeOf(await tampered((_, ev) => ev.push(['x', 1])))).toBe('bad-events');
  });

  it('a missing voice file', async () => {
    const files = unzipSync(await encode(sampleLesson()));
    delete files['audio/en.webm'];
    expect(codeOf(zipSync(files))).toBe('missing-audio');
  });

  it('a voice file name that tries to leave the audio folder', async () => {
    expect(codeOf(await tampered((m) => (m.tracks[0].file = '../evil.webm')))).toBe('bad-manifest');
  });
});

describe('size', () => {
  it('keeps the ink of a busy 10-minute lesson far under 1 MB', async () => {
    // 300 strokes of 40 points, one every 2 s: more writing than a real lesson.
    const ops: TimedOp[] = [];
    let seed = 1;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
    for (let s = 0; s < 300; s++) {
      let x = 400 + Math.round(rand() * 300);
      let y = 300 + Math.round(rand() * 200);
      const pts: [number, number, number][] = [];
      for (let i = 0; i < 40; i++) {
        x = Math.min(2000, Math.max(0, x + Math.round(rand() * 6)));
        y = Math.min(2500, Math.max(0, y + Math.round(rand() * 6)));
        pts.push([x, y, s * 2000 + i * 16]);
      }
      ops.push(stroke(s % 4, pts));
    }
    const lesson = lessonFromTake(
      { ops, audio: new Blob([], { type: 'audio/webm' }), duration: 600_000, steps: [0] },
      { title: 'Busy', subject: 'maths', lang: 'en' },
    );
    const bytes = await encode(lesson);
    expect(bytes.length).toBeLessThan(150_000);
    expect(decode(bytes).ops).toHaveLength(300); // and it reads back
  });
});

describe('isolateMath', () => {
  const L = '\u2066';
  const R = '\u2069';

  it('keeps maths left to right inside Arabic text', () => {
    expect(isolateMath('حل المعادلة 2x + 3 = 11')).toBe(`حل المعادلة ${L}2x + 3 = 11${R}`);
    expect(isolateMath('نطرح 3 ثم نقسم على 2: x = 4.')).toBe(`نطرح 3 ثم نقسم على 2: ${L}x = 4${R}.`);
    expect(isolateMath('الجواب (a + b)² = ٤')).toBe(`الجواب ${L}(a + b)² = ٤${R}`);
  });

  it('leaves single letters, dashes and left-to-right text alone', () => {
    expect(isolateMath('نريد x وحده - فقط')).toBe('نريد x وحده - فقط');
    expect(isolateMath('Solve 2x + 3 = 11')).toBe('Solve 2x + 3 = 11');
    const marked = `حل ${L}2x = 8${R}`;
    expect(isolateMath(marked)).toBe(marked); // already marked (like the sample): not wrapped twice
  });

  it('is applied to what an Arabic-speaking teacher types', () => {
    const lesson = lessonFromTake(
      { ops: [], audio: new Blob(), duration: 1000, steps: [0], notes: ['x = 4 هو الحل'], questions: [{ t: 500, question: 'كم x إذا 2x = 8؟', choices: ['x = 4', 'x = 6'], answer: 0, hint: '', explain: '' }] },
      { title: 'حل 2x = 8', subject: 'maths', lang: 'ar' },
    );
    const m = lesson.manifest;
    expect(m.title.ar).toBe(`حل ${L}2x = 8${R}`);
    expect(m.captions.ar).toEqual([`${L}x = 4${R} هو الحل`]);
    expect(m.checkpoints[0]!.question.ar).toBe(`كم x إذا ${L}2x = 8${R}؟`);
    expect(m.checkpoints[0]!.choices[0]!.ar).toBe('x = 4'); // no Arabic letters: shown as typed already
  });
});
