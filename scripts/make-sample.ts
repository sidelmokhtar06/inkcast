// Builds public/lessons/sample.inkcast, the built-in first lesson: "Solving 2x + 3 = 11".
//
// The ink is drawn here in code (simple handwriting-style glyphs at a real pen speed), and the voice
// is 3 clips, one per step, generated with ElevenLabs (credited in the README). The file is made with
// the app's own encoder, so it's exactly what a teacher's recording would produce.
//
//   npx jiti scripts/make-sample.ts            voice from scripts/sample-voice/en-{1,2,3}.mp3
//   npx jiti scripts/make-sample.ts --silent   silent placeholder voice, to test the ink
//
// Needs ffmpeg (to turn the mp3s into one small Opus voice).

import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encode, lessonFromTake } from '../src/engine/format/encode';
import { decode } from '../src/engine/format/decode';
import type { TimedOp } from '../src/engine/format/types';

const VOICE_DIR = 'scripts/sample-voice';
const OUT = 'public/lessons/sample.inkcast';
const GAP_MS = 700; // a short silence after each clip, so a step doesn't end mid-breath
const SILENT_MS = [15_000, 28_000, 17_000]; // placeholder step lengths for --silent

// Ink indices (themes remap the colours): graphite, red, blue, green.
const INK = 0, RED = 1, GREEN = 3;
const PEN = 12; // the Studio's pen width (6 grid units × scale 2)
const BIG = 150; // letter height in grid × scale units: 1.5 ruled lines, easy to read on a small phone

// ---------- Glyphs: single-stroke shapes in a box 1 unit tall (y down, baseline at 1) ----------

type Pt = [number, number];
type Glyph = { w: number; strokes: Pt[][] };

/** Points on an ellipse from angle a0 to a1 (degrees; 0 = right, 90 = down on screen). */
function arc(cx: number, cy: number, rx: number, ry: number, a0: number, a1: number): Pt[] {
  const n = Math.max(6, Math.ceil(Math.abs(a1 - a0) / 12));
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)] as Pt;
  });
}

/** A dot: a tiny closed loop, so it's clearly round and not a dash. */
const dot = (x: number, y: number): Pt[] => arc(x, y, 0.045, 0.045, 0, 360);

const GLYPHS: Record<string, Glyph> = {
  '1': { w: 0.45, strokes: [[[0.08, 0.22], [0.32, 0], [0.32, 1]]] },
  '2': { w: 0.62, strokes: [[...arc(0.3, 0.28, 0.26, 0.26, -165, 25), [0.04, 1], [0.6, 0.98]]] },
  '3': { w: 0.6, strokes: [[...arc(0.28, 0.25, 0.24, 0.24, -160, 90), ...arc(0.28, 0.74, 0.28, 0.26, -90, 160)]] },
  '4': { w: 0.66, strokes: [[[0.44, 0], [0.03, 0.68], [0.64, 0.68]], [[0.47, 0.3], [0.47, 1]]] },
  '8': { w: 0.6, strokes: [[...arc(0.3, 0.25, 0.21, 0.24, 90, -270), ...arc(0.3, 0.74, 0.27, 0.26, -90, 270)]] },
  x: { w: 0.58, strokes: [[[0.05, 0.4], [0.52, 1]], [[0.52, 0.4], [0.05, 1]]] },
  '+': { w: 0.62, strokes: [[[0.06, 0.63], [0.56, 0.63]], [[0.31, 0.38], [0.31, 0.88]]] },
  '-': { w: 0.55, strokes: [[[0.06, 0.63], [0.5, 0.63]]] },
  '=': { w: 0.62, strokes: [[[0.06, 0.5], [0.56, 0.5]], [[0.06, 0.76], [0.56, 0.76]]] },
  '÷': { w: 0.62, strokes: [[[0.06, 0.63], [0.56, 0.63]], dot(0.31, 0.36), dot(0.31, 0.9)] },
  '·': { w: 0.3, strokes: [dot(0.13, 0.63)] },
  '✓': { w: 0.85, strokes: [[[0.02, 0.6], [0.27, 0.96], [0.8, 0.05]]] },
  ' ': { w: 0.32, strokes: [] },
};

// ---------- Handwriting: glyphs → timed strokes on the board grid (2000 × 2500) ----------

let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5; // −0.5…0.5, repeatable

const SPEED = 0.9; // grid units per ms: a 150-unit-tall digit in about a third of a second
const FRAME = 16; // ms between captured points, like a 60 Hz touch screen

/** One polyline drawn at pen speed (slow start and end), sampled every FRAME ms. */
function penStroke(path: Pt[], color: number, t0: number): TimedOp & { kind: 'stroke' } {
  const lens = [0];
  for (let i = 1; i < path.length; i++) {
    lens.push(lens[i - 1]! + Math.hypot(path[i]![0] - path[i - 1]![0], path[i]![1] - path[i - 1]![1]));
  }
  const total = lens[lens.length - 1]!;
  const dur = Math.max(FRAME * 2, total / SPEED + 60);
  const points: number[] = [];
  const times: number[] = [];
  for (let t = 0; ; t += FRAME) {
    const u = Math.min(1, t / dur);
    const s = (u * u * (3 - 2 * u)) * total; // ease in and out, like a real hand
    let i = 1;
    while (i < lens.length - 1 && lens[i]! < s) i++;
    const seg = lens[i]! - lens[i - 1]! || 1;
    const k = Math.min(1, Math.max(0, (s - lens[i - 1]!) / seg));
    const [ax, ay] = path[i - 1]!;
    const [bx, by] = path[i]!;
    points.push(Math.round(ax + (bx - ax) * k), Math.round(ay + (by - ay) * k));
    times.push(Math.round(t0 + t));
    if (u >= 1) break;
  }
  return { kind: 'stroke', color, width: PEN, points, times, t: times[0]! };
}

/**
 * Writes text with its left edge at x and its baseline at y, starting at time t.
 * Returns the ops and the time the pen lifts for the last time.
 */
function write(text: string, x: number, y: number, t: number, color = INK, size = BIG): { ops: TimedOp[]; end: number } {
  const ops: TimedOp[] = [];
  for (const ch of text) {
    const g = GLYPHS[ch];
    if (!g) throw new Error(`No glyph for "${ch}"`);
    const slant = 0.12 + rand() * 0.04; // a slight forward lean, a bit different on every character
    const lift = rand() * 0.06; // the baseline wanders a little
    for (const stroke of g.strokes) {
      const path = stroke.map(([gx, gy]): Pt => [
        x + (gx + (1 - gy) * slant + rand() * 0.025) * size,
        y + (gy - 1 + lift + rand() * 0.025) * size,
      ]);
      const op = penStroke(path, color, t);
      ops.push(op);
      t = op.times[op.times.length - 1]! + 90 + Math.round(rand() * 40); // pen up and over
    }
    x += g.w * size + size * 0.14;
    if (g.strokes.length) t += 70;
  }
  return { ops, end: t };
}

/** A loose hand-drawn loop around a box, for circling the answer. */
function circle(cx: number, cy: number, rx: number, ry: number, t: number, color: number): { ops: TimedOp[]; end: number } {
  const path = arc(cx, cy, rx, ry, -200, 175).map(([px, py], i): Pt => [px + rand() * 6, py + rand() * 6 + i * 0.4]);
  const op = penStroke(path, color, t);
  return { ops: [op], end: op.times[op.times.length - 1]! };
}

/** A hand-drawn underline. */
function underline(x0: number, x1: number, y: number, t: number, color: number): { ops: TimedOp[]; end: number } {
  const op = penStroke([[x0, y], [(x0 + x1) / 2, y + 4], [x1, y - 3]], color, t);
  return { ops: [op], end: op.times[op.times.length - 1]! };
}

// ---------- The lesson: what is written in each step, and when (a fraction of the step) ----------

// The page is 2000 × 2500 here; the red margin is at x = 160 and ruled lines every 100.
const L = 260; // left edge of the writing, just right of the margin
const line = (n: number) => n * 100 - 18; // baseline sitting just above ruled line n
const SMALL = 115; // the red working under each line

// `at` is seconds into the step: when the voice says that part. Found from the pauses between
// sentences (ffmpeg silencedetect on each clip). If the pen is still busy, the item waits for it.
type Item = { at: number; draw: (t: number) => { ops: TimedOp[]; end: number } };

/** Width of written text, to place things under each side. */
const widthOf = (text: string, size = BIG) => [...text].reduce((w, ch) => w + GLYPHS[ch]!.w * size + size * 0.14, 0);

const EQ = '2x + 3 = 11';
const eqX = (prefix: string) => L + widthOf(prefix); // x where a part of EQ starts

const STEPS: Item[][] = [
  // Step 1 (16 s): "Let's solve this equation: | two x plus three equals eleven. | Our goal… Right now,
  // three is added to two x. So what can we do… | Think about it before you go on."
  [
    { at: 2.0, draw: (t) => write(EQ, L, line(4), t) },
    { at: 8.6, draw: (t) => underline(eqX('2x '), eqX('2x + 3'), line(4) + 26, t, RED) },
  ],
  // Step 2 (21 s): "We subtract three from both sides. | Whatever we do… balanced. | Eleven minus three is
  // eight, so two x equals eight. | Now x is multiplied by two. | So we divide both sides by two. |
  // Eight divided by two is four. | x equals four."
  [
    { at: 0.3, draw: (t) => write('-3', eqX('2x '), line(6), t, RED, SMALL) },
    { at: 1.2, draw: (t) => write('-3', eqX('2x + 3 = '), line(6), t, RED, SMALL) },
    { at: 9.6, draw: (t) => write('2x = 8', L, line(9), t) },
    { at: 14.6, draw: (t) => write('÷2', L, line(11), t, RED, SMALL) },
    { at: 15.4, draw: (t) => write('÷2', L + widthOf('2x = '), line(11), t, RED, SMALL) },
    { at: 17.1, draw: (t) => write('x = 4', L, line(14), t) },
    { at: 18.9, draw: (t) => circle(L + widthOf('x = 4') / 2, line(14) - 70, widthOf('x = 4') / 2 + 70, 120, t, RED) },
  ],
  // Step 3 (15 s, new page): "Let's check our answer on a new page. We put four in place of x. Two times four
  // is eight. | Eight plus three is eleven. | That's exactly the right side. | So x equals four is correct…"
  [
    { at: 2.6, draw: (t) => write('2·4 + 3', L, line(4), t) },
    { at: 4.8, draw: (t) => write('= 8 + 3', L + 90, line(7), t) },
    { at: 6.7, draw: (t) => write('= 11', L + 90, line(10), t) },
    { at: 9.0, draw: (t) => write('✓', L + 90 + widthOf('= 11 '), line(10), t, GREEN, 170) },
  ],
];

// Maths always reads left to right, also inside Arabic: without this, "2x + 3 = 11" in an Arabic line is
// shown as "11 = 3 + 2x". U+2066…U+2069 (left-to-right isolate) are invisible marks that keep it as written.
const ltr = (math: string) => `\u2066${math}\u2069`;

// The lesson's text in each voice's language. Arabic lines start with an Arabic word, so the phone
// lays them out right to left (a line starting with "2x" would be read as left to right).
const TEXT = {
  en: {
    title: 'Solving 2x + 3 = 11',
    notes: ['2x + 3 = 11: get x on its own', 'Subtract 3, then divide by 2: x = 4', 'Check: 2 × 4 + 3 = 11'],
    question: 'What do we do to both sides?',
    choices: ['Subtract 3', 'Divide by 2', 'Add 3'],
    hint: 'What cancels "+ 3"?',
    explain: 'Subtracting 3 removes the + 3 and keeps both sides equal.',
  },
  fr: {
    title: 'Résoudre 2x + 3 = 11',
    notes: ['2x + 3 = 11 : isoler x', 'On soustrait 3, puis on divise par 2 : x = 4', 'Vérification : 2 × 4 + 3 = 11'],
    question: 'Que fait-on des deux côtés ?',
    choices: ['Soustraire 3', 'Diviser par 2', 'Ajouter 3'],
    hint: 'Qu’est-ce qui annule « + 3 » ?',
    explain: 'Soustraire 3 enlève le + 3 et garde les deux côtés égaux.',
  },
  ar: {
    title: `حل المعادلة ${ltr('2x + 3 = 11')}`,
    notes: [`نريد ${ltr('x')} وحده في ${ltr('2x + 3 = 11')}`, `نطرح 3 ثم نقسم على 2: ${ltr('x = 4')}`, `التحقق: ${ltr('2 × 4 + 3 = 11')}`],
    question: 'ماذا نفعل في الطرفين؟',
    choices: ['نطرح 3', 'نقسم على 2', 'نضيف 3'],
    hint: 'ما الذي يلغي «+ 3»؟',
    explain: 'طرح 3 يزيل + 3 ويُبقي الطرفين متساويين.',
  },
} as const;
type VoiceLang = keyof typeof TEXT;
const ANSWER = 0; // "Subtract 3", first in every language

// ---------- Voice ----------

const silent = process.argv.includes('--silent');
const work = mkdtempSync(join(tmpdir(), 'inkcast-sample-'));

function ms(file: string): number {
  const out = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]);
  return Math.round(Number(String(out).trim()) * 1000);
}

/** The 3 step clips for a language, or null if they aren't all there. */
function clipsFor(lang: VoiceLang): string[] | null {
  if (silent) {
    if (lang !== 'en') return null;
    return [1, 2, 3].map((n, i) => {
      const f = join(work, `silent-${n}.wav`);
      execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=mono', '-t', String(SILENT_MS[i]! / 1000), f]);
      return f;
    });
  }
  const files = [1, 2, 3].map((n) => join(VOICE_DIR, `${lang}-${n}.mp3`));
  return files.every((f) => existsSync(f)) ? files : null;
}

/**
 * Each clip, then a short silence: that's one step. All joined into one mono Opus voice at 24 kbps,
 * about what the phone records (speech stays clear; a minute is ~180 KB).
 * Returns the file, its length and where each step starts in it.
 */
function buildVoice(lang: VoiceLang, clips: string[]): { bytes: Buffer; duration: number; starts: number[] } {
  const out = join(work, `${lang}.webm`);
  const pads = clips.map((_, i) => `[${i}:a]aresample=48000,aformat=channel_layouts=mono,apad=pad_dur=${GAP_MS / 1000}[a${i}]`);
  execFileSync('ffmpeg', [
    '-v', 'error',
    ...clips.flatMap((f) => ['-i', f]),
    '-filter_complex', `${pads.join(';')};${clips.map((_, i) => `[a${i}]`).join('')}concat=n=${clips.length}:v=0:a=1[out]`,
    '-map', '[out]', '-c:a', 'libopus', '-b:a', '24k', '-application', 'voip', out,
  ]);
  const starts = [0];
  for (const f of clips.slice(0, -1)) starts.push(starts[starts.length - 1]! + ms(f) + GAP_MS);
  return { bytes: readFileSync(out), duration: ms(out), starts };
}

// English sets the lesson's timeline: the ink is timed to it. Other voices are lined up step by step.
const enClips = clipsFor('en');
if (!enClips) throw new Error(`Missing ${VOICE_DIR}/en-{1,2,3}.mp3 (or run with --silent)`);
const en = buildVoice('en', enClips);
const audioBytes = en.bytes;
const duration = en.duration;

// ---------- Ink, timed to the steps ----------

const steps = en.starts;

const ops: TimedOp[] = [];
STEPS.forEach((items, s) => {
  const start = steps[s]!;
  const len = (steps[s + 1] ?? duration) - start;
  if (s === 2) ops.push({ kind: 'page', n: 1, t: start }); // step 3 starts on a new page
  let free = start + (s === 2 ? 400 : 0); // the pen can't be in two places at once
  for (const item of items) {
    const drawn = item.draw(Math.max(free, Math.round(start + item.at * 1000)));
    ops.push(...drawn.ops);
    free = drawn.end + 200;
  }
  // Ink past the end of its step would land after the next step's page turn: never ship that.
  if (free > start + len) throw new Error(`Step ${s + 1}: writing runs ${free - start - len} ms past the voice`);
});
// Playback replays ops in file order, so they must be in time order, as a real recording is.
if (ops.some((op, i) => i > 0 && op.t < ops[i - 1]!.t)) throw new Error('Ops out of time order');

// ---------- The file ----------

const lesson = lessonFromTake(
  {
    ops,
    audio: new Blob([audioBytes], { type: 'audio/webm;codecs=opus' }),
    duration,
    steps,
    notes: [...TEXT.en.notes],
    questions: [{ ...TEXT.en, choices: [...TEXT.en.choices], answer: ANSWER, t: steps[1]! }], // asked at the end of step 1
  },
  { title: TEXT.en.title, subject: 'maths', lang: 'en', level: 'Grade 8', teacher: 'Inkcast sample' },
);
const m = lesson.manifest;
m.id = 'sample-2x-plus-3'; // fixed, so the sample is the same lesson on every phone

// The same lesson in other voices: anchored at every step start, so within each step the ink keeps
// pace with that voice (format/types.ts: Track.timeMap). The text follows each voice's language.
const voices: string[] = ['en'];
for (const lang of ['fr', 'ar'] as const) {
  const clips = clipsFor(lang);
  if (!clips) continue;
  const v = buildVoice(lang, clips);
  const file = `audio/${lang}.webm`;
  const timeMap: [number, number][] = steps.map((t, i) => [Math.min(v.starts[i]!, v.duration), t]);
  timeMap.push([v.duration, duration]);
  m.tracks.push({ lang, dir: lang === 'ar' ? 'rtl' : 'ltr', file, mime: 'audio/webm;codecs=opus', bytes: v.bytes.length, duration: v.duration, timeMap });
  lesson.audio[file] = new Blob([v.bytes], { type: 'audio/webm;codecs=opus' });
  voices.push(`${lang} ${(v.duration / 1000).toFixed(1)} s`);
}
// Titles, notes and the question in every language we have text for (also without its voice: the
// Library and Player show the UI language's title when there is one).
for (const lang of ['fr', 'ar'] as const) {
  const x = TEXT[lang];
  m.title[lang] = x.title;
  m.captions[lang] = [...x.notes];
  const q = m.checkpoints[0]!;
  q.question[lang] = x.question;
  x.choices.forEach((c, i) => (q.choices[i]![lang] = c));
  q.hint![lang] = x.hint;
  q.explain![lang] = x.explain;
}

const bytes = await encode(lesson);
decode(bytes); // the app will check it like any imported file: make sure it passes here first
writeFileSync(OUT, bytes);

const strokes = ops.filter((o) => o.kind === 'stroke').length;
console.log(
  `${OUT}: ${(bytes.length / 1024).toFixed(0)} KB (voice ${(audioBytes.length / 1024).toFixed(0)} KB), ` +
    `voices: ${voices.join(', ')}; ` +
    `${(duration / 1000).toFixed(1)} s, steps at ${steps.map((t) => (t / 1000).toFixed(1)).join(' / ')} s, ${strokes} strokes` +
    (silent ? ' [SILENT PLACEHOLDER]' : ''),
);
