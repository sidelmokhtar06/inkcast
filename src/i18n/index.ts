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

// Only the UI chrome flips in Arabic; the board stays LTR (it sets its own dir).
export function applyLang(next: Lang): void {
  lang = next;
  document.documentElement.lang = next;
  document.documentElement.dir = next === 'ar' ? 'rtl' : 'ltr';
}
