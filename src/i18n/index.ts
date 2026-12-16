import en from './en.json';
import fr from './fr.json';
import ar from './ar.json';

export type Lang = 'en' | 'fr' | 'ar';
type Key = keyof typeof en;

const dicts: Record<Lang, Record<string, string>> = { en, fr, ar };
let lang: Lang = 'en';

// Missing key in fr/ar → English, so a half-translated file never shows a blank.
export function t(key: Key): string {
  return dicts[lang][key] ?? en[key];
}

export function currentLang(): Lang {
  return lang;
}

/** Fills {name} placeholders: fill(t('library.storage'), { size: '1.8' }). */
export function fill(text: string, values: Record<string, string>): string {
  return text.replace(/\{(\w+)\}/g, (m, k: string) => values[k] ?? m);
}

/** Lesson text in the UI language if the teacher wrote one, else the first language given. */
export function pick(text: Record<string, string>): string {
  return text[lang] ?? Object.values(text)[0] ?? '';
}

/** The language of the text pick() returns, for lang="…" (screen readers then use the right voice). */
export function pickLang(text: Record<string, string>): string | undefined {
  return text[lang] !== undefined ? lang : Object.keys(text)[0];
}

// Voice languages are named in their own script, the same in every UI language. No flags.
export const VOICE_LANGS = [
  { code: 'en', name: 'English', short: 'EN' },
  { code: 'fr', name: 'Français', short: 'FR' },
  { code: 'ar', name: 'العربية', short: 'ع' },
  { code: 'mey', name: 'Hassaniya', short: 'HAS' },
] as const;

export const UI_LANGS: Lang[] = ['en', 'fr', 'ar'];
const STORE_KEY = 'inkcast.lang';
const listeners = new Set<() => void>();

/** The language the user picked wins; else the phone's first language we have; else English. */
export function chooseLang(saved: string | null, phone: readonly string[]): Lang {
  if (UI_LANGS.includes(saved as Lang)) return saved as Lang;
  for (const tag of phone) {
    const base = tag.toLowerCase().split('-')[0] as Lang;
    if (UI_LANGS.includes(base)) return base;
  }
  return 'en';
}

/** Call once before the first render. */
export function initLang(): void {
  applyLang(chooseLang(readSaved(), navigator.languages ?? [navigator.language]));
}

/** The user picked a language: switch, remember it, and re-render whatever listens. */
export function setLang(next: Lang): void {
  applyLang(next);
  try {
    localStorage.setItem(STORE_KEY, next);
  } catch {
    // Private mode or storage blocked: the choice just won't survive a reload.
  }
  for (const fn of listeners) fn();
}

/** For useSyncExternalStore(subscribeLang, currentLang). */
export function subscribeLang(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function readSaved(): string | null {
  try {
    return localStorage.getItem(STORE_KEY);
  } catch {
    return null;
  }
}

// Only the UI chrome flips in Arabic; the board stays LTR (it sets its own dir).
function applyLang(next: Lang): void {
  lang = next;
  document.documentElement.lang = next;
  document.documentElement.dir = next === 'ar' ? 'rtl' : 'ltr';
}
