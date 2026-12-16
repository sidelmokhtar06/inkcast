// "Install app": Android Chrome offers to put the app on the home screen with a
// beforeinstallprompt event. We keep it and show our own button. Other browsers never fire it,
// so the button simply never appears there.

type InstallPrompt = Event & { prompt: () => Promise<void> };

let offer: InstallPrompt | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

/** Start listening as early as possible: the event can fire before the Library is on screen. */
export function watchInstall(): void {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // no browser mini-bar; our button asks instead
    offer = e as InstallPrompt;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    offer = null;
    emit();
  });
}

export const canInstall = (): boolean => offer !== null;

export function subscribeInstall(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Shows the browser's own install dialog (an offer can be used once). */
export async function install(): Promise<void> {
  const o = offer;
  offer = null;
  emit();
  await o?.prompt();
}

/** Already running as an installed app (home-screen icon): no install hints. */
export function isInstalled(): boolean {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true // iPhone Safari
  );
}

/** iPhone and iPad install from Safari's Share menu, not from a browser offer. */
export function isApple(): boolean {
  // iPadOS reports itself as a Mac, but a Mac has no touch screen.
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
}
