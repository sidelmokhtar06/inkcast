import { describe, expect, it } from 'vitest';
import { RecordingClock, formatTime } from './clock';

describe('RecordingClock', () => {
  it('is 0 before it starts', () => {
    expect(new RecordingClock().elapsed(5000)).toBe(0);
  });

  it('counts from the start event, not from earlier', () => {
    const c = new RecordingClock();
    c.start(1000);
    expect(c.elapsed(3500)).toBe(2500);
  });

  it('does not count paused time', () => {
    const c = new RecordingClock();
    c.start(0);
    c.pause(2000);
    expect(c.elapsed(9000)).toBe(2000); // frozen while paused
    c.resume(10_000);
    expect(c.elapsed(11_000)).toBe(3000);
  });

  it('ignores a double pause or resume', () => {
    const c = new RecordingClock();
    c.start(0);
    c.pause(1000);
    c.pause(5000);
    c.resume(6000);
    c.resume(8000);
    expect(c.elapsed(7000)).toBe(2000);
  });
});

describe('formatTime', () => {
  it('shows minutes and two-digit seconds', () => {
    expect(formatTime(0)).toBe('0:00');
    expect(formatTime(83_500)).toBe('1:23');
    expect(formatTime(600_000)).toBe('10:00');
  });
});
