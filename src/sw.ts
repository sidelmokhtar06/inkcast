/// <reference lib="webworker" />
// The service worker: keeps a copy of every app file on the phone, so Inkcast opens with no
// network after the first visit. Hand-written; vite-plugin-pwa only fills in __WB_MANIFEST
// (the list of built files, each with a revision) at build time.

type Precache = { url: string; revision: string | null }[];
// `self` is typed for pages by the rest of the project; this names it as the worker it is here.
const sw = self as unknown as ServiceWorkerGlobalScope;

// The build replaces self.__WB_MANIFEST with the list (it looks for that exact text).
const files: Precache = (self as unknown as { __WB_MANIFEST: Precache }).__WB_MANIFEST;
// One cache per build: any changed file gives a new name, so old and new never mix.
const CACHE = `inkcast-${hash(files.map((f) => f.url + (f.revision ?? '')).join('|'))}`;
const url = (path: string) => new URL(path, sw.registration.scope).href;
// The app page is kept under its real address, the folder itself: hosts like Cloudflare Pages
// redirect /index.html to /, and Chrome refuses a redirected response when opening a page.
const HOME = url('./');

// Each version's cache also keeps the revision of every file it holds, so the next version can tell
// which files are unchanged.
const REVISIONS = url('__revisions.json');

sw.addEventListener('install', (e) => {
  // Everything is in place before this version takes over; if one file fails, the old version stays.
  e.waitUntil(fill());
  void sw.skipWaiting(); // one bundle, loaded at start: a page already open keeps working
});

/**
 * Fills this version's cache. A file the phone already has (same address, same revision) is copied
 * from the old cache instead of downloaded again: data costs money for our users, and an update
 * that changes one file shouldn't cost the whole app (~0.7 MB, mostly the sample lesson).
 */
async function fill(): Promise<void> {
  // Address → revision. "" for built scripts and styles: their name changes with their content.
  // (The list can repeat a file; a Map keeps one.)
  const want = new Map(files.map((f) => [f.url === 'index.html' ? HOME : url(f.url), f.revision ?? '']));
  const cache = await caches.open(CACHE);

  const kept = new Map<string, Cache>(); // address → an old cache holding that exact file
  for (const name of await caches.keys()) {
    if (!name.startsWith('inkcast-') || name === CACHE) continue;
    const old = await caches.open(name);
    let revs: Record<string, string>;
    try {
      revs = (await (await old.match(REVISIONS))?.json()) ?? {};
    } catch {
      continue; // a version from before this list existed: its files are downloaded once more
    }
    for (const [addr, rev] of want) if (revs[addr] === rev && !kept.has(addr)) kept.set(addr, old);
  }

  await Promise.all(
    [...want].map(async ([addr, rev]) => {
      const same = await kept.get(addr)?.match(addr);
      if (same) return cache.put(addr, same);
      // A changed file: ask the server ("no-cache"), never a stale copy from the browser's own cache.
      const res = await fetch(addr, { cache: rev ? 'no-cache' : 'default' });
      if (!res.ok) throw new Error(`${addr}: ${res.status}`);
      return cache.put(addr, res);
    }),
  );
  await cache.put(REVISIONS, new Response(JSON.stringify(Object.fromEntries(want))));
}

sw.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      for (const name of await caches.keys()) if (name.startsWith('inkcast-') && name !== CACHE) await caches.delete(name);
      await sw.clients.claim();
    })(),
  );
});

// A lesson shared to Inkcast waits here until the app picks it up. Not "inkcast-…", so a new app
// version doesn't delete it.
const INBOX = 'shared-inbox';

sw.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method === 'POST' && new URL(req.url).pathname.endsWith('/share-target')) {
    e.respondWith(receiveShare(req));
    return;
  }
  if (req.method !== 'GET' || new URL(req.url).origin !== sw.location.origin) return;
  // Cache first: on a slow or costly connection the app opens instantly and uses no data.
  // Opening the app (a navigation) always gets the cached app page. ignoreVary: servers often send
  // "Vary: Origin", and module scripts carry an Origin header, so the stored copy would never match.
  e.respondWith(
    (async () => {
      const key = req.mode === 'navigate' ? HOME : req;
      const cached = await caches.match(key, { ignoreSearch: true, ignoreVary: true });
      return cached ? unredirected(cached) : fetch(req);
    })(),
  );
});

/** Keeps the shared file, then opens the app, which checks and saves it (src/store/shared.ts). */
async function receiveShare(req: Request): Promise<Response> {
  try {
    const file = (await req.formData()).get('lesson');
    if (file instanceof File) await (await caches.open(INBOX)).put(url('shared-lesson'), new Response(file));
  } catch {
    // nothing usable was shared: the app just opens
  }
  return Response.redirect(url('./?shared=1'), 303);
}

/** A copy of a response that no longer says it came through a redirect (see HOME above). */
async function unredirected(res: Response): Promise<Response> {
  if (!res.redirected) return res;
  return new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers: res.headers });
}

/** A short text fingerprint (FNV-1a); only used to name the cache. */
function hash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}
