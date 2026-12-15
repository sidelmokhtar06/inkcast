import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import type { Stroke } from '../board';
import { DecodeError, decode } from './decode';
import { encode, lessonFromTake, toRawEvents } from './encode';
import type { Lesson, TimedOp } from './types';

function stroke(id: number, pts: [number, number, number][]): Stroke {
  return { id, color: id % 4, width: 8, points: pts.flatMap(([x, y]) => [x, y]), times: pts.map(([, , t]) => t) };
}

function sampleLesson(): Lesson {
  const a = stroke(1, [[100, 100, 0], [110, 105, 16], [130, 112, 33]]);
  const b = stroke(2, [[800, 600, 1200]]); // a dot
  const ops: TimedOp[] = [
    { t: 0, kind: 'stroke', stroke: a },
    { t: 1200, kind: 'stroke', stroke: b },
    { t: 2000, kind: 'remove', ids: [1] },
    { t: 2500, kind: 'restore', ids: [1] },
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

  it('puts manifest and events before the audio in the zip', async () => {
    const names = Object.keys(unzipSync(await encode(sampleLesson())));
    expect(names).toEqual(['manifest.json', 'events.json', 'audio/en.webm']);
  });

  it('stores points after the first as differences', () => {
    const [raw] = toRawEvents(sampleLesson().ops);
    expect(raw).toEqual(['s', 1, 1, 8, [100, 100, 0, 10, 5, 16, 20, 7, 17]]);
  });

  it('marks Arabic voices right-to-left and names iPhone audio .m4a', () => {
    const l = lessonFromTake(
      { ops: [], audio: new Blob([], { type: 'audio/mp4' }), duration: 0, steps: [0] },
      { title: 'x', subject: 'other', lang: 'ar' },
    );
    expect(l.manifest.tracks[0]).toMatchObject({ dir: 'rtl', file: 'audio/ar.m4a' });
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
    expect(codeOf(await tampered((m) => (m.version = 2)))).toBe('newer-version');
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
    expect(codeOf(await tampered((_, ev) => (ev[0][4][0] = 99_999)))).toBe('bad-events');
  });

  it('a delta that walks off the board', async () => {
    expect(codeOf(await tampered((_, ev) => (ev[0][4][3] = 1600)))).toBe('bad-events');
  });

  it('time going backwards inside a stroke', async () => {
    expect(codeOf(await tampered((_, ev) => (ev[0][4][5] = -5)))).toBe('bad-events');
  });

  it('an ink colour outside the palette', async () => {
    expect(codeOf(await tampered((_, ev) => (ev[0][2] = 9)))).toBe('bad-events');
  });

  it('erasing a stroke that does not exist', async () => {
    expect(codeOf(await tampered((_, ev) => (ev[2][2] = [42])))).toBe('bad-events');
  });

  it('an event after the end of the lesson', async () => {
    expect(codeOf(await tampered((_, ev) => (ev[3][1] = 99_000)))).toBe('bad-events');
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
        x = Math.min(1600, Math.max(0, x + Math.round(rand() * 6)));
        y = Math.min(1200, Math.max(0, y + Math.round(rand() * 6)));
        pts.push([x, y, s * 2000 + i * 16]);
      }
      ops.push({ t: s * 2000, kind: 'stroke', stroke: stroke(s + 1, pts) });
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
