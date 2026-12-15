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

// Voice languages are named in their own script, the same in every UI language. No flags.
export const VOICE_LANGS = [
  { code: 'en', name: 'English', short: 'EN' },
  { code: 'fr', name: 'Français', short: 'FR' },
  { code: 'ar', name: 'العربية', short: 'ع' },
  { code: 'mey', name: 'Hassaniya', short: 'HAS' },
] as const;

// Only the UI chrome flips in Arabic; the board stays LTR (it sets its own dir).
export function applyLang(next: Lang): void {
  lang = next;
  document.documentElement.lang = next;
  document.documentElement.dir = next === 'ar' ? 'rtl' : 'ltr';
}
