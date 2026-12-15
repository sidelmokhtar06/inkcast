import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'preact/compat';
import { BOARD_W, Board, SCALE } from '../engine/board';
import { StrokeSmoother, attachCapture } from '../engine/capture';
import { PALETTE, Renderer } from '../engine/render';
import { t } from '../i18n';

type Tool = 'pen' | 'eraser';

const PEN_WIDTH = 4 * SCALE;
const ERASER_CSS_RADIUS = 14; // finger-sized on screen, whatever size the board is drawn at
const INK_NAMES = ['ink.graphite', 'ink.red', 'ink.blue', 'ink.green'] as const;

export function Studio() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const board = useMemo(() => new Board(), []);
  const [tool, setTool] = useState<Tool>('pen');
  const [color, setColor] = useState(0);
  const canUndo = useSyncExternalStore(board.subscribe, board.canUndo);

  // Pointer handlers run outside Preact's render cycle; they read the current tool from this ref.
  const current = useRef({ tool, color });
  current.current = { tool, color };

  useEffect(() => {
    const canvas = canvasRef.current!;
    const renderer = new Renderer(canvas, () => board.strokes);
    const ro = new ResizeObserver(() => renderer.resize());
    ro.observe(canvas);
    const unsubscribe = board.subscribe(() => renderer.requestRedraw());

    // The stroke being drawn lives here, never in component state.
    let smoother: StrokeSmoother | null = null;
    let points: number[] = [];
    let strokeColor = 0;
    let eraserRadius = 0;

    const detach = attachCapture(canvas, {
      down(x, y) {
        if (current.current.tool === 'eraser') {
          eraserRadius = (ERASER_CSS_RADIUS * BOARD_W * SCALE) / canvas.clientWidth;
          board.eraseAt(x, y, eraserRadius);
          return;
        }
        strokeColor = current.current.color;
        smoother = new StrokeSmoother();
        smoother.push(x, y);
        points = [x, y];
        renderer.beginLive(strokeColor, PEN_WIDTH, x, y);
      },
      move(x, y) {
        if (!smoother) return board.eraseAt(x, y, eraserRadius);
        const p = smoother.push(x, y);
        if (!p) return;
        points.push(...p);
        renderer.extendLive(...p);
      },
      up() {
        if (!smoother) return board.endErase();
        const p = smoother.finish();
        if (p) points.push(...p);
        board.addStroke(strokeColor, PEN_WIDTH, points);
        renderer.endLive();
        smoother = null;
      },
    });

    // Ctrl/Cmd+Z for teachers on a laptop.
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        board.undo();
      }
    };
    window.addEventListener('keydown', onKey);

    return () => {
      window.removeEventListener('keydown', onKey);
      detach();
      unsubscribe();
      ro.disconnect();
      renderer.destroy();
    };
  }, [board]);

  return (
    <main class="flex h-dvh flex-col bg-desk landscape:flex-row">
      <div class="min-h-0 min-w-0 flex-1 p-2 sm:p-4">
        <div class="board-fit">
          {/* The board never mirrors, even in Arabic: only the UI around it flips. */}
          <div class="board" dir="ltr">
            <canvas
              ref={canvasRef}
              class="absolute inset-0 size-full touch-none select-none"
              role="img"
              aria-label={t('studio.board')}
            />
          </div>
        </div>
      </div>

      {/* Tools run along the short side of the screen: bottom in portrait, side in landscape. */}
      <div class="flex justify-center p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] landscape:items-center landscape:pb-2">
        <div
          role="toolbar"
          aria-label={t('studio.tools')}
          class="flex items-center gap-1 rounded-[28px] bg-navy p-1.5 text-paper landscape:flex-col"
        >
          <ToolButton label={t('studio.pen')} pressed={tool === 'pen'} onClick={() => setTool('pen')}>
            <path d="M4 20l1-4L16 5l3 3L8 19z M14 7l3 3" />
          </ToolButton>
          <ToolButton
            label={t('studio.eraser')}
            pressed={tool === 'eraser'}
            onClick={() => setTool('eraser')}
          >
            <path d="M9 20h11 M4 15l9-9 5 5-7 7-3 2z M9 10l5 5" />
          </ToolButton>

          <Divider />
          {PALETTE.map((hex, i) => (
            <button
              type="button"
              key={hex}
              aria-label={t(INK_NAMES[i]!)}
              aria-pressed={tool === 'pen' && color === i}
              onClick={() => {
                setColor(i);
                setTool('pen');
              }}
              class="grid size-11 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-highlight"
            >
              {/* Selected colour shows a tick (a shape), not just a different look. */}
              <span
                class="grid size-7 place-items-center rounded-full border-2 border-paper"
                style={{ background: hex }}
              >
                {tool === 'pen' && color === i && <Icon class="size-4"><path d="M5 12l5 5 9-10" /></Icon>}
              </span>
            </button>
          ))}
          <Divider />

          <ToolButton label={t('studio.undo')} disabled={!canUndo} onClick={() => board.undo()}>
            <path d="M9 14L4 9l5-5 M4 9h10a6 6 0 010 12h-3" />
          </ToolButton>
        </div>
      </div>
    </main>
  );
}

function ToolButton(props: {
  label: string;
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ComponentChildren;
}) {
  return (
    <button
      type="button"
      aria-label={props.label}
      title={props.label}
      aria-pressed={props.pressed}
      disabled={props.disabled}
      onClick={props.onClick}
      class="grid size-11 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-highlight aria-pressed:bg-paper aria-pressed:text-navy disabled:opacity-40"
    >
      <Icon class="size-6">{props.children}</Icon>
    </button>
  );
}

function Icon(props: { class: string; children: ComponentChildren }) {
  return (
    <svg
      viewBox="0 0 24 24"
      class={props.class}
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      {props.children}
    </svg>
  );
}

function Divider() {
  return <span aria-hidden="true" class="mx-1 h-6 w-px bg-paper/30 landscape:mx-0 landscape:my-1 landscape:h-px landscape:w-6" />;
}
