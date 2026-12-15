import { useState } from 'preact/hooks';
import { encode, lessonFromTake } from '../engine/format/encode';
import { SUBJECTS, type Subject } from '../engine/format/types';
import type { Take } from '../engine/recorder';
import { VOICE_LANGS, currentLang, fill, t } from '../i18n';
import { saveLesson } from '../store/db';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-highlight';
const CHIP = `h-11 rounded-full px-4 font-semibold bg-paper aria-pressed:bg-navy aria-pressed:text-paper ${FOCUS}`;

/** After Finish: name the lesson, pick its subject and voice language, and save it on this phone. */
export function Save(props: { take: Take; onSaved: () => void; onDiscard: () => void }) {
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState<Subject>('maths');
  const [lang, setLang] = useState<string>(currentLang());
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  async function onSubmit(e: Event) {
    e.preventDefault();
    if (!title.trim() || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const lesson = lessonFromTake(props.take, { title: title.trim(), subject, lang });
      await saveLesson(lesson.manifest, await encode(lesson));
      props.onSaved();
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  return (
    <main class="mx-auto min-h-dvh max-w-xl bg-desk px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))]">
      <h1 class="text-3xl font-semibold">{t('save.title')}</h1>
      <p class="mt-1 text-muted">{fill(t('replay.voiceSize'), { size: (props.take.audio.size / 1_000_000).toFixed(2) })}</p>

      <form class="mt-6 flex flex-col gap-6" onSubmit={onSubmit}>
        <label class="flex flex-col gap-2">
          <span class="font-semibold">{t('save.name')}</span>
          <input
            type="text"
            required
            maxLength={200}
            value={title}
            onInput={(e) => setTitle(e.currentTarget.value)}
            class={`h-12 rounded-[12px] border-2 border-navy/20 bg-paper px-3 ${FOCUS}`}
          />
        </label>

        <fieldset class="flex flex-col gap-2">
          <legend class="mb-2 font-semibold">{t('save.subject')}</legend>
          <div class="flex flex-wrap gap-2">
            {SUBJECTS.map((s) => (
              <button type="button" key={s} aria-pressed={subject === s} onClick={() => setSubject(s)} class={CHIP}>
                {t(`subject.${s}`)}
              </button>
            ))}
          </div>
        </fieldset>

        <fieldset class="flex flex-col gap-2">
          <legend class="mb-2 font-semibold">{t('save.voice')}</legend>
          <div class="flex flex-wrap gap-2">
            {VOICE_LANGS.map((l) => (
              <button
                type="button"
                key={l.code}
                lang={l.code}
                aria-pressed={lang === l.code}
                onClick={() => setLang(l.code)}
                class={CHIP}
              >
                {l.name}
              </button>
            ))}
          </div>
        </fieldset>

        {failed && (
          <p role="alert" class="font-semibold text-wrong">
            {t('save.failed')}
          </p>
        )}

        <div class="flex flex-wrap gap-3">
          <button
            type="submit"
            disabled={busy}
            class={`h-12 flex-1 rounded-full bg-navy px-5 font-semibold text-paper disabled:opacity-60 ${FOCUS}`}
          >
            {busy ? t('save.saving') : t('save.save')}
          </button>
          {/* Two taps to throw a recording away: no browser confirm() dialogs. */}
          <button
            type="button"
            onClick={() => (confirmDiscard ? props.onDiscard() : setConfirmDiscard(true))}
            class={`h-12 flex-1 rounded-full bg-kraft px-5 font-semibold ${FOCUS}`}
          >
            {confirmDiscard ? t('save.confirmDiscard') : t('save.discard')}
          </button>
        </div>
      </form>
    </main>
  );
}
