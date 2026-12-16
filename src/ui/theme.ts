import { setHighContrast } from '../engine/render';

// High contrast: on if the user turned it on; else on if the phone asks for more contrast.
const STORE_KEY = 'inkcast.contrast';
const listeners = new Set<() => void>();
let on = false;

export function highContrast(): boolean {
  return on;
}

/** For useSyncExternalStore(subscribeTheme, highContrast). */
export function subscribeTheme(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Call once before the first render, so the page never flashes the paper theme. */
export function initTheme(): void {
  const saved = read();
  // matchMedia is feature-detected: older browsers just start in the paper theme.
  const phone = typeof matchMedia === 'function' && matchMedia('(prefers-contrast: more)').matches;
  apply(saved === null ? phone : saved === '1');
}

/** The user pressed the contrast button: switch, remember it, and re-render whatever listens. */
export function setContrast(next: boolean): void {
  apply(next);
  try {
    localStorage.setItem(STORE_KEY, next ? '1' : '0');
  } catch {
    // Storage blocked: the choice just won't survive a reload.
  }
  for (const fn of listeners) fn();
}

function apply(next: boolean): void {
  on = next;
  // CSS swaps the colour tokens on <html data-theme="contrast">; the engine swaps the inks.
  if (next) document.documentElement.dataset.theme = 'contrast';
  else delete document.documentElement.dataset.theme;
  setHighContrast(next);
}

function read(): string | null {
  try {
    return localStorage.getItem(STORE_KEY);
  } catch {
    return null;
  }
}
