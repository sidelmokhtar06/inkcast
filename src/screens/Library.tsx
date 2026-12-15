import { useEffect, useRef, useState } from 'preact/hooks';
import { formatTime } from '../engine/clock';
import { DecodeError, decode, type DecodeErrorCode } from '../engine/format/decode';
import { VOICE_LANGS, fill, pick, t } from '../i18n';
import { listLessons, saveLesson, type StoredLesson } from '../store/db';
import { Icon } from '../ui/Icon';
import { LangSwitch } from '../ui/LangSwitch';
import { shareLesson } from '../ui/share';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-highlight';

const IMPORT_ERRORS: Record<DecodeErrorCode, Parameters<typeof t>[0]> = {
  'too-big': 'import.too-big',
  'not-inkcast': 'import.not-inkcast',
  'newer-version': 'import.newer-version',
  'bad-manifest': 'import.bad',
  'bad-events': 'import.bad',
  'missing-audio': 'import.bad',
};

export function Library(props: { onRecord: () => void; onOpen: (id: string) => void; onAbout: () => void }) {
  const [items, setItems] = useState<StoredLesson[] | null>(null);
  const [message, setMessage] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const refresh = () => listLessons().then(setItems);
  useEffect(() => void refresh(), []);

  async function onImport(file: File) {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const lesson = decode(bytes); // the file is untrusted: checked before anything is stored
      await saveLesson(lesson.manifest, bytes);
      setMessage(t('library.imported'));
      await refresh();
    } catch (e) {
      setMessage(t(e instanceof DecodeError ? IMPORT_ERRORS[e.code] : 'import.failed'));
    }
  }

  async function onShare(item: StoredLesson) {
    const result = await shareLesson(item.file, pick(item.manifest.title));
    if (result === 'saved') setMessage(t('library.saved'));
  }

  const totalMb = ((items ?? []).reduce((sum, i) => sum + i.file.size, 0) / 1_000_000).toFixed(1);

  return (
    <main class="mx-auto min-h-dvh max-w-2xl bg-desk px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))]">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h1 class="text-3xl font-semibold">{t('library.title')}</h1>
        <LangSwitch />
      </div>
      <p class="mt-1 text-muted">{fill(t('library.storage'), { size: totalMb })}</p>

      <div class="mt-6 flex flex-col gap-3 sm:flex-row">
        <button
          type="button"
          onClick={props.onRecord}
          class={`h-12 flex-1 rounded-full bg-navy px-5 font-semibold text-paper ${FOCUS}`}
        >
          {t('library.record')}
        </button>
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          class={`h-12 flex-1 rounded-full bg-kraft px-5 font-semibold ${FOCUS}`}
        >
          {t('library.import')}
        </button>
        {/* No `accept` filter: Android greys out file types it doesn't know, like .inkcast. decode() checks. */}
        <input
          ref={fileRef}
          type="file"
          hidden
          onChange={(e) => {
            const file = e.currentTarget.files?.[0];
            e.currentTarget.value = ''; // so the same file can be picked again
            if (file) void onImport(file);
          }}
        />
      </div>

      <p role="status" class="mt-4 min-h-6 font-semibold">
        {message}
      </p>

      {items && items.length === 0 && <p class="mt-6 text-muted">{t('library.empty')}</p>}

      <ul class="mt-2 flex flex-col gap-3">
        {items?.map((item) => {
          const m = item.manifest;
          return (
            <li key={item.id} class="flex items-center gap-2 rounded-[14px] bg-paper p-2 ps-4">
              <button
                type="button"
                onClick={() => props.onOpen(item.id)}
                class={`min-h-11 flex-1 rounded-[10px] py-2 text-start ${FOCUS}`}
              >
                <span class="block font-semibold">{pick(m.title)}</span>
                <span class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
                  <span>{t(`subject.${m.subject}` as const)}</span>
                  <span aria-hidden="true">·</span>
                  <span dir="ltr">{formatTime(m.duration)}</span>
                  <span aria-hidden="true">·</span>
                  {/* Size is shown everywhere: it's the pitch. */}
                  <span>{fill(t('size.mb'), { size: (item.file.size / 1_000_000).toFixed(1) })}</span>
                  {m.tracks.map((tr) => (
                    <span key={tr.lang} lang={tr.lang} class="rounded-full bg-kraft px-2 font-semibold text-navy">
                      {VOICE_LANGS.find((l) => l.code === tr.lang)?.short ?? tr.lang}
                    </span>
                  ))}
                </span>
              </button>
              <button
                type="button"
                aria-label={`${t('library.share')}: ${pick(m.title)}`}
                title={t('library.share')}
                onClick={() => void onShare(item)}
                class={`grid size-11 shrink-0 place-items-center rounded-full bg-kraft ${FOCUS}`}
              >
                <Icon class="size-5">
                  <path d="M12 3v12 M7 8l5-5 5 5 M5 14v5h14v-5" />
                </Icon>
              </button>
            </li>
          );
        })}
      </ul>

      <button
        type="button"
        onClick={props.onAbout}
        class={`mt-8 min-h-11 rounded-full px-2 font-semibold text-muted underline underline-offset-4 ${FOCUS}`}
      >
        {t('library.about')}
      </button>
    </main>
  );
}
