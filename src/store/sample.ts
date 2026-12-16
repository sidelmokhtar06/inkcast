import { decode } from '../engine/format/decode';
import { getLesson, saveLesson } from './db';

// Which sample this phone has: null = none yet, else a fingerprint of the file ("1" from older app
// versions, which didn't keep one).
const ADDED = 'inkcast.sampleAdded';
let checked = false; // once per app start is enough

/**
 * The built-in sample lesson. The first time the app runs on a phone it goes in the Library, so a new
 * student (or a judge) has something to watch at once. When a newer sample ships with an app update,
 * it replaces the old one, keeping its place in the list and the student's progress. If they deleted
 * it, it stays deleted. If the file can't be loaded, it quietly tries again next time.
 * Returns true when the Library changed.
 */
export async function syncSample(): Promise<boolean> {
  if (checked) return false;
  checked = true;
  try {
    const seen = localStorage.getItem(ADDED);
    const res = await fetch(`${import.meta.env.BASE_URL}lessons/sample.inkcast`); // from the app's offline copy
    if (!res.ok) return false;
    const bytes = new Uint8Array(await res.arrayBuffer());
    const version = await fingerprint(bytes);
    if (seen === version) return false;
    const lesson = decode(bytes); // our own file, still checked like any other
    let changed = false;
    if (seen === null) {
      await saveLesson(lesson.manifest, bytes);
      changed = true;
    } else {
      const old = await getLesson(lesson.manifest.id);
      if (old) {
        await saveLesson(lesson.manifest, bytes, old.addedAt);
        changed = true;
      }
    }
    localStorage.setItem(ADDED, version);
    return changed;
  } catch {
    checked = false;
    return false; // offline on the very first visit, storage blocked, or a bad file: no change
  }
}

/** A short fingerprint of the file, to tell sample versions apart. crypto.subtle only exists on
 *  https pages; the LAN dev server (plain http) falls back to the size. */
async function fingerprint(bytes: Uint8Array): Promise<string> {
  if (!crypto.subtle) return `size-${bytes.length}`;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>));
  return Array.from(digest.slice(0, 8), (b) => b.toString(16).padStart(2, '0')).join('');
}
