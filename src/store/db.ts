import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Manifest } from '../engine/format/types';

/** A lesson on this phone. We keep the .inkcast file itself: Share sends it, Open decodes it. */
export interface StoredLesson {
  id: string;
  manifest: Manifest; // already validated, kept beside the file so the list loads fast
  file: Blob;
  addedAt: number;
}

interface Schema extends DBSchema {
  lessons: { key: string; value: StoredLesson; indexes: { addedAt: number } };
}

let dbPromise: Promise<IDBPDatabase<Schema>> | null = null;

function db(): Promise<IDBPDatabase<Schema>> {
  dbPromise ??= openDB<Schema>('inkcast', 1, {
    upgrade(d) {
      d.createObjectStore('lessons', { keyPath: 'id' }).createIndex('addedAt', 'addedAt');
    },
  });
  return dbPromise;
}

/** Saves (or replaces, same id) a lesson. */
export async function saveLesson(manifest: Manifest, bytes: Uint8Array): Promise<void> {
  const file = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'application/zip' });
  await (await db()).put('lessons', { id: manifest.id, manifest, file, addedAt: Date.now() });
  void keepStorage();
}

/** Newest first. Blobs are only handles here; their bytes load when a lesson is opened. */
export async function listLessons(): Promise<StoredLesson[]> {
  return (await (await db()).getAllFromIndex('lessons', 'addedAt')).reverse();
}

export async function getLesson(id: string): Promise<StoredLesson | undefined> {
  return (await db()).get('lessons', id);
}

export async function deleteLesson(id: string): Promise<void> {
  await (await db()).delete('lessons', id);
}

/** Puts a deleted lesson back exactly as it was (Undo), in its old place in the list. */
export async function restoreLesson(lesson: StoredLesson): Promise<void> {
  await (await db()).put('lessons', lesson);
}

/** Asks the browser not to clear lessons when the phone is low on space. Not every browser can. */
async function keepStorage(): Promise<void> {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {
    // Not supported: lessons are still saved, just not protected from clean-up.
  }
}
