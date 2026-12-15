/**
 * Recording time in ms, paused while the recorder is paused, so ink times match the audio.
 * The caller passes `now` (performance.now()) so the clock is easy to test.
 */
export class RecordingClock {
  private runningSince: number | null = null; // start of the current running stretch
  private banked = 0; // ms from earlier stretches, before pauses

  /** Call from MediaRecorder's `start` event, not when start() is called: audio begins then. */
  start(now: number): void {
    this.banked = 0;
    this.runningSince = now;
  }

  pause(now: number): void {
    if (this.runningSince === null) return;
    this.banked += now - this.runningSince;
    this.runningSince = null;
  }

  resume(now: number): void {
    if (this.runningSince === null) this.runningSince = now;
  }

  elapsed(now: number): number {
    return Math.round(this.banked + (this.runningSince === null ? 0 : now - this.runningSince));
  }
}

/** 83 500 ms → "1:23". */
export function formatTime(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
