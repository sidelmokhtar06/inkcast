import { useEffect, useMemo, useRef, useState } from 'preact/compat';
import { formatTime } from '../engine/clock';
import { Playback } from '../engine/playback';
import type { Lesson } from '../engine/format/types';
import { pick, t } from '../i18n';
import { BoardFrame } from '../ui/BoardFrame';
import { BackButton } from '../ui/BackButton';
import { Icon } from '../ui/Icon';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-highlight';

/** Temporary player: replays a saved lesson in its first voice. The real Player replaces it. */
export function Replay(props: { lesson: Lesson; onBack: () => void }) {
  const { manifest } = props.lesson;
  const track = manifest.tracks[0]!; // decode() guarantees at least one track, with its audio
  const take = { ops: props.lesson.ops, audio: props.lesson.audio[track.file]!, duration: manifest.duration };
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const rangeRef = useRef<HTMLInputElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  const playbackRef = useRef<Playback | null>(null);
  const [playing, setPlaying] = useState(false);
  const url = useMemo(() => URL.createObjectURL(take.audio), [props.lesson]);

  useEffect(() => () => URL.revokeObjectURL(url), [url]);

  useEffect(() => {
    const audio = audioRef.current!;
    const playback = new Playback(take.ops, canvasRef.current!);
    playbackRef.current = playback;
    const ro = new ResizeObserver(() => playback.resize());
    ro.observe(canvasRef.current!);

    // The audio element is the clock: ink is drawn for wherever the voice is now.
    // (The track's timeMap is the identity until a second voice exists.)
    let raf = 0;
    const draw = () => {
      const ms = audio.currentTime * 1000;
      playback.render(ms);
      rangeRef.current!.value = String(ms);
      const text = formatTime(ms);
      if (timeRef.current!.textContent !== text) timeRef.current!.textContent = text;
    };
    // One frame loop, only while the audio plays.
    const frame = () => {
      draw();
      raf = audio.paused ? 0 : requestAnimationFrame(frame);
    };
    const onPlay = () => {
      setPlaying(true);
      if (!raf) raf = requestAnimationFrame(frame);
    };
    const onPause = () => {
      setPlaying(false);
      draw(); // the exact stop position
    };
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('seeked', draw);

    return () => {
      cancelAnimationFrame(raf);
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('seeked', draw);
      ro.disconnect();
      playback.destroy();
    };
  }, [props.lesson]);

  function toggle() {
    const audio = audioRef.current!;
    if (audio.paused) void audio.play();
    else audio.pause();
  }

  function seek(ms: number) {
    audioRef.current!.currentTime = ms / 1000;
    playbackRef.current?.render(ms); // show the ink at once, before the audio catches up
  }

  return (
    <main class="flex h-dvh flex-col bg-desk">
      <header class="flex min-h-14 items-center gap-2 px-4 pt-[env(safe-area-inset-top)]">
        <BackButton onClick={props.onBack} />
        <h1 class="truncate font-semibold">{pick(manifest.title)}</h1>
      </header>

      <BoardFrame canvasRef={canvasRef} label={t('studio.board')} />
      <audio ref={audioRef} src={url} preload="auto" />

      <div class="flex justify-center p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        {/* The timeline runs left to right in every language, like the board. */}
        <div dir="ltr" class="flex w-full max-w-2xl items-center gap-3 rounded-[28px] bg-navy p-1.5 pe-5 text-paper">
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
          <span ref={timeRef} class="w-10 shrink-0 font-semibold tabular-nums">
            0:00
          </span>
          <input
            ref={rangeRef}
            type="range"
            min={0}
            max={take.duration}
            step={1}
            defaultValue="0"
            aria-label={t('replay.position')}
            onInput={(e) => seek(Number(e.currentTarget.value))}
            class={`h-11 min-w-0 flex-1 accent-highlight ${FOCUS}`}
          />
          <span class="shrink-0 tabular-nums text-paper/70">{formatTime(take.duration)}</span>
        </div>
      </div>
    </main>
  );
}
