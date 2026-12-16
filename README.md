# Inkcast

Record a whiteboard lesson as pen strokes plus a compressed voice track, and replay them in sync.
A 10-minute lesson should be about 1–2 MB. It works offline, with no server and no accounts.
It's built for students on cheap Android phones with expensive data.

Built for **Ryze Hacks 2026** (Accessible Education track).

## What was done before the event

Before the hackathon (Dec 8–9) I wrote a product brief and design mockups
([docs/PROJECT_BRIEF.md](docs/PROJECT_BRIEF.md)). I also built a throwaway prototype in a separate
folder to try out the browser APIs. **No code from that prototype is in this repository.**
Every commit here was written during the event (Dec 10–17, 2026).

## Run it

```
npm install
npm run dev        # dev server (add --host to open it on a phone on the same Wi-Fi)
npm test           # Vitest
npm run build && npm run preview
```

## Tools and credits

- [Preact](https://preactjs.com), [Vite](https://vite.dev), [Tailwind CSS](https://tailwindcss.com),
  [TypeScript](https://www.typescriptlang.org), [Vitest](https://vitest.dev)
- [fflate](https://github.com/101arrowz/fflate): zips and unzips .inkcast files
- [idb](https://github.com/jakearchibald/idb): stores lessons on the phone (IndexedDB)
- [fix-webm-duration](https://github.com/yusitnikov/fix-webm-duration): adds the missing duration to
  Chrome's WebM voice recordings so they can be seeked
- [vite-plugin-pwa](https://vite-pwa-org.netlify.app): writes the web app manifest and the list of
  files our own service worker keeps for offline use (build time only; none of its code ships)
