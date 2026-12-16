// The pitch in numbers: how big a lesson would be as a video. We compare with 360p online video at
// about 5 MB a minute (~700 kbit/s), a LOW quality on purpose, so the claim holds; most phone
// video is far bigger.
export const VIDEO_MB_PER_MINUTE = 5;

export function videoMb(durationMs: number): number {
  return (durationMs / 60_000) * VIDEO_MB_PER_MINUTE;
}

/** "0.4", "3.2", "48": one decimal under 10 MB, whole numbers above. */
export function mb(n: number): string {
  return n < 10 ? n.toFixed(1) : String(Math.round(n));
}
