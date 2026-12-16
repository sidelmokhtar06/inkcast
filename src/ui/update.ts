// App updates. The service worker downloads a new version in the background and takes over at
// once (sw.ts), but the page already open still runs the old code. We tell the user and let them
// reload when it suits them: reloading by ourselves could cut a recording or a lesson short.

let ready = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

const CHECK_EVERY = 30 * 60_000; // an installed app may stay open for days: look again when it comes back

/** Call once the service worker is registered. */
export function watchUpdates(reg: ServiceWorkerRegistration): void {
  // The very first install also "changes" the controller (from none): that's not an update.
  let controlled = navigator.serviceWorker.controller !== null;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (controlled) {
      ready = true;
      emit();
    }
    controlled = true;
  });
  // Opening the app already checks. After that, check when it comes back to the screen (switching
  // back to it, unlocking the phone), at most every 30 minutes: the check is one ~2 KB file.
  let last = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || Date.now() - last < CHECK_EVERY) return;
    last = Date.now();
    reg.update().catch(() => {}); // offline: try again next time
  });
}

export const updateReady = (): boolean => ready;

export function subscribeUpdate(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
