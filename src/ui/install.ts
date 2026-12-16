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
