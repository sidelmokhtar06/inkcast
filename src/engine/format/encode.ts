import { strToU8, zipSync, type Zippable } from 'fflate';
import { BOARD_H, BOARD_W, SCALE } from '../board';
import { FORMAT, VERSION, type Lesson, type RawEvent, type Subject, type TimedOp } from './types';

// Languages written right to left (Hassaniya, "mey", is written in Arabic script).
const RTL = new Set(['ar', 'mey', 'fa', 'he', 'ur']);

/** Ops → compact events.json tuples (see types.ts). */
export function toRawEvents(ops: TimedOp[]): RawEvent[] {
  return ops.map((op): RawEvent => {
    if (op.kind === 'undo') return ['u', op.t];
    if (op.kind === 'page') return ['p', op.t, op.n];
    if (op.kind === 'erase') return ['e', op.r, toPath(op.points, op.times)];
    return ['s', op.color, op.width, toPath(op.points, op.times)];
  });
}

/** [x0, y0, t0, dx, dy, dt, …]: each point after the first as the difference from the one before. */
function toPath(points: number[], times: number[]): number[] {
  const flat: number[] = [points[0]!, points[1]!, times[0]!];
  for (let i = 1; i < times.length; i++) {
    flat.push(points[2 * i]! - points[2 * i - 2]!, points[2 * i + 1]! - points[2 * i - 1]!, times[i]! - times[i - 1]!);
  }
  return flat;
}

/** Lesson → .inkcast bytes (a zip). */
export async function encode(lesson: Lesson): Promise<Uint8Array> {
  // Insertion order is zip order: manifest and events first, so ink can show before the voice loads.
  const files: Zippable = {
    'manifest.json': strToU8(JSON.stringify(lesson.manifest)),
    'events.json': strToU8(JSON.stringify(toRawEvents(lesson.ops))),
  };
  for (const track of lesson.manifest.tracks) {
    const blob = lesson.audio[track.file];
    if (!blob) throw new Error(`No audio for ${track.file}`);
    // The voice is already compressed: store it as is (level 0), zipping it again gains nothing.
    files[track.file] = [new Uint8Array(await blob.arrayBuffer()), { level: 0 }];
  }
  return zipSync(files, { level: 9 });
}

/** A freshly recorded take + what the teacher typed on the Save screen → a lesson. */
export function lessonFromTake(
  take: {
    ops: TimedOp[];
    audio: Blob;
    duration: number;
    steps: number[];
    notes?: string[];
    questions?: { t: number; question: string; choices: string[]; answer: number; hint: string; explain: string }[];
  },
  info: { title: string; subject: Subject; lang: string; teacher?: string; level?: string },
): Lesson {
  const ext = take.audio.type.includes('mp4') ? 'm4a' : take.audio.type.includes('ogg') ? 'ogg' : 'webm';
  const file = `audio/${info.lang}.${ext}`;
  return {
    manifest: {
      format: FORMAT,
      version: VERSION,
      id: newId(),
      title: { [info.lang]: info.title },
      subject: info.subject,
      ...(info.level ? { level: info.level } : {}),
      ...(info.teacher ? { teacher: info.teacher } : {}),
      board: { width: BOARD_W, height: BOARD_H, scale: SCALE },
      duration: take.duration,
      steps: take.steps,
      // Step notes are written in the voice's language; none at all = no captions.
      captions: take.notes?.some((n) => n) ? { [info.lang]: take.notes.slice(0, take.steps.length) } : {},
      tracks: [
        {
          lang: info.lang,
          dir: RTL.has(info.lang.split('-')[0]!) ? 'rtl' : 'ltr',
          file,
          mime: take.audio.type,
          bytes: take.audio.size,
          duration: take.duration,
          timeMap: [
            [0, 0],
            [take.duration, take.duration],
          ],
        },
      ],
      // Questions are written in the voice's language, like the notes.
      checkpoints: (take.questions ?? []).map((q) => {
        const here = (text: string) => ({ [info.lang]: text });
        return {
          t: q.t,
          question: here(q.question),
          choices: q.choices.map(here),
          answer: q.answer,
          ...(q.hint ? { hint: here(q.hint) } : {}),
          ...(q.explain ? { explain: here(q.explain) } : {}),
        };
      }),
    },
    ops: take.ops,
    audio: { [file]: take.audio },
  };
}

/** Random id. crypto.randomUUID only exists on https pages, so fall back for the LAN dev server. */
function newId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
}
