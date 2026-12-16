import { useEffect, useRef, useState } from 'preact/hooks';
import { t } from '../i18n';
import { Icon } from './Icon';
import { focusOnMount } from './focus';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-highlight';

/**
 * A question the lesson stops to ask. A wrong answer shows the hint and the student tries again;
 * the right one shows why, then Continue. Feedback is always an icon + words, never colour alone.
 * Text is in the lesson's language (`lang`), which may differ from the app's.
 */
export function CheckpointCard(props: {
  lang: string;
  question: string;
  choices: string[];
  answer: number;
  hint: string;
  explain: string;
  onRight: () => void;
  onHearAgain: () => void;
  onContinue: () => void;
}) {
  const [wrong, setWrong] = useState<number[]>([]);
  const [solved, setSolved] = useState(false);
  const ref = useRef<HTMLElement>(null);
  useEffect(() => ref.current?.focus(), []); // screen readers start reading at the question

  function pick(i: number) {
    if (solved) return;
    if (i === props.answer) {
      setSolved(true);
      props.onRight();
    } else if (!wrong.includes(i)) {
      setWrong([...wrong, i]);
    }
  }

  const last = wrong[wrong.length - 1];
  return (
    <section
      ref={ref}
      tabIndex={-1}
      aria-labelledby="checkpoint-q"
      class="w-full max-w-2xl rounded-[18px] bg-paper p-4 outline-none"
    >
      <h2 id="checkpoint-q" lang={props.lang} dir="auto" class="text-lg font-semibold">
        {props.question}
      </h2>
      <div class="mt-3 flex flex-col gap-2">
        {props.choices.map((choice, i) => {
          const isWrong = wrong.includes(i);
          const isRight = solved && i === props.answer;
          return (
            <button
              type="button"
              key={i}
              disabled={isWrong || (solved && !isRight)}
              onClick={() => pick(i)}
              class={`flex min-h-12 items-center gap-3 rounded-[12px] border-2 px-3 py-2 text-start font-semibold ${FOCUS} ${
                isRight ? 'border-navy bg-navy text-paper' : 'border-navy/20 bg-desk'
              } ${isWrong ? 'opacity-60' : ''}`}
            >
              {/* A number, a ✕ or a ✓: the state is a shape, not just a colour. */}
              <span class="grid size-7 shrink-0 place-items-center rounded-full border-2 border-current">
                {isRight ? (
                  <Icon class="size-4">
                    <path d="M5 12l5 5 9-10" />
                  </Icon>
                ) : isWrong ? (
                  <Icon class="size-4">
                    <path d="M6 6l12 12 M18 6L6 18" />
                  </Icon>
                ) : (
                  <span dir="ltr">{i + 1}</span>
                )}
              </span>
              <span lang={props.lang} dir="auto" class={isWrong ? 'line-through' : ''}>
                {choice}
              </span>
            </button>
          );
        })}
      </div>

      <p aria-live="polite" class="mt-3 min-h-6">
        {solved ? (
          <span class="font-semibold">
            ✓ {t('player.right')}{' '}
            <span lang={props.lang} dir="auto" class="font-normal">
              {props.explain}
            </span>
          </span>
        ) : last !== undefined ? (
          <span class="font-semibold text-wrong">
            ✕ {t('player.notQuite')}{' '}
            <span lang={props.lang} dir="auto" class="font-normal">
              {props.hint || t('player.tryAgain')}
            </span>
          </span>
        ) : null}
      </p>

      <div class="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={props.onHearAgain}
          class={`flex h-12 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-kraft px-4 font-semibold ${FOCUS}`}
        >
          <Icon class="size-5">
            <path d="M4 12a8 8 0 108-8H8 M8 1L5 4l3 3" />
          </Icon>
          {t('player.hearAgain')}
        </button>
        {solved && (
          <button
            type="button"
            ref={focusOnMount}
            onClick={props.onContinue}
            class={`flex h-12 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-navy px-4 font-semibold text-paper ${FOCUS}`}
          >
            {t('player.continue')}
            <Icon class="size-5 rtl:-scale-x-100">
              <path d="M9 5l7 7-7 7" />
            </Icon>
          </button>
        )}
      </div>
    </section>
  );
}
