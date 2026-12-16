import { setInkTheme, type InkTheme } from '../engine/render';

// The look: paper (default), high contrast black on white, or high contrast white on black.
export type Theme = InkTheme;
export const THEMES: Theme[] = ['paper', 'contrast', 'dark'];

const STORE_KEY = 'inkcast.contrast';
const listeners = new Set<() => void>();
let now: Theme = 'paper';

export function currentTheme(): Theme {
  return now;
}

/** For useSyncExternalStore(subscribeTheme, currentTheme). */
export function subscribeTheme(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** The user's choice wins. Else, if the phone asks for more contrast, follow its dark mode setting. */
export function chooseTheme(saved: string | null, moreContrast: boolean, darkMode: boolean): Theme {
  if (THEMES.includes(saved as Theme)) return saved as Theme;
  if (saved === '1') return 'contrast'; // stored by the first version (on/off only)
  if (saved === '0') return 'paper';
  return moreContrast ? (darkMode ? 'dark' : 'contrast') : 'paper';
}

/** Call once before the first render, so the page never flashes the wrong look. */
export function initTheme(): void {
  // matchMedia is feature-detected: older browsers just start on paper.
  const ask = (q: string) => typeof matchMedia === 'function' && matchMedia(q).matches;
  apply(chooseTheme(read(), ask('(prefers-contrast: more)'), ask('(prefers-color-scheme: dark)')));
}

/** The user picked a look: switch, remember it, and re-render whatever listens. */
export function setTheme(next: Theme): void {
  apply(next);
  try {
    localStorage.setItem(STORE_KEY, next);
  } catch {
    // Storage blocked: the choice just won't survive a reload.
  }
  for (const fn of listeners) fn();
}

function apply(next: Theme): void {
  now = next;
  // CSS swaps the colour tokens on <html data-theme="…">; the engine swaps the inks.
  if (next === 'paper') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = next;
  setInkTheme(next);
}

function read(): string | null {
  try {
    return localStorage.getItem(STORE_KEY);
  } catch {
    return null;
  }
}
