import type { RefObject } from 'preact';

/** The 4:3 notebook board, as large as the space allows, with the canvas on top. */
export function BoardFrame(props: { canvasRef: RefObject<HTMLCanvasElement | null>; label: string; onPointerDown?: () => void }) {
  return (
    <div class="min-h-0 min-w-0 flex-1 p-2 sm:p-4" onPointerDown={props.onPointerDown}>
      <div class="board-fit">
        {/* The board never mirrors, even in Arabic: only the UI around it flips. */}
        <div class="board" dir="ltr">
          <canvas
            ref={props.canvasRef}
            class="absolute inset-0 size-full touch-none select-none"
            role="img"
            aria-label={props.label}
          />
        </div>
      </div>
    </div>
  );
}
