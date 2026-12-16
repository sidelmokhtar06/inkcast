import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useSyncExternalStore } from 'preact/compat';
import { canAddVoice, dubLessonTime, dubTimeMap, withVoice } from '../engine/dub';
import { decode } from '../engine/format/decode';
import { encode } from '../engine/format/encode';
import type { Lesson } from '../engine/format/types';
import { Playback } from '../engine/playback';
import { Recorder } from '../engine/recorder';
import { cleanSteps } from '../engine/steps';
import { VOICE_LANGS, fill, t } from '../i18n';
import { getLesson, isStorageFull, saveLesson } from '../store/db';
import { BackButton } from '../ui/BackButton';
import { BoardFrame } from '../ui/BoardFrame';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-highlight';

/**
 * A second teacher records the same lesson in their language. The ink replays step by step while
 * they talk; each "Next step" tap lines their voice up with the ink (engine/dub.ts).
 */
export function AddVoice(props: { lesson: Lesson; onBack: () => void; onDone: (lesson: Lesson) => void }) {
  const { manifest, ops } = props.lesson;
  const duration = manifest.duration;
  const steps = useMemo(() => cleanSteps(manifest.steps, duration), [props.lesson]);
  const langs = VOICE_LANGS.filter((l) => canAddVoice(props.lesson, l.code));
  const [lang, setLang] = useState(langs[0]?.code ?? '');
  const recorder = useMemo(() => new Recorder(), []);
  const rec = useSyncExternalStore(recorder.subscribe, recorder.getState);
  const [step, setStep] = useState(0);
  const [error, setError] = useState('');
  const taps = useRef<number[]>([0]); // voice ms at which each step began
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const playback = new Playback(ops, canvasRef.current!);
    const ro = new ResizeObserver(() => playback.resize());
    ro.observe(canvasRef.current!);
    let raf = 0;
    const frame = () => {
      const i = taps.current.length - 1;
      playback.render(dubLessonTime(steps, duration, i, recorder.time() - taps.current[i]!));
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      playback.destroy();
      recorder.cancel();
    };
  }, []);

  async function start() {
    if (rec === 'interrupted') await recorder.stop().catch(() => undefined); // start again from the top
    taps.current = [0];
    setStep(0);
    setError('');
    await recorder.start();
  }

  function next() {
    taps.current.push(recorder.time());
    setStep(taps.current.length - 1);
  }

  async function finish() {
    try {
      const take = await recorder.stop();
      const map = dubTimeMap(steps, duration, taps.current, take.duration);
      const bytes = await encode(withVoice(props.lesson, lang, take.audio, take.duration, map));
      const lesson = decode(bytes); // checked like any file: this is what other phones will get
      await saveLesson(lesson.manifest, bytes, (await getLesson(manifest.id))?.addedAt);
      props.onDone(lesson);
    } catch (e) {
      setError(t(isStorageFull(e) ? 'storage.full' : 'voice.failed'));
    }
  }

  const recording = rec === 'recording' || rec === 'paused';
  const last = step === steps.length - 1;
  const problem =
    rec === 'denied'
      ? t('mic.blockedHow')
      : rec === 'unsupported'
        ? t('mic.unsupported')
        : rec === 'failed'
          ? t('mic.failed')
          : rec === 'interrupted'
            ? t('voice.lost')
            : error;

  return (
    <main class="grid h-dvh grid-rows-[auto_minmax(0,1fr)_auto] bg-desk">
      <header class="flex min-h-14 items-center gap-2 px-4 pt-[env(safe-area-inset-top)]">
        <BackButton onClick={props.onBack} />
        <h1 class="min-w-0 flex-1 truncate font-semibold">{t('voice.add')}</h1>
        {recording && <span class="font-semibold">{fill(t('voice.step'), { n: String(step + 1), m: String(steps.length) })}</span>}
      </header>

      <BoardFrame canvasRef={canvasRef} label={t('studio.board')} />

      <div class="flex flex-col gap-3 px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {problem && (
          <p role="alert" class="font-semibold">
            {problem}
          </p>
        )}
        {!recording && langs.length === 0 && <p>{t('voice.full')}</p>}
        {!recording && langs.length > 0 && (
          <>
            <p class="text-muted">{t('voice.intro')}</p>
            <div role="group" aria-label={t('voice.lang')} class="flex flex-wrap items-center gap-2">
              <span class="font-semibold">{t('voice.lang')}</span>
              {langs.map((l) => (
                <button
                  type="button"
                  key={l.code}
                  lang={l.code}
                  aria-pressed={l.code === lang}
                  onClick={() => setLang(l.code)}
                  class={`h-11 rounded-full bg-kraft px-4 font-semibold aria-pressed:bg-navy aria-pressed:text-paper ${FOCUS}`}
                >
                  {l.name}
                </button>
              ))}
            </div>
            <button
              type="button"
              disabled={rec === 'starting' || rec === 'stopping'}
              onClick={() => void start()}
              class={`h-12 rounded-full bg-record px-5 font-semibold text-paper ${FOCUS}`}
            >
              {t('voice.start')}
            </button>
          </>
        )}
        {recording && (
          <button
            type="button"
            onClick={() => (last ? void finish() : next())}
            class={`h-12 rounded-full bg-navy px-5 font-semibold text-paper ${FOCUS}`}
          >
            {t(last ? 'voice.finish' : 'voice.next')}
          </button>
        )}
      </div>
    </main>
  );
}
