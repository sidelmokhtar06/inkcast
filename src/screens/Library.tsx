import { useEffect, useRef, useState } from 'preact/hooks';
import { useSyncExternalStore } from 'preact/compat';
import { formatTime } from '../engine/clock';
import { DecodeError, decode, type DecodeErrorCode } from '../engine/format/decode';
import { VOICE_LANGS, fill, pick, pickLang, t } from '../i18n';
import { cleanSteps, stepAt } from '../engine/steps';
import { coverOf, type CoverStroke } from '../engine/playback';
import { Renderer } from '../engine/render';
import {
  deleteLesson,
  isStorageFull,
  listLessons,
  listProgress,
  restoreLesson,
  saveCover,
  saveLesson,
  type Progress,
  type StoredLesson,
} from '../store/db';
import { syncSample } from '../store/sample';
import { Icon } from '../ui/Icon';
import { LangSwitch } from '../ui/LangSwitch';
import { ContrastToggle } from '../ui/ContrastToggle';
import { shareLesson } from '../ui/share';
import { mb, videoMb } from '../ui/size';
import { canInstall, install, isApple, isInstalled, subscribeInstall } from '../ui/install';
import { subscribeUpdate, updateReady } from '../ui/update';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-highlight';

const IMPORT_ERRORS: Record<DecodeErrorCode, Parameters<typeof t>[0]> = {
  'too-big': 'import.too-big',
  'not-inkcast': 'import.not-inkcast',
  'newer-version': 'import.newer-version',
  'bad-manifest': 'import.bad',
  'bad-events': 'import.bad',
  'missing-audio': 'import.bad',
};

/** What to tell the user when a lesson file can't be imported (also used for shared files). */
export function importError(e: unknown): string {
  if (isStorageFull(e)) return t('storage.full'); // the file was fine; the phone has no room for it
  return t(e instanceof DecodeError ? IMPORT_ERRORS[e.code] : 'import.failed');
}

export function Library(props: {
  onRecord: () => void;
  onOpen: (id: string) => Promise<void>;
  onAbout: () => void;
  notice?: string; // a message to show on arrival, e.g. a shared file that couldn't be read
}) {
  const [items, setItems] = useState<StoredLesson[] | null>(null);
  const [message, setMessage] = useState(props.notice ?? '');
  const [progress, setProgress] = useState(new Map<string, Progress>());
  // The last one deleted, with the student's place in it, for Undo.
  const [deleted, setDeleted] = useState<{ item: StoredLesson; progress?: Progress } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const installable = useSyncExternalStore(subscribeInstall, canInstall);
  const updated = useSyncExternalStore(subscribeUpdate, updateReady);

  const refresh = async () => {
    const [lessons, places] = await Promise.all([listLessons(), listProgress().catch(() => new Map<string, Progress>())]);
    setProgress(places);
    setItems(lessons);
  };
  // Lessons without a cover yet (new, or saved before covers existed) get one, then the list redraws.
  const makeCovers = async () => {
    let made = false;
    for (const item of await listLessons()) {
      if (item.cover) continue;
      let cover: CoverStroke[] = []; // a file that can't be read gets a blank cover, not a retry each time
      try {
        cover = coverOf(decode(new Uint8Array(await item.file.arrayBuffer())).ops);
      } catch {}
      await saveCover(item.id, cover);
      made = true;
    }
    if (made) await refresh();
  };
  useEffect(() => {
    void refresh();
    // First run, or a newer sample. Covers wait for it, so a replaced sample never gets the old one's.
    void syncSample().then(async (changed) => {
      if (changed) await refresh();
      await makeCovers();
    });
  }, []);

  async function onImport(file: File) {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const lesson = decode(bytes); // the file is untrusted: checked before anything is stored
      await saveLesson(lesson.manifest, bytes);
      say(t('library.imported'));
      await refresh();
      await makeCovers();
    } catch (e) {
      say(importError(e));
    }
  }

  function say(text: string) {
    setDeleted(null);
    setMessage(text);
  }

  async function onOpen(item: StoredLesson) {
    try {
      await props.onOpen(item.id);
    } catch {
      say(t('library.openFailed'));
    }
  }

  // Deleting is instant, with Undo, rather than an "are you sure?" box on every delete.
  async function onDelete(item: StoredLesson) {
    await deleteLesson(item.id);
    setMessage(fill(t('library.deleted'), { title: pick(item.manifest.title) }));
    setDeleted({ item, progress: progress.get(item.id) });
    await refresh();
  }

  async function onUndo() {
    if (!deleted) return;
    await restoreLesson(deleted.item, deleted.progress);
    say('');
    await refresh();
  }

  async function onShare(item: StoredLesson) {
    const result = await shareLesson(item.file, pick(item.manifest.title));
    if (result === 'saved') say(t('library.saved'));
  }

  const totalMb = ((items ?? []).reduce((sum, i) => sum + i.file.size, 0) / 1_000_000).toFixed(1);

  return (
    <main class="mx-auto min-h-dvh max-w-2xl bg-desk px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))]">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <h1 class="text-3xl font-semibold">{t('library.title')}</h1>
        <div class="flex items-center gap-2">
          <ContrastToggle />
          <LangSwitch />
        </div>
      </div>
      {/* A new version has been downloaded: reload when it suits them (never by itself). */}
      {updated && (
        <div role="status" class="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-[14px] bg-paper p-2 ps-4">
          <p class="font-semibold">{t('update.ready')}</p>
          <button
            type="button"
            onClick={() => location.reload()}
            class={`h-11 rounded-full bg-navy px-5 font-semibold text-paper ${FOCUS}`}
          >
            {t('update.now')}
          </button>
        </div>
      )}
      <p class="mt-1 text-muted">{fill(t('library.storage'), { size: totalMb })}</p>
      {/* The pitch, shown where it's true: these same lessons as video. */}
      {items && items.length > 0 && (
        <p class="text-muted">
          {fill(t('library.videoCompare'), { size: mb(videoMb(items.reduce((sum, i) => sum + i.manifest.duration, 0))) })}
        </p>
      )}

      <div class="mt-6 flex flex-col gap-3 sm:flex-row">
        <button
          type="button"
          onClick={props.onRecord}
          class={`h-12 rounded-full sm:flex-1 bg-navy px-5 font-semibold text-paper ${FOCUS}`}
        >
          {t('library.record')}
        </button>
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          class={`h-12 rounded-full sm:flex-1 bg-kraft px-5 font-semibold ${FOCUS}`}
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

      {installable && (
        <button
          type="button"
          onClick={() => void install()}
          class={`mt-3 flex h-11 items-center gap-2 rounded-full px-3 font-semibold ${FOCUS}`}
        >
          <Icon class="size-5">
            <path d="M12 4v11 M7 10l5 5 5-5 M5 20h14" />
          </Icon>
          {t('library.install')}
        </button>
      )}
      {/* The browser doesn't always offer the install (it waits, or can't, e.g. on iPhone):
          then say how to do it by hand. */}
      {!installable && !isInstalled() && (
        <details class="mt-3">
          <summary class={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full px-3 font-semibold ${FOCUS}`}>
            <Icon class="size-5">
              <path d="M12 4v11 M7 10l5 5 5-5 M5 20h14" />
            </Icon>
            {t('library.howInstall')}
          </summary>
          <p class="mt-1 ps-3 text-muted">{t(isApple() ? 'library.installApple' : 'library.installChrome')}</p>
        </details>
      )}

      <div class="mt-4 flex min-h-11 flex-wrap items-center gap-3">
        <p role="status" class="font-semibold">
          {message}
        </p>
        {deleted && (
          <button
            type="button"
            onClick={() => void onUndo()}
            class={`h-11 rounded-full bg-navy px-5 font-semibold text-paper ${FOCUS}`}
          >
            {t('library.undo')}
          </button>
        )}
      </div>

      {items && items.length === 0 && <p class="mt-6 text-muted">{t('library.empty')}</p>}

      <ul class="mt-2 flex flex-col gap-3">
        {items?.map((item) => {
          const m = item.manifest;
          return (
            <li key={item.id} class="flex items-center gap-2 rounded-[14px] bg-paper p-2 ps-4">
              <button
                type="button"
                onClick={() => void onOpen(item)}
                class={`flex min-h-11 flex-1 items-center gap-3 rounded-[10px] py-2 text-start ${FOCUS}`}
              >
                <Cover strokes={item.cover} />
                <span class="min-w-0 flex-1">
                  <span lang={pickLang(m.title)} dir="auto" class="block font-semibold">
                    {pick(m.title)}
                  </span>
                  <span class="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
                    <span>{t(`subject.${m.subject}` as const)}</span>
                    <span aria-hidden="true">·</span>
                    <span dir="ltr">{formatTime(m.duration)}</span>
                    <span aria-hidden="true">·</span>
                    {/* Size is shown everywhere: it's the pitch. */}
                    <span>{fill(t('size.mb'), { size: (item.file.size / 1_000_000).toFixed(1) })}</span>
                    <Place lesson={m} progress={progress.get(item.id)} />
                    {m.tracks.map((tr) => (
                      <span key={tr.lang} lang={tr.lang} class="rounded-full bg-kraft px-2 font-semibold text-navy">
                        {VOICE_LANGS.find((l) => l.code === tr.lang)?.short ?? tr.lang}
                      </span>
                    ))}
                  </span>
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
              <button
                type="button"
                aria-label={`${t('library.delete')}: ${pick(m.title)}`}
                title={t('library.delete')}
                onClick={() => void onDelete(item)}
                class={`grid size-11 shrink-0 place-items-center rounded-full ${FOCUS}`}
              >
                <Icon class="size-5">
                  <path d="M4 7h16 M9 7V4h6v3 M6 7l1 13h10l1-13 M10 11v6 M14 11v6" />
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

/** A small picture of the lesson's fullest page. Decorative: the title next to it says what it is. */
function Cover(props: { strokes: CoverStroke[] | undefined }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const strokes = props.strokes;
    if (!strokes) return;
    const r = new Renderer(ref.current!, () => strokes); // follows the look (paper, contrast, dark) too
    r.resize();
    return () => r.destroy();
  }, [props.strokes]);
  return <canvas ref={ref} aria-hidden="true" class="aspect-[4/5] w-14 shrink-0 rounded-md border border-kraft" />;
}

/** Where the student is in a lesson: "Step 2 of 3" while watching, "✓ Watched" once finished. */
function Place(props: { lesson: StoredLesson['manifest']; progress: Progress | undefined }) {
  const { lesson: m, progress: p } = props;
  if (!p) return null;
  const steps = cleanSteps(m.steps, m.duration);
  if (p.at > 0 && p.at < m.duration) {
    return (
      <>
        <span aria-hidden="true">·</span>
        <span class="font-semibold text-navy">
          {fill(t('library.progress'), { n: String(stepAt(steps, p.at) + 1), m: String(steps.length) })}
        </span>
      </>
    );
  }
  if (!p.finished) return null;
  return (
    <>
      <span aria-hidden="true">·</span>
      {/* A tick and the word: not colour alone. */}
      <span class="flex items-center gap-1 font-semibold text-navy">
        <Icon class="size-4">
          <path d="M5 12l5 5 9-10" />
        </Icon>
        {t('library.watched')}
      </span>
    </>
  );
}
