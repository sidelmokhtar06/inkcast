import { strFromU8, unzipSync } from 'fflate';
import { BOARD_H, BOARD_W, SCALE } from '../board';
import {
  FORMAT,
  MAX_PAGES,
  PALETTE_SIZE,
  SUBJECTS,
  VERSION,
  type Checkpoint,
  type Lesson,
  type Localized,
  type Manifest,
  type TimedOp,
  type Track,
} from './types';

// Every imported file is untrusted (it came over WhatsApp or Bluetooth). Nothing from it reaches
// the app until it passes these checks; anything unexpected is rejected, not repaired.

export type DecodeErrorCode =
  | 'too-big'
  | 'not-inkcast'
  | 'newer-version'
  | 'bad-manifest'
  | 'bad-events'
  | 'missing-audio';

export class DecodeError extends Error {
  constructor(
    readonly code: DecodeErrorCode,
    detail: string,
  ) {
    super(`${code}: ${detail}`);
  }
}

// Limits keep a broken or hostile file from freezing a cheap phone. A real 10-minute lesson is ~1–2 MB.
const MAX_FILE = 50_000_000;
const MAX_JSON = 10_000_000;
const MAX_AUDIO = 30_000_000;
const MAX_DURATION = 3 * 60 * 60 * 1000; // 3 hours
const MAX_EVENTS = 200_000;
const MAX_POINTS = 1_000_000;

const LANG = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;
const AUDIO_PATH = /^audio\/[a-z]{2,3}(-[A-Za-z0-9]{2,8})*\.(webm|m4a|ogg)$/;
const AUDIO_MIME = /^audio\/(webm|mp4|ogg)(;\s*codecs="?[\w.]+"?)?$/;
const ID = /^[\w-]{1,64}$/;

/** .inkcast bytes → a checked Lesson. Throws DecodeError. */
export function decode(bytes: Uint8Array): Lesson {
  if (bytes.length > MAX_FILE) fail('too-big', `${bytes.length} bytes`);

  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, {
      filter: (f) => {
        const wanted = f.name === 'manifest.json' || f.name === 'events.json' || AUDIO_PATH.test(f.name);
        const limit = f.name.endsWith('.json') ? MAX_JSON : MAX_AUDIO;
        if (wanted && f.originalSize > limit) fail('too-big', f.name); // checked before unpacking
        return wanted;
      },
    });
  } catch (e) {
    if (e instanceof DecodeError) throw e;
    fail('not-inkcast', 'not a zip');
  }

  const manifestBytes = files['manifest.json'];
  if (!manifestBytes) fail('not-inkcast', 'no manifest.json');
  const raw = parseJson(manifestBytes, 'bad-manifest');
  if (!isObj(raw) || raw.format !== FORMAT) fail('not-inkcast', 'not an Inkcast manifest');
  if (!isInt(raw.version, 1, Infinity)) fail('bad-manifest', 'version');
  if (raw.version > VERSION) fail('newer-version', `version ${raw.version}`);
  if (raw.version < 2) fail('bad-manifest', `old version ${raw.version}`); // v1 was never released
  const manifest = readManifest(raw);

  const eventsBytes = files['events.json'];
  if (!eventsBytes) fail('bad-events', 'no events.json');
  const ops = readEvents(parseJson(eventsBytes, 'bad-events'), manifest.duration, manifest.version);

  const audio: Record<string, Blob> = {};
  for (const track of manifest.tracks) {
    const data = files[track.file];
    if (!data) fail('missing-audio', track.file);
    if (data.length > MAX_AUDIO) fail('too-big', track.file);
    track.bytes = data.length; // trust the real size, not the claim
    audio[track.file] = new Blob([data as Uint8Array<ArrayBuffer>], { type: track.mime });
  }
  return { manifest, ops, audio };
}

// ── manifest ─────────────────────────────────────────────────────────────────────────────────

/** Builds a fresh Manifest from known fields only; unknown fields are dropped. */
function readManifest(m: Record<string, unknown>): Manifest {
  const duration = int(m.duration, 0, MAX_DURATION, 'duration');

  // Boards are always the fixed 4:5 page: 1000 × 1250 on a ×2 grid.
  const b = m.board;
  if (!isObj(b) || b.width !== BOARD_W || b.height !== BOARD_H || b.scale !== SCALE) bad('board');

  const steps = list(m.steps, 1, 1000, 'steps').map((s) => int(s, 0, duration, 'steps'));
  if (steps[0] !== 0 || steps.some((s, i) => i > 0 && s <= steps[i - 1]!)) bad('steps order');

  if (!isObj(m.captions)) bad('captions');
  const captions: Record<string, string[]> = {};
  for (const [lang, lines] of Object.entries(m.captions)) {
    if (!LANG.test(lang)) bad('captions language');
    captions[lang] = list(lines, 0, steps.length, 'captions').map((c) => str(c, 500, 'caption'));
  }

  const tracks = list(m.tracks, 1, 8, 'tracks').map((t) => readTrack(t, duration));
  if (new Set(tracks.map((t) => t.file)).size !== tracks.length) bad('duplicate track file');
  if (new Set(tracks.map((t) => t.lang)).size !== tracks.length) bad('duplicate track language');

  const checkpoints = list(m.checkpoints, 0, 50, 'checkpoints').map((c) => readCheckpoint(c, duration));

  if (!SUBJECTS.includes(m.subject as never)) bad('subject');
  return {
    format: FORMAT,
    version: m.version as number,
    id: match(m.id, ID, 'id'),
    title: localized(m.title, 200, 'title'),
    subject: m.subject as Manifest['subject'],
    ...(m.level === undefined ? {} : { level: str(m.level, 60, 'level') }),
    ...(m.teacher === undefined ? {} : { teacher: str(m.teacher, 80, 'teacher') }),
    board: { width: BOARD_W, height: BOARD_H, scale: SCALE },
    duration,
    steps,
    captions,
    tracks,
    checkpoints,
  };
}

function readTrack(t: unknown, lessonDuration: number): Track {
  if (!isObj(t)) bad('track');
  if (t.dir !== 'ltr' && t.dir !== 'rtl') bad('track dir');
  const duration = int(t.duration, 0, MAX_DURATION, 'track duration');
  const timeMap = list(t.timeMap, 2, 10_000, 'timeMap').map((pair): [number, number] => {
    if (!Array.isArray(pair) || pair.length !== 2) bad('timeMap pair');
    return [int(pair[0], 0, duration, 'timeMap'), int(pair[1], 0, lessonDuration, 'timeMap')];
  });
  // Both columns must only go forward, or the voice and ink could run backwards.
  if (timeMap.some(([a, b], i) => i > 0 && (a < timeMap[i - 1]![0] || b < timeMap[i - 1]![1]))) bad('timeMap order');
  return {
    lang: match(t.lang, LANG, 'track lang'),
    dir: t.dir,
    file: match(t.file, AUDIO_PATH, 'track file'),
    mime: match(t.mime, AUDIO_MIME, 'track mime'),
    bytes: int(t.bytes, 0, MAX_AUDIO, 'track bytes'),
    duration,
    timeMap,
  };
}

function readCheckpoint(c: unknown, duration: number): Checkpoint {
  if (!isObj(c)) bad('checkpoint');
  const choices = list(c.choices, 2, 4, 'choices').map((ch) => localized(ch, 200, 'choice'));
  return {
    t: int(c.t, 0, duration, 'checkpoint time'),
    question: localized(c.question, 300, 'question'),
    choices,
    answer: int(c.answer, 0, choices.length - 1, 'answer'),
    ...(c.hint === undefined ? {} : { hint: localized(c.hint, 300, 'hint') }),
    ...(c.explain === undefined ? {} : { explain: localized(c.explain, 300, 'explain') }),
  };
}

// ── events ───────────────────────────────────────────────────────────────────────────────────

function readEvents(raw: unknown, duration: number, version: number): TimedOp[] {
  if (!Array.isArray(raw) || raw.length > MAX_EVENTS) fail('bad-events', 'not a list');
  const ops: TimedOp[] = [];
  let lastT = 0;
  let totalPoints = 0;
  let pages = 1;

  // A path is [x0, y0, t0, dx, dy, dt, …]: undo the differences, checking every point stays on the
  // board and time never goes back.
  const readPath = (flat: unknown) => {
    if (!Array.isArray(flat) || flat.length < 3 || flat.length % 3 !== 0) fail('bad-events', 'path');
    totalPoints += flat.length / 3;
    if (totalPoints > MAX_POINTS) fail('too-big', 'too many points');
    const maxX = BOARD_W * SCALE;
    const maxY = BOARD_H * SCALE;
    const points: number[] = [];
    const times: number[] = [];
    let x = 0;
    let y = 0;
    let t = 0;
    for (let i = 0; i < flat.length; i += 3) {
      const first = i === 0;
      x = (first ? 0 : x) + evInt(flat[i], first ? 0 : -maxX, maxX, 'x');
      y = (first ? 0 : y) + evInt(flat[i + 1], first ? 0 : -maxY, maxY, 'y');
      t = (first ? 0 : t) + evInt(flat[i + 2], 0, duration, 'time');
      if (x < 0 || x > maxX || y < 0 || y > maxY) fail('bad-events', 'point off the board');
      if (t > duration) fail('bad-events', 'point after the end');
      points.push(x, y);
      times.push(t);
    }
    if (times[0]! < lastT) fail('bad-events', 'events out of order');
    lastT = times[0]!;
    return { points, times };
  };

  for (const e of raw) {
    if (!Array.isArray(e)) fail('bad-events', 'event');
    if (e[0] === 's' && e.length === 4) {
      const color = evInt(e[1], 0, PALETTE_SIZE - 1, 'color');
      const width = evInt(e[2], 1, 100, 'width');
      const path = readPath(e[3]);
      ops.push({ t: path.times[0]!, kind: 'stroke', color, width, ...path });
    } else if (e[0] === 'e' && e.length === 3) {
      const r = evInt(e[1], 1, 500, 'eraser radius');
      const path = readPath(e[2]);
      ops.push({ t: path.times[0]!, kind: 'erase', r, ...path });
    } else if (e[0] === 'u' && e.length === 2) {
      lastT = evInt(e[1], lastT, duration, 'undo time');
      ops.push({ t: lastT, kind: 'undo' });
    } else if (e[0] === 'p' && e.length === 3 && version >= 3) {
      // Page n: an existing page, or exactly the next new one (no gaps), at most MAX_PAGES.
      lastT = evInt(e[1], lastT, duration, 'page time');
      const n = evInt(e[2], 0, Math.min(pages, MAX_PAGES - 1), 'page');
      if (n === pages) pages++;
      ops.push({ t: lastT, kind: 'page', n });
    } else {
      fail('bad-events', 'unknown event');
    }
  }
  return ops;
}

// ── small checks ─────────────────────────────────────────────────────────────────────────────

function fail(code: DecodeErrorCode, detail: string): never {
  throw new DecodeError(code, detail);
}
function bad(what: string): never {
  fail('bad-manifest', what);
}
function parseJson(bytes: Uint8Array, code: DecodeErrorCode): unknown {
  try {
    return JSON.parse(strFromU8(bytes));
  } catch {
    fail(code, 'not JSON');
  }
}
function isObj(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function isInt(v: unknown, min: number, max: number): v is number {
  return Number.isInteger(v) && (v as number) >= min && (v as number) <= max;
}
function int(v: unknown, min: number, max: number, what: string): number {
  if (!isInt(v, min, max)) bad(what);
  return v;
}
function evInt(v: unknown, min: number, max: number, what: string): number {
  if (!isInt(v, min, max)) fail('bad-events', what);
  return v;
}
function str(v: unknown, max: number, what: string): string {
  if (typeof v !== 'string' || v.length > max) bad(what);
  return v;
}
function match(v: unknown, re: RegExp, what: string): string {
  if (typeof v !== 'string' || !re.test(v)) bad(what);
  return v;
}
function list(v: unknown, min: number, max: number, what: string): unknown[] {
  if (!Array.isArray(v) || v.length < min || v.length > max) bad(what);
  return v;
}
/** Text per language. Keys must look like language codes, which also rules out "__proto__". */
function localized(v: unknown, max: number, what: string): Localized {
  if (!isObj(v)) bad(what);
  const out: Localized = {};
  for (const [lang, text] of Object.entries(v)) {
    if (!LANG.test(lang)) bad(`${what} language`);
    out[lang] = str(text, max, what);
  }
  if (Object.keys(out).length === 0) bad(what);
  return out;
}
