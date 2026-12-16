import type { ComponentChildren } from 'preact';
import { useEffect, useMemo, useRef, useState } from 'preact/compat';
import { formatTime } from '../engine/clock';
import type { Lesson, Localized } from '../engine/format/types';
import { nextCheckpoint } from '../engine/checkpoints';
import { Playback } from '../engine/playback';
import { cleanSteps, resumePoint, stepAt, stepRange } from '../engine/steps';
import { toLesson, toVoice } from '../engine/timemap';
import { getProgress, saveProgress } from '../store/db';
import { VOICE_LANGS, currentLang, fill, pick, pickLang, t } from '../i18n';
import { BackButton } from '../ui/BackButton';
import { ContrastToggle } from '../ui/ContrastToggle';
import { BoardFrame } from '../ui/BoardFrame';
import { Icon } from '../ui/Icon';
import { Timeline, paintTimeline } from '../ui/Timeline';
import { CheckpointCard } from '../ui/CheckpointCard';
import { focusOnMount } from '../ui/focus';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-highlight';
const SPEEDS = [0.75, 1, 1.25];

/**
 * Watches a lesson. Step mode (on by default) stops the voice at the end of each step, so a
 * student can copy the board or think before going on.
 */
export function Player(props: { lesson: Lesson; onBack: () => void; onAddVoice: () => void }) {
  const { manifest, ops } = props.lesson;
  const tracks = manifest.tracks; // decode() guarantees at least one, each with its audio
  // The voice: the app's language if the lesson has it, else the teacher's first voice.
  const [voice, setVoice] = useState(() => Math.max(0, tracks.findIndex((v) => v.lang === currentLang())));
  const track = tracks[voice] ?? tracks[0]!;
  const trackRef = useRef(track);
  trackRef.current = track;
  const duration = manifest.duration;
  const steps = useMemo(() => cleanSteps(manifest.steps, duration), [props.lesson]);
  // The teacher's step notes, in the voice's language if there, else whichever language there is.
  // Lined up with the cleaned steps (an empty step's note can't be shown, so it's skipped).
  const notes = useMemo(() => {
    const byLang = manifest.captions;
    const lang = byLang[track.lang] ? track.lang : Object.keys(byLang)[0];
    const lines = lang ? byLang[lang]! : [];
    return { lang, lines: steps.map((start) => lines[manifest.steps.lastIndexOf(start)] ?? '') };
  }, [props.lesson, voice]);
  const urls = useMemo(() => tracks.map((v) => URL.createObjectURL(props.lesson.audio[v.file]!)), [props.lesson]);
  // While switching voice: where the lesson was, and whether it was playing, to carry on there.
  const switching = useRef<{ at: number; play: boolean } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const rangeRef = useRef<HTMLInputElement>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  const playbackRef = useRef<Playback | null>(null);
  // Where the voice stops next: the end of the step (step mode) or a question (ask = its index).
  const stopAt = useRef<{ at: number; ask: number } | null>(null);
  const answered = useRef(new Set<number>()); // questions answered right: not asked again
  const checkpoints = manifest.checkpoints;

  // Coarse state only; the ink and the timeline fill are drawn straight from the frame loop.
  const [playing, setPlaying] = useState(false);
  const [step, setStep] = useState(0);
  const [done, setDone] = useState<number | null>(null); // the step that just ended in step mode
  const [asking, setAsking] = useState<number | null>(null); // the question on screen
  const [stepMode, setStepMode] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [teacherPage, setTeacherPage] = useState(0);
  const [pageCount, setPageCount] = useState(1);
  const [looking, setLooking] = useState<number | null>(null);
  const [resumed, setResumed] = useState<number | null>(null); // "Continuing from step n", until play
  const finished = useRef(false); // watched to the end at least once (stays true when rewatching)
  const stepModeRef = useRef(stepMode);
  stepModeRef.current = stepMode;

  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);

  /** Lesson time now (ms), read from the voice through its timeMap. Whole ms, so a stop point set
   *  exactly is read back exactly (no 15999.9999 that falls in the step before).
   *  The setup effect passes its own audio element: on leaving, audioRef is already cleared when the
   *  last save runs. */
  function now(audio = audioRef.current!): number {
    return Math.round(toLesson(trackRef.current.timeMap, audio.currentTime * 1000));
  }
  /** Puts the voice where it says lesson time ms. */
  function go(ms: number, audio = audioRef.current!): void {
    audio.currentTime = toVoice(trackRef.current.timeMap, ms) / 1000;
  }

  useEffect(() => {
    const audio = audioRef.current!;
    const playback = new Playback(ops, canvasRef.current!);
    playbackRef.current = playback;
    const ro = new ResizeObserver(() => playback.resize());
    ro.observe(canvasRef.current!);

    // The audio element is the clock: the ink, timeline and step all follow its currentTime, mapped
    // to lesson time through the voice's timeMap (the identity for the voice that was recorded).
    const sync = (ms: number) => {
      playback.render(ms);
      rangeRef.current!.value = String(Math.round(ms));
      paintTimeline(barRef.current!, steps, duration, ms);
      const text = formatTime(ms);
      if (timeRef.current!.textContent !== text) {
        timeRef.current!.textContent = text;
        rangeRef.current!.setAttribute('aria-valuetext', `${text} / ${formatTime(duration)}`);
      }
      // Same value = no re-render, so calling these every frame is cheap.
      setStep(stepAt(steps, ms));
      setTeacherPage(playback.page());
      setPageCount(playback.pageCount());
      setLooking(playback.lookingAt());
    };
    const draw = () => sync(now(audio));

    let raf = 0;
    /** At the stop point: stop exactly on it (the frame may have run a few ms past) and show its card. */
    const reached = (ms: number): number => {
      const stop = stopAt.current;
      if (!stop || ms < stop.at) return ms;
      stopAt.current = null;
      audio.pause();
      go(stop.at, audio);
      if (stop.ask >= 0)
        setAsking(stop.ask); // a question (it wins over the step card)
      else setDone(stepAt(steps, stop.at - 1));
      return stop.at;
    };
    const frame = () => {
      sync(reached(now(audio)));
      raf = audio.paused ? 0 : requestAnimationFrame(frame);
    };
    // The student's place, kept on the phone so they can continue after closing the app. Saved on every
    // pause (that includes each step end and question), at the end, when the app is hidden (a call, the
    // home button, the screen going off: a cheap phone may kill it after that) and when they leave.
    const save = () =>
      void saveProgress({
        id: manifest.id,
        at: finished.current && audio.ended ? 0 : now(audio),
        answered: [...answered.current],
        finished: finished.current,
      }).catch(() => {}); // storage full or blocked: they just start from the beginning next time
    const onHide = () => {
      if (document.visibilityState === 'hidden') save();
    };
    // A question at the very end: the voice ends before a frame sees it.
    const onEnded = () => {
      sync(reached(duration));
      finished.current = true;
      save();
    };
    const onPlay = () => {
      setPlaying(true);
      setResumed(null);
      setDone(null);
      setAsking(null);
      armStop();
      if (!raf) raf = requestAnimationFrame(frame);
    };
    const onPause = () => {
      if (switching.current) return; // changing voice: not a real pause
      setPlaying(false);
      draw(); // the exact stop position
      save();
    };
    // A new voice has loaded: go to the same moment of the lesson, and play on if it was playing.
    const onLoaded = () => {
      const was = switching.current;
      if (!was) return;
      switching.current = null;
      go(was.at, audio);
      if (was.play) void audio.play();
      else draw();
    };
    const onSeeked = () => {
      if (!audio.paused) armStop();
      draw();
    };
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('seeked', onSeeked);
    audio.addEventListener('ended', onEnded);
    document.addEventListener('visibilitychange', onHide);
    audio.addEventListener('loadedmetadata', onLoaded);
    draw();

    // Continue where the student left off: from the start of that step, with their answers kept.
    let gone = false;
    void getProgress(manifest.id)
      .then((p) => {
        if (gone || !p) return;
        finished.current = p.finished;
        answered.current = new Set(p.answered);
        const from = resumePoint(steps, p.at, duration);
        if (from <= 0 || !audio.paused) return;
        go(from, audio);
        playback.render(from); // show the ink at once, before the audio catches up
        setResumed(stepAt(steps, from) + 1);
      })
      .catch(() => {});

    return () => {
      cancelAnimationFrame(raf);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('seeked', onSeeked);
      audio.removeEventListener('ended', onEnded);
      document.removeEventListener('visibilitychange', onHide);
      audio.removeEventListener('loadedmetadata', onLoaded);
      gone = true;
      save(); // leaving the lesson
      ro.disconnect();
      playback.destroy();
    };
  }, [props.lesson]);

  useEffect(() => {
    const audio = audioRef.current!;
    audio.playbackRate = speed; // browsers keep the voice's pitch (preservesPitch) by default
    audio.defaultPlaybackRate = speed;
  }, [speed]);

  /**
   * Where to stop next: the next unanswered question (always, even with step mode off), or in step
   * mode the end of the step now playing (never after the last step), whichever comes first.
   */
  function armStop() {
    const ms = now();
    const i = stepAt(steps, ms);
    const stepEnd = stepModeRef.current && i < steps.length - 1 ? stepRange(steps, i, duration)[1] : Infinity;
    const q = nextCheckpoint(checkpoints, ms, answered.current);
    const qAt = q >= 0 ? checkpoints[q]!.t : Infinity;
    if (qAt <= stepEnd) stopAt.current = q >= 0 ? { at: qAt, ask: q } : null;
    else stopAt.current = { at: stepEnd, ask: -1 };
  }

  /** Lesson text (questions) in the voice's language, else any language it has. */
  const say = (l: Localized | undefined) => (l ? (l[track.lang] ?? Object.values(l)[0] ?? '') : '');

  function play() {
    playbackRef.current?.look(null); // pressing play always follows the teacher again
    void audioRef.current!.play();
  }

  function toggle() {
    if (audioRef.current!.paused) play();
    else audioRef.current!.pause();
  }

  function seek(ms: number) {
    setDone(null);
    setAsking(null);
    playbackRef.current?.look(null);
    go(ms);
    playbackRef.current?.render(ms); // show the ink at once, before the audio catches up
  }

  /** Another language: the same ink, the same moment, a different voice. */
  function chooseVoice(i: number) {
    if (i === voice) return;
    const audio = audioRef.current!;
    switching.current = { at: now(), play: !audio.paused };
    setVoice(i); // the new src loads; onLoaded carries on from the same moment
  }

  /** From the very beginning, every question asked again. */
  function startOver() {
    answered.current = new Set();
    setResumed(null);
    seek(0);
  }

  function hearAgain(i: number) {
    seek(stepRange(steps, i, duration)[0]);
    play();
  }

  /** Back to the start of this step; if it only just started (< 2 s), to the step before. */
  function prevStep() {
    const ms = now();
    const i = stepAt(steps, ms);
    seek(i > 0 && ms - steps[i]! < 2000 ? steps[i - 1]! : steps[i]!);
  }

  function nextStep() {
    const i = stepAt(steps, now());
    if (i < steps.length - 1) seek(steps[i + 1]!);
  }

  function toggleStepMode() {
    stepModeRef.current = !stepMode;
    setStepMode(!stepMode);
    if (!audioRef.current!.paused) armStop();
  }

  function lookAt(n: number) {
    const audio = audioRef.current!;
    if (!audio.paused) audio.pause();
    const p = playbackRef.current!;
    p.look(n);
    setLooking(p.lookingAt());
  }

  const shownPage = looking ?? teacherPage;
  const stepped = steps.length > 1;
  // Shown from the start in any lesson with pages, so the board doesn't shrink when page 2 appears.
  const hasPages = useMemo(() => ops.some((op) => op.kind === 'page'), [props.lesson]);
  const hasNotes = notes.lines.some((n) => n);
  // While a step's card or question shows, keep that step's note: it's what the student reads in the pause.
  const ended = done ?? (asking !== null ? stepAt(steps, checkpoints[asking]!.t - 1) : null);
  const note = notes.lines[ended ?? step] ?? '';
  const cp = asking !== null ? checkpoints[asking]! : null;

  return (
    // Portrait: board on top, controls below. Landscape (phone on its side, tablet, laptop): the board
    // takes the full height, and the title and controls sit in a column beside it.
    <main class="grid h-dvh grid-rows-[auto_minmax(0,1fr)_auto] bg-desk landscape:grid-cols-[minmax(0,1fr)_20rem] landscape:grid-rows-[auto_minmax(0,1fr)]">
      <header class="flex min-h-14 flex-wrap items-center gap-2 px-4 pt-[env(safe-area-inset-top)] landscape:col-start-2 landscape:row-start-1">
        <BackButton onClick={props.onBack} />
        <h1 lang={pickLang(manifest.title)} dir="auto" class="min-w-0 flex-1 truncate font-semibold">
          {pick(manifest.title)}
        </h1>
        <button
          type="button"
          aria-label={`${t('player.speed')}: ${speed}×`}
          title={t('player.speed')}
          onClick={() => setSpeed(SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length]!)}
          class={`h-11 min-w-14 rounded-full bg-kraft px-3 font-semibold tabular-nums ${FOCUS}`}
        >
          <span dir="ltr">{speed}×</span>
        </button>
        <ContrastToggle />
        {/* One drawing, several voices: the student picks the language they understand best. */}
        {/* Another teacher can record the same lesson in their language (AddVoice). */}
        <div class="flex basis-full flex-wrap items-center gap-2 pb-1">
          {tracks.length > 1 && (
            <div role="group" aria-label={t('player.voice')} class="flex items-center gap-2">
              <span class="text-sm font-semibold text-muted">{t('player.voice')}</span>
              <div class="flex rounded-full bg-kraft p-1">
                {tracks.map((v, i) => {
                  const info = VOICE_LANGS.find((l) => l.code === v.lang);
                  return (
                    <button
                      type="button"
                      key={v.lang}
                      lang={v.lang}
                      aria-label={info?.name ?? v.lang}
                      aria-pressed={i === voice}
                      onClick={() => chooseVoice(i)}
                      class={`h-11 min-w-11 rounded-full px-3 font-semibold aria-pressed:bg-navy aria-pressed:text-paper ${FOCUS}`}
                    >
                      {info?.short ?? v.lang.toUpperCase()}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={props.onAddVoice}
            class={`flex h-11 items-center gap-1 rounded-full px-3 text-sm font-semibold ${FOCUS}`}
          >
            <Icon class="size-5">
              <path d="M12 5v14 M5 12h14" />
            </Icon>
            {t('voice.add')}
          </button>
        </div>
      </header>

      <div class="flex min-h-0 min-w-0 flex-col landscape:col-start-1 landscape:row-span-2 landscape:row-start-1">
        {/* For screen readers, the board is described by the step's note when there is one. */}
        <BoardFrame canvasRef={canvasRef} label={note || t('studio.board')} />
      </div>
      <audio ref={audioRef} src={urls[voice]} preload="auto" />

      <div class="flex flex-col landscape:col-start-2 landscape:row-start-2 landscape:justify-center landscape:overflow-y-auto">
        {/* The step's note, for students who can't hear the voice or read better than they listen.
            Always there (even empty) in a lesson with notes, so the board never jumps. */}
        {hasNotes && (
          <p
            aria-live="polite"
            lang={notes.lang}
            dir="auto"
            class="mx-auto mt-1 min-h-[4.5rem] w-[calc(100%-1rem)] max-w-2xl rounded-[14px] bg-paper px-4 py-3 text-lg leading-6 font-semibold"
          >
            {note}
          </p>
        )}
        {/* Pages run left to right like the board. While paused, a student can look back at any page. */}
        {hasPages && (
          <nav
            aria-label={t('studio.pages')}
            dir="ltr"
            class="flex flex-wrap items-center justify-center gap-1 px-4 pt-1"
          >
            <PageArrow label={t('studio.prevPage')} disabled={shownPage === 0} onClick={() => lookAt(shownPage - 1)}>
              <path d="M15 5l-7 7 7 7" />
            </PageArrow>
            <span aria-live="polite" class="min-w-24 text-center font-semibold tabular-nums">
              {fill(t('studio.page'), {
                n: String(shownPage + 1),
                m: String(pageCount),
              })}
            </span>
            <PageArrow
              label={t('studio.nextPage')}
              disabled={shownPage >= pageCount - 1}
              onClick={() => lookAt(shownPage + 1)}
            >
              <path d="M9 5l7 7-7 7" />
            </PageArrow>
            {looking !== null && (
              <button
                type="button"
                onClick={() => lookAt(teacherPage)}
                class={`ms-2 h-11 rounded-full bg-kraft px-4 font-semibold ${FOCUS}`}
              >
                {t('player.backToLesson')}
              </button>
            )}
          </nav>
        )}

        <div class="flex flex-col items-center gap-2 p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
          {/* The card takes the place of the controls at the same height, so the board never jumps. */}
          {cp && asking !== null ? (
            <CheckpointCard
              key={asking}
              lang={track.lang}
              question={say(cp.question)}
              choices={cp.choices.map(say)}
              answer={cp.answer}
              hint={say(cp.hint)}
              explain={say(cp.explain)}
              onRight={() => answered.current.add(asking)}
              onHearAgain={() => hearAgain(stepAt(steps, cp.t - 1))}
              onContinue={play}
            />
          ) : done !== null ? (
            <section
              aria-live="polite"
              class="flex min-h-[132px] w-full max-w-2xl flex-col justify-between rounded-[18px] bg-paper p-4"
            >
              <p class="font-semibold">
                {fill(t('player.stepDone'), {
                  n: String(done + 1),
                  m: String(steps.length),
                })}
              </p>
              <div class="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => hearAgain(done)}
                  class={`flex h-12 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-kraft px-4 font-semibold ${FOCUS}`}
                >
                  <Icon class="size-5">
                    <path d="M4 12a8 8 0 108-8H8 M8 1L5 4l3 3" />
                  </Icon>
                  {t('player.hearAgain')}
                </button>
                <button
                  type="button"
                  ref={focusOnMount}
                  onClick={play}
                  class={`flex h-12 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-navy px-4 font-semibold text-paper ${FOCUS}`}
                >
                  {t('player.nextStep')}
                  <Icon class="size-5 rtl:-scale-x-100">
                    <path d="M9 5l7 7-7 7" />
                  </Icon>
                </button>
              </div>
            </section>
          ) : (
            <>
              {resumed !== null && (
                <div class="flex w-full max-w-2xl flex-wrap items-center justify-between gap-2 px-2">
                  <p role="status" class="font-semibold">
                    {fill(t('player.resumed'), { n: String(resumed) })}
                  </p>
                  <button
                    type="button"
                    onClick={startOver}
                    class={`h-11 rounded-full bg-kraft px-4 font-semibold ${FOCUS}`}
                  >
                    {t('player.startOver')}
                  </button>
                </div>
              )}
              {/* The transport runs left to right in every language, like the board. */}
              <div
                dir="ltr"
                class="flex w-full max-w-2xl items-center gap-3 rounded-[28px] bg-navy p-1.5 pe-4 text-paper"
              >
                <button
                  type="button"
                  aria-label={playing ? t('replay.pause') : t('replay.play')}
                  onClick={toggle}
                  class={`grid size-[68px] shrink-0 place-items-center rounded-full bg-highlight text-navy ${FOCUS}`}
                >
                  <Icon class="size-7" filled>
                    {playing ? <path d="M8 5h2v14H8z M14 5h2v14h-2z" /> : <path d="M8 5l11 7-11 7z" />}
                  </Icon>
                </button>
                <Timeline
                  steps={steps}
                  duration={duration}
                  label={t('replay.position')}
                  rangeRef={rangeRef}
                  barRef={barRef}
                  onSeek={seek}
                />
                <span ref={timeRef} class="w-10 shrink-0 text-end font-semibold tabular-nums">
                  0:00
                </span>
              </div>

              {stepped && (
                <div class="flex w-full max-w-2xl flex-wrap items-center justify-between gap-2 px-2">
                  {/* Step jumps run left to right like the timeline; big targets instead of a thin bar. */}
                  <div dir="ltr" class="flex items-center gap-1">
                    <PageArrow label={t('player.prevStep')} disabled={false} onClick={prevStep}>
                      <path d="M6 5v14 M18 5l-8 7 8 7" />
                    </PageArrow>
                    <span class="min-w-24 text-center font-semibold tabular-nums">
                      {fill(t('player.step'), {
                        n: String(step + 1),
                        m: String(steps.length),
                      })}
                    </span>
                    <PageArrow label={t('player.nextStep')} disabled={step >= steps.length - 1} onClick={nextStep}>
                      <path d="M18 5v14 M6 5l8 7-8 7" />
                    </PageArrow>
                  </div>
                  {/* A switch with a tick shape when on, not just a colour change. */}
                  <button
                    type="button"
                    role="switch"
                    aria-checked={stepMode}
                    onClick={toggleStepMode}
                    class={`flex h-11 items-center gap-2 rounded-full px-3 ${FOCUS}`}
                  >
                    <span
                      class={`grid size-6 place-items-center rounded-md border-2 border-navy ${stepMode ? 'bg-navy text-paper' : ''}`}
                    >
                      {stepMode && (
                        <Icon class="size-4">
                          <path d="M5 12l5 5 9-10" />
                        </Icon>
                      )}
                    </span>
                    {t('player.stepMode')}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </main>
  );
}

function PageArrow(props: { label: string; disabled: boolean; onClick: () => void; children: ComponentChildren }) {
  return (
    <button
      type="button"
      aria-label={props.label}
      title={props.label}
      disabled={props.disabled}
      onClick={props.onClick}
      class={`grid size-11 place-items-center rounded-full text-navy disabled:opacity-40 ${FOCUS}`}
    >
      <Icon class="size-6">{props.children}</Icon>
    </button>
  );
}
