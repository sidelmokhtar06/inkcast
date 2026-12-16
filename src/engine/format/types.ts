// The .inkcast file format: the single source of truth.
// Change this file first, then encode/decode, then the tests. Never change it silently: bump VERSION.
//
// A .inkcast file is a zip:
//   manifest.json     Manifest (below)
//   events.json       RawEvent[] (below), in time order
//   audio/<lang>.webm one voice per language (.m4a when recorded on an iPhone)
// Events come before audio in the zip, so ink can show before the voice has loaded.

export const FORMAT = 'inkcast';
export const VERSION = 3; // v2 (Dec 15): 4:5 page, eraser paths, undo · v3: pages
export const MAX_PAGES = 50;
export const PALETTE_SIZE = 4; // ink indices 0–3: graphite, red, blue, green (themes remap them)

export const SUBJECTS = ['maths', 'physics', 'chemistry', 'biology', 'other'] as const;
export type Subject = (typeof SUBJECTS)[number];

/** Text per language, keyed by language code ("en", "fr", "ar", "mey" for Hassaniya). */
export type Localized = Record<string, string>;

export interface BoardSpec {
  width: number; // grid units (1000)
  height: number; // grid units (1250): a 4:5 portrait page, the same on every device
  scale: number; // event coordinates are integers on grid × scale (2)
}

export interface Track {
  lang: string;
  dir: 'ltr' | 'rtl';
  file: string; // path inside the zip, e.g. "audio/en.webm"
  mime: string; // e.g. "audio/webm;codecs=opus" or "audio/mp4"
  bytes: number;
  duration: number; // ms
  // Maps this voice's time to lesson time: [voiceMs, lessonMs] anchors, sorted, straight lines
  // between them. The recorded voice is the identity [[0, 0], [duration, duration]]; a second
  // voice in another language stretches to line up with the same ink.
  timeMap: [number, number][];
}

export interface Checkpoint {
  t: number; // lesson ms where the lesson pauses for the question
  question: Localized;
  choices: Localized[]; // 2–4
  answer: number; // index into choices
  hint?: Localized;
  explain?: Localized; // one line shown after a right answer
}

export interface Manifest {
  format: typeof FORMAT;
  version: number;
  id: string;
  title: Localized;
  subject: Subject;
  level?: string; // free text, e.g. "Grade 9"
  teacher?: string;
  board: BoardSpec;
  duration: number; // ms
  steps: number[]; // start time (ms) of each step; the first is 0. A new step starts at each pause.
  captions: Record<string, string[]>; // per language, one caption per step ("" = none)
  tracks: Track[];
  checkpoints: Checkpoint[];
}

// events.json: compact tuples, because a 10-minute lesson has tens of thousands of points.
// A path is [x0, y0, t0, dx, dy, dt, …]: every point after the first is the difference from the
// previous one (small numbers zip well).
//   ["s", color, width, path]  a stroke
//   ["e", radius, path]        an eraser drag: the path of its centre. Playback runs the same
//                              cutting code over it, so the result is exactly what the teacher saw.
//   ["u", t]                   undo of the last stroke or eraser drag on the page on screen
//   ["p", t, n]                show page n (0-based); n = number of pages so far makes a new page.
//                              (v3. A v2 file has no page events: it is one page.)
// Strokes get their ids (1, 2, 3…) by replaying the events in order, so ids aren't stored.
export type RawStroke = ['s', number, number, number[]];
export type RawErase = ['e', number, number[]];
export type RawUndo = ['u', number];
export type RawPage = ['p', number, number];
export type RawEvent = RawStroke | RawErase | RawUndo | RawPage;

/** One change to the board, as the teacher made it. Replaying these on an empty board rebuilds it. */
export type BoardOp =
  | { kind: 'stroke'; color: number; width: number; points: number[]; times: number[] }
  | { kind: 'erase'; r: number; points: number[]; times: number[] }
  | { kind: 'undo' }
  | { kind: 'page'; n: number };

/** A board change with the lesson time (ms) it starts at. This is what playback reads. */
export type TimedOp = BoardOp & { t: number };

/** A lesson in memory: what encode() writes and decode() returns. */
export interface Lesson {
  manifest: Manifest;
  ops: TimedOp[];
  audio: Record<string, Blob>; // by Track.file
}
