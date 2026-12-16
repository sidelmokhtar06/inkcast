# Inkcast

Offline PWA that records whiteboard lessons as pen-stroke events + compressed voice, and replays
them in sync. A 10-minute lesson should be ~1–2 MB. Built solo for Ryze Hacks 2026
(Accessible Education track). Deadline: submit by Dec 17, 22:00 UTC.

Users: students worldwide on cheap Android phones with expensive data, often taught in a language
that isn't their home language. Teachers record on any device; students watch on cheap phones.

## Non-negotiables

- No server, no accounts, no analytics, no AI features in the app. Everything runs on the device.
- Must work offline after first load (service worker + IndexedDB).
- Must stay fast on a low-end Android phone. Never trade that for a nicer effect.
- App shell budget: under 150 KB gzipped, excluding fonts. Ask before adding any dependency.
- Allowed dependencies: preact, idb, fflate, fix-webm-duration, vite-plugin-pwa, tailwindcss, vitest.

## Stack

TypeScript (strict), Preact via preact/compat, Vite, Tailwind CSS, Canvas 2D, MediaRecorder,
IndexedDB (`idb`), vite-plugin-pwa in injectManifest mode, fflate, Vitest.
Use context7 for current docs on Vite, vite-plugin-pwa, Tailwind and Preact.

## Commands

- `npm run dev`: dev server (use `--host` to test on a phone on the same Wi-Fi)
- `npm test`: Vitest
- `npm run build && npm run preview`: production build; test offline here, never in dev
- `npm run typecheck`: `tsc --noEmit`

## Layout

```
src/engine/      plain TypeScript, NO Preact imports. clock, capture, recorder, render,
                 playback, timemap, snap, format/{types,encode,decode}.ts
src/store/db.ts  IndexedDB: lessons, audio blobs, progress
src/screens/     Studio.tsx, Player.tsx, Library.tsx
src/ui/          Timeline, CheckpointCard, LangSwitch, ShareSheet
src/i18n/        ar.json, fr.json, en.json (one flat key → string map each)
public/lessons/  sample lessons as .inkcast files (sample.inkcast = the built-in first lesson)
```

## Core rules (read before touching the engine)

- `src/engine/format/types.ts` is the single source of truth for the file format. Change it
  first, then encode/decode, then tests. Never change the format silently: bump `version`.
- Playback clock = the audio element's currentTime, mapped through the track's timeMap.
  Never drive playback from setInterval or Date.now().
- Recording clock starts on MediaRecorder's `start` event, not when `start()` is called.
- Strokes never live in component state. Drawing uses refs + requestAnimationFrame only.
  Components get coarse state (playing, step, lang) via useSyncExternalStore.
- Colours are palette indices, never hex, in events. Themes remap the palette.
- Coordinates in events are integers on the board grid × manifest.board.scale.
- The board never mirrors in RTL. Math stays LTR. Only UI chrome flips.
- Every imported file is untrusted: validate manifest + events with type guards before use.
- Feature-detect getCoalescedEvents, navigator.canShare, storage.persist; fall back quietly.

## UI rules

- CSS logical properties only (ps-/pe-/ms-/me-, start-/end-). Never left/right for layout.
- Touch targets ≥ 44×44 px. Visible focus ring on every control.
- Never use colour alone to carry meaning (add a shape, icon or text).
- All user-facing strings go through `t('key')`. No hard-coded text in components.
- Set `lang` and `dir` on <html> when the UI language changes.

## Pre-event prep (honesty rule)

- `../inkcast_prep` is a throwaway prototype written Dec 8–9, BEFORE the event. Use its
  PROGRESS.md and docs/PROJECT_BRIEF.md as notes only. Never copy code from it into this repo.
- Every commit here is real work done during the event. Never backdate or squash history.

## How to work with me

- For any change touching more than 2 files: show a short plan first and wait for my OK.
- Small steps. One feature per session. Stop after each working step so I can test on my phone.
- Write or update Vitest tests for anything in src/engine (format round-trip, timeMap, steps).
- Run `npm run typecheck` and `npm test` before saying something is done.
- Explain any non-obvious code in 1–2 lines. I must be able to explain every part to judges.
- If you're not sure an API works on Android Chrome, say so and suggest a 5-minute test.
- Don't refactor code I didn't ask you to touch. Don't rename files without asking.
- Commit messages: short, imperative ("Add step grouping to playback").
- No AI attribution anywhere: no Co-Authored-By lines, no "Generated with" footers, no assistant
  name in commits, code comments or README. (AI tools are listed in the Devpost submission form.)

## Current focus

Update this line each morning: Dec 16 (afternoon): all features in (covers, Arabic maths, Add a voice, cheap updates), README refreshed. Next: phone checks, testers; feature freeze Dec 17 12:00 UTC, then measurements, video, write-up.

Plan: Dec 15 board + record/replay (done) · Dec 16 .inkcast format + tests, Library, offline, en/fr/ar,
deploy, send link to testers in the evening · Dec 17 morning: record sample lesson voices, polish,
accessibility pass; feature freeze at 12:00 UTC · Dec 17 afternoon: measurements, video, write-up.
Scope cuts and the fixed 4:3 board: docs/PROJECT_BRIEF.md §9 "Layout across devices" and §12.
