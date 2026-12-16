import { deflateSync, strToU8 } from 'fflate';
import { useEffect, useMemo, useRef } from 'preact/hooks';
import { toRawEvents } from '../engine/format/encode';
import { Playback, opEnd } from '../engine/playback';
import { fill, t } from '../i18n';
import { BoardFrame } from '../ui/BoardFrame';
import { LangSwitch } from '../ui/LangSwitch';
import { welcomeOps } from '../ui/welcomeInk';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-highlight';

/** First launch: "Inkcast" writes itself on the page, then two doors: watch (students) or teach. */
export function Welcome(props: { onWatch: () => void; onTeach: () => void }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const replayRef = useRef<() => void>(() => {});
  const ops = useMemo(welcomeOps, []);
  // The real size of this ink, compressed like in a lesson file: the pitch in one number.
  const kb = useMemo(() => (deflateSync(strToU8(JSON.stringify(toRawEvents(ops)))).length / 1000).toFixed(1), [ops]);

  useEffect(() => {
    const canvas = canvasRef.current!;
    const playback = new Playback(ops, canvas);
    const ro = new ResizeObserver(() => playback.resize());
    ro.observe(canvas);
    const end = opEnd(ops[ops.length - 1]!);
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

    // No voice here, so the frame time is the clock (lesson playback follows the audio instead).
    let raf = 0;
    const play = () => {
      cancelAnimationFrame(raf);
      if (still) return playback.render(end); // reduced motion: show it finished
      const start = performance.now();
      playback.render(0);
      const frame = (now: number) => {
        const ms = now - start;
        playback.render(Math.min(ms, end));
        if (ms < end) raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
    };
    replayRef.current = play;
    play();
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      playback.destroy();
    };
  }, [ops]);

  return (
    <main class="flex min-h-dvh flex-col bg-desk pb-[max(1rem,env(safe-area-inset-bottom))] pt-[env(safe-area-inset-top)]">
      <header class="flex justify-end px-4 pt-3">
        <LangSwitch />
      </header>

      <div class="flex min-h-0 flex-1 flex-col landscape:flex-row md:flex-row">
        {/* The page is a button: tap to watch the ink being written again. */}
        <button
          type="button"
          aria-label={`Inkcast. ${t('welcome.replay')}`}
          onClick={() => replayRef.current()}
          // Portrait needs a fixed height: the page sizes itself to the space it's given.
          class={`flex h-[52dvh] min-w-0 shrink-0 flex-col rounded-[14px] landscape:h-auto landscape:flex-1 md:h-auto md:flex-1 ${FOCUS}`}
        >
          <BoardFrame canvasRef={canvasRef} label="Inkcast" />
        </button>

        <div class="flex flex-col justify-center gap-4 px-4 landscape:w-[min(26rem,45%)] md:w-[min(26rem,45%)]">
          <h1 class="text-center text-lg text-muted">{t('app.tagline')}</h1>
          <p class="text-center text-sm text-muted">{fill(t('welcome.size'), { size: kb })}</p>
          <Door title={t('welcome.watch')} hint={t('welcome.watchHint')} onClick={props.onWatch} primary />
          <Door title={t('welcome.teach')} hint={t('welcome.teachHint')} onClick={props.onTeach} />
        </div>
      </div>
    </main>
  );
}

function Door(props: { title: string; hint: string; onClick: () => void; primary?: boolean }) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      class={`flex min-h-16 flex-col items-start justify-center rounded-[18px] px-5 py-3 text-start ${
        props.primary ? 'bg-navy text-paper' : 'bg-kraft text-navy'
      } ${FOCUS}`}
    >
      <span class="text-lg font-semibold">{props.title}</span>
      <span class={props.primary ? 'text-paper/80' : 'text-muted'}>{props.hint}</span>
    </button>
  );
}
