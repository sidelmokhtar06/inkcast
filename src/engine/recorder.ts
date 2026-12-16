import fixWebmDuration from 'fix-webm-duration';
import { RecordingClock } from './clock';
import type { BoardOp, TimedOp } from './format/types';

export type { TimedOp };

/** One finished recording: ink ops in time order + the voice. */
export interface Take {
  ops: TimedOp[];
  audio: Blob;
  duration: number; // ms
  steps: number[]; // step start times: 0, then each pause
  notes: string[]; // the teacher's optional note for each step ("" = none), same order as steps
  questions: TakeQuestion[]; // complete questions only, in time order
}

/** A question typed while paused, asked at the end of that step. */
export interface QuestionDraft {
  question: string;
  choices: string[]; // 2–4; empty ones are dropped when the take is made
  answer: number; // index into choices
  hint: string;
  explain: string;
}
export interface TakeQuestion extends QuestionDraft {
  t: number; // where the lesson stops to ask: the end of the step
}

export type RecorderState =
  | 'idle'
  | 'starting'
  | 'recording'
  | 'paused'
  | 'stopping'
  | 'denied' // the user (or the browser) blocked the microphone
  | 'unsupported' // no getUserMedia/MediaRecorder, e.g. a page opened over plain http
  | 'failed' // no microphone, or it is busy
  | 'interrupted'; // the recording stopped on its own (mic lost): the take so far is kept

// Opus in WebM is what Android Chrome records; Safari (iPhone) only records MP4/AAC.
const MIME_CANDIDATES = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'];
const VOICE_BITRATE = 24_000; // ~180 KB per minute: clear speech, small files

export function pickMime(): string {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return '';
  return MIME_CANDIDATES.find((m) => MediaRecorder.isTypeSupported(m)) ?? '';
}

/** Whether the mic is already allowed, so we can skip our explanation sheet. Not every browser can tell. */
export async function micPermission(): Promise<PermissionState | 'unknown'> {
  try {
    const status = await navigator.permissions.query({ name: 'microphone' as PermissionName });
    return status.state;
  } catch {
    return 'unknown';
  }
}

export class Recorder {
  state: RecorderState = 'idle';
  private clock = new RecordingClock();
  private mr: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private done: Promise<Take> | null = null; // resolves when the recorder stops, asked to or not
  private ops: TimedOp[] = [];
  private steps: number[] = [0];
  private notes: string[] = [];
  private questions = new Map<number, QuestionDraft>(); // by step index
  private listeners = new Set<() => void>();

  /** Current recording time in ms. Before the first start this is 0, so early ink shows at once. */
  readonly time = (): number => this.clock.elapsed(performance.now());

  /** Board ops go here. A stroke or eraser drag is logged when the finger lifts, but timed by its first point. */
  readonly log = (op: BoardOp): void => {
    const t = op.kind === 'undo' || op.kind === 'page' ? this.time() : (op.times[0] ?? 0);
    this.ops.push({ ...op, t });
    if (op.kind === 'page') this.addStep(t); // a new page is a new idea: it starts a step too
  };

  /** How many steps so far (the Studio tells the teacher which step comes next). */
  /** The teacher's note for step i (0-based), typed while paused. */
  note(i: number): string {
    return this.notes[i] ?? '';
  }
  setNote(i: number, text: string): void {
    if (i >= 0 && i < this.steps.length) this.notes[i] = text;
  }

  /** The question at the end of step i (0-based), typed while paused; null removes it. */
  question(i: number): QuestionDraft | null {
    return this.questions.get(i) ?? null;
  }
  setQuestion(i: number, q: QuestionDraft | null): void {
    if (i < 0 || i >= this.steps.length) return;
    if (q) this.questions.set(i, q);
    else this.questions.delete(i);
  }

  stepCount(): number {
    return this.steps.length;
  }

  private addStep(t: number): void {
    if (t > this.steps[this.steps.length - 1]!) this.steps.push(t);
  }

  async start(): Promise<void> {
    if (this.mr) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      return this.set('unsupported');
    }
    this.set('starting');
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
      });
    } catch (e) {
      return this.set(e instanceof DOMException && e.name === 'NotAllowedError' ? 'denied' : 'failed');
    }
    const mimeType = pickMime();
    const mr = new MediaRecorder(stream, {
      ...(mimeType ? { mimeType } : {}),
      audioBitsPerSecond: VOICE_BITRATE,
    });
    this.mr = mr;
    this.chunks = [];
    // The clock follows the recorder's own events, so ink times match the audio exactly.
    mr.addEventListener('start', () => {
      this.clock.start(performance.now());
      this.set('recording');
    });
    mr.addEventListener('pause', () => {
      this.clock.pause(performance.now());
      // Each pause starts a new step: teachers pause between ideas anyway.
      this.addStep(this.time());
      this.set('paused');
    });
    mr.addEventListener('resume', () => {
      this.clock.resume(performance.now());
      this.set('recording');
    });
    mr.addEventListener('dataavailable', (e) => {
      if (e.data.size > 0) this.chunks.push(e.data);
    });
    // One place builds the take, whether Finish stopped the recorder or it stopped by itself
    // (another app took the mic, an error). Nothing recorded so far is ever thrown away.
    this.done = new Promise((resolve) => {
      mr.addEventListener(
        'stop',
        async () => {
          if (this.mr !== mr) return; // cancelled: the teacher left the screen
          const asked = this.state === 'stopping';
          this.clock.pause(performance.now());
          const duration = this.time();
          releaseMic(mr);
          let audio = new Blob(this.chunks, { type: mr.mimeType });
          // Chrome writes WebM without a duration, so players can't seek it. Patch it in.
          if (audio.type.includes('webm')) audio = await fixWebmDuration(audio, duration, { logger: false });
          const ops = [...this.ops].sort((a, b) => a.t - b.t); // stable: same-time ops keep their order
          const steps = this.steps.filter((s) => s === 0 || s < duration); // no empty last step
          this.set(asked ? 'idle' : 'interrupted');
          const notes = steps.map((_, i) => (this.notes[i] ?? '').trim());
          const questions = [...this.questions]
            .filter(([i]) => i < steps.length)
            .map(([i, q]) => complete(q, steps[i + 1] ?? duration))
            .filter((q): q is TakeQuestion => q !== null)
            .sort((a, b) => a.t - b.t);
          resolve({ ops, audio, duration, steps, notes, questions });
        },
        { once: true },
      );
    });
    for (const track of stream.getAudioTracks()) {
      // A phone call can mute the mic (Android) or end it. Muted: pause, so the step ends cleanly
      // and no silence is recorded. Ended: stop, and the take so far is kept (see 'stop' above).
      track.addEventListener('mute', () => this.pause());
      track.addEventListener('ended', () => {
        if (mr.state !== 'inactive') mr.stop();
      });
    }
    mr.start(1000); // hand over audio every second rather than all at the end
  }

  pause(): void {
    if (this.mr?.state === 'recording') this.mr.pause();
  }

  resume(): void {
    if (this.mr?.state === 'paused') this.mr.resume();
  }

  /** Stops recording, releases the mic, and returns the take (also after an interruption). */
  stop(): Promise<Take> {
    const mr = this.mr;
    if (!mr || !this.done) return Promise.reject(new Error('Not recording'));
    const done = this.done;
    if (mr.state !== 'inactive') {
      this.set('stopping');
      mr.stop();
    }
    return done.then((take) => {
      this.mr = null;
      this.done = null;
      if (this.state === 'interrupted') this.set('idle');
      return take;
    });
  }

  /** Throws the recording away (leaving the screen). */
  cancel(): void {
    const mr = this.mr;
    this.mr = null; // first, so the 'stop' handler knows this take is being thrown away
    this.done = null;
    if (!mr) return;
    if (mr.state !== 'inactive') mr.stop();
    releaseMic(mr);
  }

  /** After a "denied"/"failed" message, let the teacher try again. */
  reset(): void {
    if (!this.mr) this.set('idle');
  }

  readonly subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  readonly getState = (): RecorderState => this.state;

  private set(state: RecorderState): void {
    this.state = state;
    for (const fn of this.listeners) fn();
  }
}

function releaseMic(mr: MediaRecorder): void {
  for (const track of mr.stream.getTracks()) track.stop(); // turns the phone's mic indicator off
}

/**
 * A draft as it will be asked, or null if it can't be asked: it needs a question, at least two
 * answers, and the right answer must be one of them. Empty answers are dropped.
 */
export function complete(q: QuestionDraft, t: number): TakeQuestion | null {
  const kept = q.choices.map((c, i) => ({ text: c.trim(), right: i === q.answer })).filter((c) => c.text);
  const answer = kept.findIndex((c) => c.right);
  if (!q.question.trim() || kept.length < 2 || kept.length > 4 || answer < 0) return null;
  return {
    t,
    question: q.question.trim(),
    choices: kept.map((c) => c.text),
    answer,
    hint: q.hint.trim(),
    explain: q.explain.trim(),
  };
}
