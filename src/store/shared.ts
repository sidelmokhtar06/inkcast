// The other half of "Share to Inkcast" (src/sw.ts keeps the shared file and opens /?shared=1).

/** The bytes of a lesson just shared to Inkcast, once; null if the app wasn't opened by a share. */
export async function takeShared(): Promise<Uint8Array | null> {
  if (!new URLSearchParams(location.search).has('shared')) return null;
  history.replaceState(null, '', location.pathname); // a reload must not import it again
  try {
    const inbox = await caches.open('shared-inbox');
    const key = new URL(`${import.meta.env.BASE_URL}shared-lesson`, location.origin).href;
    const res = await inbox.match(key);
    if (!res) return null;
    await inbox.delete(key);
    return new Uint8Array(await res.arrayBuffer());
  } catch {
    return null; // no Cache API (no service worker): sharing to the app can't have happened
  }
}
