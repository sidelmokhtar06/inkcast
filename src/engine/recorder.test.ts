import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Recorder } from './recorder';

// Stand-ins for the browser's microphone and MediaRecorder (Vitest runs in Node). Events fire at
// once, which is enough to check what the Recorder does with them.
class FakeTrack extends EventTarget {
  stopped = false;
  stop() {
    this.stopped = true;
  }
}
class FakeRecorder extends EventTarget {
  static isTypeSupported = () => false;
  state: 'inactive' | 'recording' | 'paused' = 'inactive';
  mimeType = 'audio/ogg';
  constructor(public stream: { getTracks: () => FakeTrack[] }) {
    super();
    last = this;
  }
  start() {
    this.state = 'recording';
    this.dispatchEvent(new Event('start'));
  }
  pause() {
    this.state = 'paused';
    this.dispatchEvent(new Event('pause'));
  }
  resume() {
    this.state = 'recording';
    this.dispatchEvent(new Event('resume'));
  }
  stop() {
    this.state = 'inactive';
    this.dispatchEvent(Object.assign(new Event('dataavailable'), { data: new Blob(['voice']) }));
    this.dispatchEvent(new Event('stop'));
  }
}
let last: FakeRecorder;
let track: FakeTrack;

beforeEach(() => {
  track = new FakeTrack();
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] };
  vi.stubGlobal('MediaRecorder', FakeRecorder);
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: async () => stream } });
});
afterEach(() => vi.unstubAllGlobals());

describe('Recorder', () => {
  it('Finish returns the take and goes back to idle', async () => {
    const r = new Recorder();
    await r.start();
    expect(r.getState()).toBe('recording');
    const take = await r.stop();
    expect(await take.audio.text()).toBe('voice');
    expect(r.getState()).toBe('idle');
    expect(track.stopped).toBe(true); // mic released
  });

  it('keeps the take when the mic is lost mid-recording, and Finish still returns it', async () => {
    const r = new Recorder();
    await r.start();
    track.dispatchEvent(new Event('ended')); // e.g. another app took the microphone
    await Promise.resolve(); // let the stop handler finish
    await new Promise((res) => setTimeout(res, 0));
    expect(r.getState()).toBe('interrupted');
    const take = await r.stop();
    expect(await take.audio.text()).toBe('voice');
    expect(r.getState()).toBe('idle');
  });

  it('keeps a note per step, trimmed, with "" for steps without one', async () => {
    const r = new Recorder();
    await r.start();
    (r as unknown as { time: () => number }).time = () => 1000;
    r.pause(); // step 2 starts at 1000
    r.setNote(0, '  Subtract 3 from both sides ');
    r.setNote(5, 'no such step'); // ignored
    expect(r.note(0)).toBe('  Subtract 3 from both sides ');
    const take = await r.stop();
    expect(take.steps).toEqual([0]); // the stop is at 1000 too (clock stubbed), so step 2 is empty and dropped
    expect(take.notes).toEqual(['Subtract 3 from both sides']);
  });

  it('pauses when the mic is muted (a phone call), which also starts a new step', async () => {
    const r = new Recorder();
    await r.start();
    track.dispatchEvent(new Event('mute'));
    expect(r.getState()).toBe('paused');
    expect(last.state).toBe('paused');
  });

  it('leaving the screen throws the take away without an "interrupted" message', async () => {
    const r = new Recorder();
    await r.start();
    r.cancel();
    await new Promise((res) => setTimeout(res, 0));
    expect(r.getState()).not.toBe('interrupted');
    expect(track.stopped).toBe(true);
  });
});
