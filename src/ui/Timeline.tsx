import type { RefObject } from 'preact';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-highlight';

/**
 * The lesson's timeline, cut into one segment per step. A see-through range input sits on top for
 * seeking. The fill is painted by paintTimeline() from the frame loop, never through Preact state.
 */
export function Timeline(props: {
  steps: readonly number[];
  duration: number;
  label: string;
  rangeRef: RefObject<HTMLInputElement | null>;
  barRef: RefObject<HTMLDivElement | null>;
  onSeek: (ms: number) => void;
}) {
  const { steps, duration } = props;
  return (
    // Time runs left to right in every language, like the board.
    <div dir="ltr" class="relative h-11 min-w-0 flex-1">
      <div ref={props.barRef} aria-hidden="true" class="absolute inset-x-0 top-1/2 flex h-2 -translate-y-1/2 gap-1">
        {steps.map((start, i) => (
          <span
            key={start}
            class="relative h-full overflow-hidden rounded-full bg-paper/25"
            style={{ flexGrow: (steps[i + 1] ?? duration) - start, flexBasis: 0 }}
          >
            <span class="absolute inset-y-0 start-0 w-0 bg-highlight" />
          </span>
        ))}
      </div>
      <input
        ref={props.rangeRef}
        type="range"
        min={0}
        max={duration}
        step={1}
        defaultValue="0"
        aria-label={props.label}
        onInput={(e) => props.onSeek(Number(e.currentTarget.value))}
        class={`timeline-range absolute inset-0 h-11 w-full rounded-full ${FOCUS}`}
      />
    </div>
  );
}

/** Fill each segment up to time ms (called every frame while playing). */
export function paintTimeline(bar: HTMLDivElement, steps: readonly number[], duration: number, ms: number): void {
  const segs = bar.children;
  for (let i = 0; i < segs.length; i++) {
    const start = steps[i]!;
    const end = steps[i + 1] ?? duration;
    const f = Math.min(1, Math.max(0, (ms - start) / (end - start || 1)));
    const fill = segs[i]!.firstElementChild as HTMLElement;
    const w = `${(f * 100).toFixed(2)}%`;
    if (fill.style.width !== w) fill.style.width = w;
  }
}
