// The .inkcast file format: the single source of truth.
// Change this file first, then encode/decode, then the tests. Never change it silently: bump VERSION.
//
// A .inkcast file is a zip:
//   manifest.json     Manifest (below)
//   events.json       RawEvent[] (below), in time order
//   audio/<lang>.webm one voice per language (.m4a when recorded on an iPhone)
// Events come before audio in the zip, so ink can show before the voice has loaded.

import type { Stroke } from '../board';

export const FORMAT = 'inkcast';
export const VERSION = 1;
export const PALETTE_SIZE = 4; // ink indices 0–3: graphite, red, blue, green (themes remap them)

export const SUBJECTS = ['maths', 'physics', 'chemistry', 'biology', 'other'] as const;
export type Subject = (typeof SUBJECTS)[number];

/** Text per language, keyed by language code ("en", "fr", "ar", "mey" for Hassaniya). */
export type Localized = Record<string, string>;

export interface BoardSpec {
  width: number; // grid units (800)
  height: number; // grid units (600)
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
//   ["s", id, color, width, [x0, y0, t0, dx, dy, dt, …]]  stroke; points and times after the
//                                                        first are differences from the previous one
//   ["rm", t, [ids]]                                      strokes erased (or a stroke undone)
//   ["rs", t, [ids]]                                      strokes restored (an erase undone)
export type RawStroke = ['s', number, number, number, number[]];
export type RawRemove = ['rm', number, number[]];
export type RawRestore = ['rs', number, number[]];
export type RawEvent = RawStroke | RawRemove | RawRestore;

/** A board change with the lesson time (ms) it happens at. This is what playback reads. */
export type TimedOp =
  | { t: number; kind: 'stroke'; stroke: Stroke }
  | { t: number; kind: 'remove'; ids: number[] }
  | { t: number; kind: 'restore'; ids: number[] };

/** A lesson in memory: what encode() writes and decode() returns. */
export interface Lesson {
  manifest: Manifest;
  ops: TimedOp[];
  audio: Record<string, Blob>; // by Track.file
}
