import { useRef, useState } from 'preact/hooks';
import { encode, lessonFromTake } from '../engine/format/encode';
import { SUBJECTS, type Subject } from '../engine/format/types';
import type { Take } from '../engine/recorder';
import { VOICE_LANGS, currentLang, fill, t } from '../i18n';
import { isStorageFull, saveLesson } from '../store/db';
import { shareLesson } from '../ui/share';
import { mb, videoMb } from '../ui/size';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-highlight';
const CHIP = `h-11 rounded-full px-4 font-semibold bg-paper aria-pressed:bg-navy aria-pressed:text-paper ${FOCUS}`;
const LAST = 'inkcast.lastSave';

/** The subject and voice language used last time on this phone, so the teacher rarely changes them. */
function lastChoice(): { subject: Subject; lang: string } {
  const fallback = { subject: 'maths' as Subject, lang: currentLang() as string };
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(LAST) ?? 'null');
    if (typeof raw !== 'object' || raw === null) return fallback;
    const { subject, lang } = raw as Record<string, unknown>;
    return {
      // Checked, not trusted: storage could hold anything.
      subject: SUBJECTS.includes(subject as Subject) ? (subject as Subject) : fallback.subject,
      lang: VOICE_LANGS.some((l) => l.code === lang) ? (lang as string) : fallback.lang,
    };
  } catch {
    return fallback; // storage blocked or not JSON
  }
}

function rememberChoice(subject: Subject, lang: string): void {
  try {
    localStorage.setItem(LAST, JSON.stringify({ subject, lang }));
  } catch {
    // not remembered: no harm
  }
}

/** "Maths lesson, 16 Dec": good enough to save in one tap, easy to replace. */
function suggestTitle(subject: Subject): string {
  const date = new Intl.DateTimeFormat(currentLang(), { day: 'numeric', month: 'short' }).format(new Date());
  if (subject === 'other') return fill(t('save.suggestedOther'), { date });
  return fill(t('save.suggested'), { subject: t(`subject.${subject}`), date });
}

/** After Finish: name the lesson, pick its subject and voice language, and save it on this phone. */
export function Save(props: { take: Take; onSaved: () => void; onDiscard: () => void }) {
  const [last] = useState(lastChoice);
  const [subject, setSubject] = useState<Subject>(last.subject);
  const [lang, setLang] = useState<string>(last.lang);
  const [typed, setTyped] = useState<string | null>(null); // null = the teacher hasn't typed a title
  const title = typed ?? suggestTitle(subject); // the suggestion follows the subject until they type
  const lastStep = props.take.steps.length - 1;
  // The last step ends with Finish, not a pause, so its note is written here.
  const [lastNote, setLastNote] = useState(props.take.notes[lastStep] ?? '');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<'full' | 'other' | null>(null);
  const file = useRef<Uint8Array | null>(null); // the finished lesson file, kept to send if it can't be stored
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  async function onSubmit(e: Event) {
    e.preventDefault();
    if (!title.trim() || busy) return;
    setBusy(true);
    setFailed(null);
    try {
      const notes = props.take.notes.slice();
      notes[lastStep] = lastNote.trim();
      const lesson = lessonFromTake({ ...props.take, notes }, { title: title.trim(), subject, lang });
      file.current = await encode(lesson);
      await saveLesson(lesson.manifest, file.current);
      rememberChoice(subject, lang);
      props.onSaved();
    } catch (err) {
      setFailed(isStorageFull(err) ? 'full' : 'other');
      setBusy(false);
    }
  }

  return (
    <main class="mx-auto min-h-dvh max-w-xl bg-desk px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))]">
      <h1 class="text-3xl font-semibold">{t('save.title')}</h1>
      {/* The voice is nearly all of a lesson's size; the ink adds a few KB. */}
      <p class="mt-1 text-muted">
        {fill(t('save.size'), { size: mb(props.take.audio.size / 1_000_000), video: mb(videoMb(props.take.duration)) })}
      </p>

      <form class="mt-6 flex flex-col gap-6" onSubmit={onSubmit}>
        <label class="flex flex-col gap-2">
          <span class="font-semibold">{t('save.name')}</span>
          <input
            type="text"
            required
            maxLength={200}
            value={title}
            onInput={(e) => setTyped(e.currentTarget.value)}
            onFocus={(e) => typed === null && e.currentTarget.select()} // one keystroke replaces the suggestion
            class={`h-12 rounded-[12px] border-2 border-navy/20 bg-paper px-3 ${FOCUS}`}
          />
        </label>

        <label class="flex flex-col gap-2">
          <span class="font-semibold">{lastStep > 0 ? t('save.lastNote') : t('save.note')}</span>
          <input
            type="text"
            dir="auto"
            maxLength={200}
            value={lastNote}
            onInput={(e) => setLastNote(e.currentTarget.value)}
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
          <div role="alert" class="flex flex-col gap-3">
            <p class="font-semibold text-wrong">{t(failed === 'full' ? 'save.full' : 'save.failed')}</p>
            {/* A full phone can still send the file: sharing doesn't need the app's storage, so the
                recording is never lost. */}
            {failed === 'full' && file.current && (
              <button
                type="button"
                onClick={() => void shareLesson(new Blob([file.current! as Uint8Array<ArrayBuffer>]), title.trim())}
                class={`h-12 rounded-full bg-kraft px-5 font-semibold ${FOCUS}`}
              >
                {t('save.sendFile')}
              </button>
            )}
          </div>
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
