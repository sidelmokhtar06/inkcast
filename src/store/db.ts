import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Manifest } from '../engine/format/types';
import type { CoverStroke } from '../engine/playback';

/** A lesson on this phone. We keep the .inkcast file itself: Share sends it, Open decodes it. */
export interface StoredLesson {
  id: string;
  manifest: Manifest; // already validated, kept beside the file so the list loads fast
  file: Blob;
  addedAt: number;
  // The page shown on the Library card. Made the first time the Library sees the lesson, so
  // lessons saved before covers existed get one too (no database upgrade needed).
  cover?: CoverStroke[];
}

/** Where a student is in a lesson, so they can continue after closing the app. */
export interface Progress {
  id: string; // the lesson's id
  at: number; // lesson ms where they left (0 = not started, or finished)
  answered: number[]; // questions answered right, not asked again
  finished: boolean;
}

interface Schema extends DBSchema {
  lessons: { key: string; value: StoredLesson; indexes: { addedAt: number } };
  progress: { key: string; value: Progress }; // added in version 2
}

let dbPromise: Promise<IDBPDatabase<Schema>> | null = null;

function db(): Promise<IDBPDatabase<Schema>> {
  dbPromise ??= openDB<Schema>('inkcast', 2, {
    // Step by step from the version on the phone, so lessons saved by an older app are kept.
    upgrade(d, oldVersion) {
      if (oldVersion < 1) d.createObjectStore('lessons', { keyPath: 'id' }).createIndex('addedAt', 'addedAt');
      if (oldVersion < 2) d.createObjectStore('progress', { keyPath: 'id' });
    },
    // A newer app version opened in another tab needs to upgrade: let go, the next call reopens.
    blocking() {
      void dbPromise?.then((d) => d.close());
      dbPromise = null;
    },
  });
  return dbPromise;
}

/** Saves (or replaces, same id) a lesson. A replaced lesson can keep its place in the list (addedAt). */
export async function saveLesson(manifest: Manifest, bytes: Uint8Array, addedAt = Date.now()): Promise<void> {
  const file = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/zip' });
  await (await db()).put('lessons', { id: manifest.id, manifest, file, addedAt });
  void keepStorage();
}

/** Newest first. Blobs are only handles here; their bytes load when a lesson is opened. */
export async function listLessons(): Promise<StoredLesson[]> {
  return (await (await db()).getAllFromIndex('lessons', 'addedAt')).reverse();
}

/** Keeps a lesson's cover. Skipped if the lesson was deleted meanwhile. */
export async function saveCover(id: string, cover: CoverStroke[]): Promise<void> {
  const tx = (await db()).transaction('lessons', 'readwrite');
  const lesson = await tx.store.get(id);
  if (lesson) await tx.store.put({ ...lesson, cover });
  await tx.done;
}

export async function getLesson(id: string): Promise<StoredLesson | undefined> {
  return (await db()).get('lessons', id);
}

export async function deleteLesson(id: string): Promise<void> {
  const d = await db();
  await Promise.all([d.delete('lessons', id), d.delete('progress', id)]);
}

/** Puts a deleted lesson back exactly as it was (Undo), in its old place in the list, with its progress. */
export async function restoreLesson(lesson: StoredLesson, progress?: Progress): Promise<void> {
  const d = await db();
  await d.put('lessons', lesson);
  if (progress) await d.put('progress', progress);
}

export async function getProgress(id: string): Promise<Progress | undefined> {
  return (await db()).get('progress', id);
}

/** All saved progress, by lesson id (for the Library). */
export async function listProgress(): Promise<Map<string, Progress>> {
  return new Map((await (await db()).getAll('progress')).map((p) => [p.id, p]));
}

export async function saveProgress(progress: Progress): Promise<void> {
  await (await db()).put('progress', progress);
}

/** True when saving failed because the phone (or the browser's share of it) is out of space. */
export function isStorageFull(e: unknown): boolean {
  // QuotaExceededError everywhere; Firefox has used its own name for it.
  return e instanceof DOMException && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED');
}

/** Asks the browser not to clear lessons when the phone is low on space. Not every browser can. */
async function keepStorage(): Promise<void> {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {
    // Not supported: lessons are still saved, just not protected from clean-up.
  }
}
