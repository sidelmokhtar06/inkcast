import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'preact/compat';
import { Board, SCALE } from '../engine/board';
import { StrokeSmoother, attachCapture } from '../engine/capture';
import { formatTime } from '../engine/clock';
import { Recorder, complete, micPermission, type QuestionDraft, type RecorderState, type Take } from '../engine/recorder';
import { PALETTE, Renderer, inkColor } from '../engine/render';
import { fill, t } from '../i18n';
import { BackButton } from '../ui/BackButton';
import { BoardFrame } from '../ui/BoardFrame';
import { Icon } from '../ui/Icon';
import { focusOnMount } from '../ui/focus';

type Tool = 'pen' | 'eraser';

const PEN_WIDTH = 6 * SCALE; // on the 1000-unit page: ~2 px on a 360 px phone, never a hairline
const INK_NAMES = ['ink.graphite', 'ink.red', 'ink.blue', 'ink.green'] as const;
const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-highlight';

export function Studio(props: { onDone: (take: Take) => void; onBack: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const timerRef = useRef<HTMLSpanElement>(null);
  const board = useMemo(() => new Board(), []);
  const recorder = useMemo(() => new Recorder(), []);
  const [tool, setTool] = useState<Tool>('pen');
  const [color, setColor] = useState(0);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [askMic, setAskMic] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  useEscape(paletteOpen, () => setPaletteOpen(false));
  const canUndo = useSyncExternalStore(board.subscribe, board.canUndo);
  const page = useSyncExternalStore(board.subscribe, board.page);
  const pageCount = useSyncExternalStore(board.subscribe, board.pageCount);
  const canAddPage = useSyncExternalStore(board.subscribe, board.canAddPage);
  // True while the pen is down: no page flip in the middle of a stroke (the board blocks it mid-erase).
  const penDown = useRef(false);
  const flip = (n: number) => {
    if (!penDown.current) board.showPage(n);
  };
  const rec = useSyncExternalStore(recorder.subscribe, recorder.getState);
  const live = rec === 'recording' || rec === 'paused';
  useEscape(noteOpen && rec === 'paused', () => setNoteOpen(false));

  // Pointer handlers run outside Preact's render cycle; they read the current tool from this ref.
  const current = useRef({ tool, color });
  current.current = { tool, color };

  useEffect(() => {
    const canvas = canvasRef.current!;
    const renderer = new Renderer(canvas, () => board.strokes);
    const ro = new ResizeObserver(() => renderer.resize());
    ro.observe(canvas);
    const unsubscribe = board.subscribe(() => renderer.requestRedraw());
    board.onOp = recorder.log; // every board change is logged with its recording time

    // The stroke being drawn lives here, never in component state.
    let smoother: StrokeSmoother | null = null;
    let points: number[] = [];
    let times: number[] = [];
    let strokeColor = 0;
    let erasing = false;
    const showRing = () => renderer.setRing(board.eraserAt());

    const detach = attachCapture(canvas, {
      down(x, y) {
        setPaletteOpen(false);
        if (current.current.tool === 'eraser') {
          erasing = true;
          board.eraseStart(x, y, recorder.time());
          showRing();
          renderer.requestRedraw();
          return;
        }
        strokeColor = current.current.color;
        penDown.current = true;
        smoother = new StrokeSmoother();
        smoother.push(x, y);
        points = [x, y];
        times = [recorder.time()];
        renderer.beginLive(strokeColor, PEN_WIDTH, x, y);
      },
      move(x, y) {
        if (erasing) {
          board.eraseMove(x, y, recorder.time());
          showRing();
          renderer.requestRedraw(); // moves the ring even when nothing is cut
          return;
        }
        if (!smoother) return;
        const p = smoother.push(x, y);
        if (!p) return;
        points.push(...p);
        times.push(recorder.time());
        renderer.extendLive(...p);
      },
      up() {
        if (erasing) {
          erasing = false;
          board.eraseEnd();
          renderer.setRing(null);
          renderer.requestRedraw();
          return;
        }
        if (!smoother) return;
        const p = smoother.finish();
        if (p) {
          points.push(...p);
          times.push(recorder.time());
        }
        board.addStroke(strokeColor, PEN_WIDTH, points, times);
        renderer.endLive();
        smoother = null;
        penDown.current = false;
      },
    });

    // Keys for teachers on a laptop: Ctrl/Cmd+Z undo, PageUp/PageDown flip, N new page.
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        board.undo();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey || penDown.current) return;
      if (e.key === 'PageUp') board.showPage(board.page() - 1);
      else if (e.key === 'PageDown') board.showPage(Math.min(board.page() + 1, board.pageCount() - 1));
      else if (e.key.toLowerCase() === 'n' && board.canAddPage()) board.showPage(board.pageCount());
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);

    return () => {
      window.removeEventListener('keydown', onKey);
      detach();
      unsubscribe();
      ro.disconnect();
      renderer.destroy();
      board.onOp = null;
      recorder.cancel(); // leaving the screen releases the microphone
    };
  }, [board, recorder]);

  // Protect a take in progress: pause when the app goes to the background (a call, the home
  // button, the screen locking), and ask before the tab is closed or reloaded.
  const unsaved = live || rec === 'interrupted';
  useEffect(() => {
    if (!unsaved) return;
    const onHide = () => {
      if (document.hidden) recorder.pause();
    };
    const onLeave = (e: BeforeUnloadEvent) => e.preventDefault(); // the browser shows its own "Leave site?"
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('beforeunload', onLeave);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('beforeunload', onLeave);
    };
  }, [unsaved, recorder]);

  // The timer text is written straight to the DOM each frame, not re-rendered through Preact.
  useEffect(() => {
    if (!live) return;
    let raf = 0;
    const tick = () => {
      const text = formatTime(recorder.time());
      if (timerRef.current && timerRef.current.textContent !== text) timerRef.current.textContent = text;
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [live, recorder]);

  async function onRecord() {
    if (rec === 'recording') return recorder.pause();
    if (rec === 'paused') return recorder.resume();
    if (rec !== 'idle') return;
    // Explain why first, unless the browser says the mic is already allowed.
    if ((await micPermission()) === 'granted') void recorder.start();
    else setAskMic(true);
  }

  async function onFinish() {
    props.onDone(await recorder.stop());
  }

  const recordLabel = rec === 'recording' ? t('studio.pause') : rec === 'paused' ? t('studio.resume') : t('studio.record');

  return (
    <main class="flex h-dvh flex-col bg-desk landscape:flex-row">
      <div class="flex min-h-0 min-w-0 flex-1 flex-col">
        <header class="flex min-h-14 items-center gap-3 px-4 pt-[env(safe-area-inset-top)]">
          {/* For screen readers only: the board needs the space, and the status already says it visually. */}
          <h1 class="sr-only">{t('library.record')}</h1>
          {/* No way back mid-recording: Finish is the way out, so nothing is lost by a stray tap. */}
          {!live && rec !== 'starting' && rec !== 'stopping' && rec !== 'interrupted' && <BackButton onClick={props.onBack} />}
          <Status
            state={rec}
            nextStep={recorder.stepCount()}
            noted={
              recorder.note(recorder.stepCount() - 2).trim() !== '' || recorder.question(recorder.stepCount() - 2) !== null
            }
            onNote={() => setNoteOpen(true)}
          />
          {live && (
            <span ref={timerRef} dir="ltr" class="font-semibold tabular-nums">
              0:00
            </span>
          )}
          <span class="flex-1" />
          {live && (
            <button
              type="button"
              onClick={onFinish}
              class={`h-11 rounded-full bg-navy px-5 font-semibold text-paper ${FOCUS}`}
            >
              {t('studio.finish')}
            </button>
          )}
        </header>
        <BoardFrame canvasRef={canvasRef} label={t('studio.board')} />

        {/* Pages run left to right like the board itself, so this row never mirrors in RTL. */}
        <nav aria-label={t('studio.pages')} dir="ltr" class="flex items-center justify-center gap-1 px-4 pt-1">
          <ToolButton label={t('studio.prevPage')} disabled={page === 0} onClick={() => flip(page - 1)} plain>
            <path d="M15 5l-7 7 7 7" />
          </ToolButton>
          <span aria-live="polite" class="min-w-24 text-center font-semibold tabular-nums">
            {fill(t('studio.page'), { n: String(page + 1), m: String(pageCount) })}
          </span>
          <ToolButton label={t('studio.nextPage')} disabled={page >= pageCount - 1} onClick={() => flip(page + 1)} plain>
            <path d="M9 5l7 7-7 7" />
          </ToolButton>
          <button
            type="button"
            disabled={!canAddPage}
            onClick={() => flip(pageCount)}
            class={`ms-2 flex h-11 items-center gap-1.5 rounded-full bg-kraft px-4 font-semibold disabled:opacity-40 ${FOCUS}`}
          >
            <Icon class="size-5">
              <path d="M12 5v14 M5 12h14" />
            </Icon>
            {t('studio.newPage')}
          </button>
        </nav>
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
          <ToolButton label={t('studio.eraser')} pressed={tool === 'eraser'} onClick={() => setTool('eraser')}>
            <path d="M9 20h11 M4 15l9-9 5 5-7 7-3 2z M9 10l5 5" />
          </ToolButton>

          {/* One colour button that opens the 4 inks: keeps the bar short enough for a 360 px phone. */}
          <div class="relative">
            <button
              type="button"
              aria-label={`${t('studio.colour')}: ${t(INK_NAMES[color]!)}`}
              aria-expanded={paletteOpen}
              onClick={() => setPaletteOpen(!paletteOpen)}
              class={`grid size-11 place-items-center rounded-full ${FOCUS}`}
            >
              <span class="size-7 rounded-full border-2 border-paper" style={{ background: inkColor(color) }} />
            </button>
            {paletteOpen && (
              <div class="absolute inset-x-0 bottom-full mb-3 flex justify-center landscape:start-auto landscape:end-full landscape:inset-y-0 landscape:mb-0 landscape:me-3 landscape:items-center">
                <div class="flex gap-1 rounded-[28px] bg-navy p-1.5 landscape:flex-col">
                  {PALETTE.map((_, i) => (
                    <button
                      type="button"
                      key={i}
                      aria-label={t(INK_NAMES[i]!)}
                      aria-pressed={color === i}
                      onClick={() => {
                        setColor(i);
                        setTool('pen');
                        setPaletteOpen(false);
                      }}
                      class={`grid size-11 place-items-center rounded-full ${FOCUS}`}
                    >
                      {/* The chosen ink shows a tick (a shape), not just a different look. */}
                      <span class="grid size-7 place-items-center rounded-full border-2 border-paper" style={{ background: inkColor(i) }}>
                        {color === i && (
                          <Icon class="size-4">
                            <path d="M5 12l5 5 9-10" />
                          </Icon>
                        )}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          <ToolButton label={t('studio.undo')} disabled={!canUndo} onClick={() => board.undo()}>
            <path d="M9 14L4 9l5-5 M4 9h10a6 6 0 010 12h-3" />
          </ToolButton>

          <span aria-hidden="true" class="mx-1 h-6 w-px bg-paper/30 landscape:mx-0 landscape:my-1 landscape:h-px landscape:w-6" />

          <button
            type="button"
            aria-label={recordLabel}
            title={recordLabel}
            disabled={rec === 'starting' || rec === 'stopping'}
            onClick={onRecord}
            class={`grid size-[68px] place-items-center rounded-full bg-highlight text-navy disabled:opacity-60 ${FOCUS}`}
          >
            {rec === 'recording' ? (
              <Icon class="size-7" filled>
                <path d="M8 5h2v14H8z M14 5h2v14h-2z" />
              </Icon>
            ) : (
              <span class="size-6 rounded-full bg-record" />
            )}
          </button>
        </div>
      </div>

      {noteOpen && rec === 'paused' && (
        <StepSheet
          step={recorder.stepCount() - 1}
          note={recorder.note(recorder.stepCount() - 2)}
          onNote={(text) => recorder.setNote(recorder.stepCount() - 2, text)}
          question={recorder.question(recorder.stepCount() - 2)}
          onQuestion={(q) => recorder.setQuestion(recorder.stepCount() - 2, q)}
          onClose={() => setNoteOpen(false)}
        />
      )}
      {askMic && (
        <Sheet
          title={t('mic.title')}
          body={t('mic.why')}
          primary={t('mic.allow')}
          onPrimary={() => {
            setAskMic(false);
            void recorder.start();
          }}
          secondary={t('mic.notNow')}
          onSecondary={() => setAskMic(false)}
        />
      )}
      {rec === 'denied' && (
        <Sheet
          title={t('mic.blockedTitle')}
          body={t('mic.blockedHow')}
          primary={t('mic.retry')}
          onPrimary={() => {
            recorder.reset();
            void recorder.start();
          }}
          secondary={t('mic.close')}
          onSecondary={() => recorder.reset()}
        />
      )}
      {rec === 'failed' && (
        <Sheet
          title={t('mic.failedTitle')}
          body={t('mic.failed')}
          primary={t('mic.retry')}
          onPrimary={() => {
            recorder.reset();
            void recorder.start();
          }}
          secondary={t('mic.close')}
          onSecondary={() => recorder.reset()}
        />
      )}
      {rec === 'interrupted' && (
        <Sheet title={t('mic.lostTitle')} body={t('mic.lost')} primary={t('mic.lostSave')} onPrimary={onFinish} />
      )}
      {rec === 'unsupported' && (
        <Sheet
          title={t('mic.unsupportedTitle')}
          body={t('mic.unsupported')}
          primary={t('mic.close')}
          onPrimary={() => recorder.reset()}
        />
      )}
    </main>
  );
}

/** Recording state as an icon + words, never colour alone. */
/**
 * Recording state as an icon + words, never colour alone. While paused after a step, the status is
 * also the way to add a note for that step (it teaches that pausing is how a lesson gets its steps).
 */
function Status(props: { state: RecorderState; nextStep: number; noted: boolean; onNote: () => void }) {
  if (props.state === 'recording') {
    return (
      <span class="flex items-center gap-2 font-semibold">
        <span class="size-3 rounded-full bg-record" aria-hidden="true" />
        {t('studio.recording')}
      </span>
    );
  }
  if (props.state === 'paused') {
    const pauseIcon = (
      <Icon class="size-4 shrink-0" filled>
        <path d="M8 5h2v14H8z M14 5h2v14h-2z" />
      </Icon>
    );
    if (props.nextStep < 2) {
      return (
        <span class="flex items-center gap-2">
          {pauseIcon}
          <span class="flex flex-col leading-tight">
            <span class="font-semibold">{t('studio.paused')}</span>
            <span class="text-sm text-muted">{fill(t('studio.pausedStep'), { n: String(props.nextStep) })}</span>
          </span>
        </span>
      );
    }
    const done = String(props.nextStep - 1);
    return (
      <button
        type="button"
        onClick={props.onNote}
        class={`-ms-2 flex min-h-11 items-center gap-2 rounded-[12px] px-2 text-start ${FOCUS}`}
      >
        {pauseIcon}
        <span class="flex flex-col leading-tight">
          <span class="font-semibold">{t('studio.paused')}</span>
          <span class="flex items-center gap-1 text-sm text-muted">
            {fill(t('studio.stepDone'), { n: done })} ·{' '}
            <span class="font-semibold text-navy underline underline-offset-2">
              {props.noted ? t('studio.editNote') : t('studio.addNote')}
            </span>
            {props.noted && (
              <Icon class="size-4 text-navy">
                <path d="M5 12l5 5 9-10" />
              </Icon>
            )}
          </span>
        </span>
      </button>
    );
  }
  return <span class="text-muted">{t('studio.ready')}</span>;
}

function ToolButton(props: {
  label: string;
  pressed?: boolean;
  disabled?: boolean;
  plain?: boolean; // on the desk, not the navy toolbar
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
      class={`grid size-11 place-items-center rounded-full aria-pressed:bg-paper aria-pressed:text-navy disabled:opacity-40 ${props.plain ? 'text-navy' : ''} ${FOCUS}`}
    >
      <Icon class="size-6">{props.children}</Icon>
    </button>
  );
}

/**
 * While a sheet or menu is open: Escape closes it, and closing gives focus back to whatever had it
 * before (the button that opened it), so keyboard and screen reader users don't lose their place.
 */
function useEscape(open: boolean, close: () => void): void {
  // Read during render, before the sheet moves focus to its first field.
  const opener = useRef<HTMLElement | null>(null);
  if (open && !opener.current) opener.current = document.activeElement as HTMLElement | null;
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      close();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      opener.current?.focus();
      opener.current = null;
    };
  }, [open]);
}

const NO_QUESTION: QuestionDraft = { question: '', choices: ['', '', ''], answer: 0, hint: '', explain: '' };

/**
 * What the teacher can add to a finished step, both optional: a note students read under the board,
 * and a question the lesson stops to ask at the end of the step.
 */
function StepSheet(props: {
  step: number;
  note: string;
  onNote: (text: string) => void;
  question: QuestionDraft | null;
  onQuestion: (q: QuestionDraft | null) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState(props.question);
  const change = (next: QuestionDraft | null) => {
    setQ(next);
    props.onQuestion(next);
  };
  const input = `h-12 w-full rounded-[12px] border-2 border-navy/20 bg-desk px-3 ${FOCUS}`;
  return (
    <div class="fixed inset-0 z-10 flex items-end justify-center bg-navy/40" role="presentation" onClick={props.onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="note-title"
        onClick={(e) => e.stopPropagation()}
        class="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-[18px] bg-paper p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            props.onClose();
          }}
        >
          <label id="note-title" for="step-note" class="text-xl font-semibold">
            {fill(t('studio.noteFor'), { n: String(props.step) })}
          </label>
          <p class="mt-2 text-muted">{t('studio.noteHelp')}</p>
          <input
            id="step-note"
            type="text"
            dir="auto"
            ref={focusOnMount}
            maxLength={200}
            defaultValue={props.note}
            onInput={(e) => props.onNote(e.currentTarget.value)}
            class={`mt-4 ${input}`}
          />

          {q === null ? (
            <button
              type="button"
              onClick={() => change({ ...NO_QUESTION, choices: [...NO_QUESTION.choices] })}
              class={`mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-full bg-kraft px-5 font-semibold ${FOCUS}`}
            >
              <Icon class="size-5">
                <path d="M12 5v14 M5 12h14" />
              </Icon>
              {t('studio.addQuestion')}
            </button>
          ) : (
            <fieldset class="mt-6 flex flex-col gap-3">
              <legend class="text-xl font-semibold">{t('studio.questionLabel')}</legend>
              <p class="text-muted">{t('studio.questionHelp')}</p>
              <input
                type="text"
                dir="auto"
                maxLength={300}
                aria-label={t('studio.questionLabel')}
                value={q.question}
                onInput={(e) => change({ ...q, question: e.currentTarget.value })}
                class={input}
              />
              {q.choices.map((choice, i) => (
                <div key={i} class="flex items-center gap-2">
                  {/* The right answer is marked with a radio (a shape), and says so in words. */}
                  <label class={`grid size-11 shrink-0 place-items-center rounded-full ${FOCUS}`}>
                    <input
                      type="radio"
                      name="right-answer"
                      checked={q.answer === i}
                      onChange={() => change({ ...q, answer: i })}
                      aria-label={fill(t('studio.markRight'), { n: String(i + 1) })}
                      class="size-6 accent-navy"
                    />
                  </label>
                  <input
                    type="text"
                    dir="auto"
                    maxLength={200}
                    aria-label={fill(t('studio.answerN'), { n: String(i + 1) })}
                    placeholder={fill(t('studio.answerN'), { n: String(i + 1) })}
                    value={choice}
                    onInput={(e) => {
                      const choices = q.choices.slice();
                      choices[i] = e.currentTarget.value;
                      change({ ...q, choices });
                    }}
                    class={input}
                  />
                  {q.answer === i && <span class="shrink-0 font-semibold">✓ {t('studio.rightTag')}</span>}
                </div>
              ))}
              {q.choices.length < 4 && (
                <button
                  type="button"
                  onClick={() => change({ ...q, choices: [...q.choices, ''] })}
                  class={`flex h-11 items-center gap-2 self-start rounded-full px-3 font-semibold ${FOCUS}`}
                >
                  <Icon class="size-5">
                    <path d="M12 5v14 M5 12h14" />
                  </Icon>
                  {t('studio.anotherAnswer')}
                </button>
              )}
              <input
                type="text"
                dir="auto"
                maxLength={300}
                aria-label={t('studio.hint')}
                placeholder={t('studio.hint')}
                value={q.hint}
                onInput={(e) => change({ ...q, hint: e.currentTarget.value })}
                class={input}
              />
              <input
                type="text"
                dir="auto"
                maxLength={300}
                aria-label={t('studio.explain')}
                placeholder={t('studio.explain')}
                value={q.explain}
                onInput={(e) => change({ ...q, explain: e.currentTarget.value })}
                class={input}
              />
              {complete(q, 0) === null && <p class="text-muted">{t('studio.questionIncomplete')}</p>}
              <button
                type="button"
                onClick={() => change(null)}
                class={`h-11 self-start rounded-full px-3 font-semibold text-wrong underline underline-offset-4 ${FOCUS}`}
              >
                {t('studio.removeQuestion')}
              </button>
            </fieldset>
          )}

          <button type="submit" class={`mt-6 h-12 w-full rounded-full bg-navy px-5 font-semibold text-paper ${FOCUS}`}>
            {t('studio.noteDone')}
          </button>
        </form>
      </div>
    </div>
  );
}

/** Bottom sheet with a short message and one or two actions. */
function Sheet(props: {
  title: string;
  body: string;
  primary: string;
  onPrimary: () => void;
  secondary?: string;
  onSecondary?: () => void;
}) {
  return (
    <div class="fixed inset-0 z-10 flex items-end justify-center bg-navy/40" role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="sheet-title"
        class="w-full max-w-md rounded-t-[18px] bg-paper p-6 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
      >
        <h2 id="sheet-title" class="text-xl font-semibold">
          {props.title}
        </h2>
        <p class="mt-2 text-muted">{props.body}</p>
        <div class="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            ref={focusOnMount}
            onClick={props.onPrimary}
            class={`h-12 flex-1 rounded-full bg-navy px-5 font-semibold text-paper ${FOCUS}`}
          >
            {props.primary}
          </button>
          {props.secondary && (
            <button
              type="button"
              onClick={props.onSecondary}
              class={`h-12 flex-1 rounded-full bg-kraft px-5 font-semibold ${FOCUS}`}
            >
              {props.secondary}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
