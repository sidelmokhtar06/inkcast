import { decode } from '../engine/format/decode';
import { saveLesson } from './db';

const ADDED = 'inkcast.sampleAdded';

/**
 * Puts the built-in sample lesson in the Library the first time the app runs on a phone, so a new
 * student (or a judge) has something to watch at once. Once added, never again: if they delete it,
 * it stays deleted. If the file can't be loaded, it quietly tries again next time.
 * Returns true when it added the lesson.
 */
export async function addSampleOnce(): Promise<boolean> {
  try {
    if (localStorage.getItem(ADDED) === '1') return false;
    const res = await fetch(`${import.meta.env.BASE_URL}lessons/sample.inkcast`);
    if (!res.ok) return false;
    const bytes = new Uint8Array(await res.arrayBuffer());
    const lesson = decode(bytes); // our own file, still checked like any other
    await saveLesson(lesson.manifest, bytes);
    localStorage.setItem(ADDED, '1');
    return true;
  } catch {
    return false; // offline on the very first visit, storage blocked, or a bad file: no sample
  }
}
