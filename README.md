# Inkcast

Record a whiteboard lesson as pen strokes plus a compressed voice track, and replay them in sync.
A 10-minute lesson should be about 1–2 MB. It works offline, with no server and no accounts.
It's built for students on cheap Android phones with expensive data.

Built for **Ryze Hacks 2026** (Accessible Education track).

**Try it:** https://inkcast.25008.workers.dev (open it once online; after that it works in airplane
mode, and Android Chrome can install it).

## What it does

**Teachers** (any phone, tablet or laptop):

- Write on a notebook page and talk. Pen, a partial eraser, 4 inks, undo, and as many pages as needed.
- Pausing the recording ends a step (so does turning the page). While paused, add an optional
  one-line note for that step, e.g. "Subtract 3 from both sides", or a question with 2–4 answers
  that stops the lesson until the student answers.
- Save, then share the lesson file on WhatsApp or anywhere else. It's a small `.inkcast` file.

**Students** (cheap Android phones, expensive data):

- Open the file: Import in the Library, or "Share to Inkcast" from WhatsApp once the app is
  installed.
- Watch the ink appear in sync with the teacher's voice. Step mode stops after each step, with
  **Hear again** and **Next step**. Speed 0.75× / 1× / 1.25×.
- The step's note is shown under the board and read by screen readers, for students who can't hear
  the voice or who read the teaching language better than they hear it.
- While paused, look back at earlier pages.
- Pick the voice's language when a lesson has several: the same handwriting, explained in English,
  French or Arabic. The ink keeps pace with each voice step by step, and the notes and questions
  follow the chosen language. The sample lesson has all three (about 0.5 MB in total).
- High contrast, black on white or white on black (for students who find a bright page glaring),
  with stronger, thicker ink. One button in the Library and the Player steps through the looks;
  it also turns on by itself if the phone asks for more contrast, and follows the phone's dark mode.
- Everything works offline. Lessons stay on the phone; nothing is uploaded anywhere.

The app is in English, French and Arabic (right-to-left layout; the board and the maths never
mirror). Voices can be in any language, including spoken-only ones like Hassaniya.

## Measurements

Measured on the current build. "Headless Chrome" means a desktop Chrome with no screen, driven by a
script.

| What | Result |
| --- | --- |
| Voice | Opus at 24 kbit/s: about 180 KB a minute, so about 1.8 MB for 10 minutes |
| Ink | A busy 10-minute lesson (300 strokes) is about 23 KB zipped; the welcome page's ink is 0.7 KB |
| Same lesson as 360p video | About 50 MB for 10 minutes (we compare with ~5 MB/min on purpose: a low quality) |
| App shell (JS + CSS + service worker + HTML, gzipped) | About 48 KB |
| Offline | Loads with the server shut down, after one visit (tested in headless Chrome) |
| Playback on a slow phone | CPU slowed 6× in headless Chrome, busy 4-page lesson: 60 fps while ink is written; during long eraser swipes on a full page the slowest frames drop to about 17 fps |

## What was done before the event

Before the hackathon (Dec 8–9) I wrote a product brief and design mockups
([docs/PROJECT_BRIEF.md](docs/PROJECT_BRIEF.md)). I also built a throwaway prototype in a separate
folder to try out the browser APIs. **No code from that prototype is in this repository.**
Every commit here was written during the event (Dec 10–17, 2026).

## How it works

- A lesson is a zip: `manifest.json` (title, steps, notes), `events.json` (pen strokes as integer
  points with times, eraser drags, page turns) and the voice as audio. The format is defined in
  [src/engine/format/types.ts](src/engine/format/types.ts) and every imported file is validated.
- Playback is driven by the audio element's clock: the ink is redrawn for wherever the voice is,
  so ink and voice can't drift apart.
- A hand-written service worker ([src/sw.ts](src/sw.ts)) keeps the app on the phone.
- No server, no accounts, no analytics, no AI.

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
- **Sample lesson ("Solving 2x + 3 = 11")**: the voice was generated with
  [ElevenLabs](https://elevenlabs.io) text-to-speech; it is not a real teacher. The ink is drawn in
  code by [scripts/make-sample.ts](scripts/make-sample.ts), timed to the voice, and the file is made
  with the app's own encoder. The app itself has no AI features: teachers record their own voice.
- [ffmpeg](https://ffmpeg.org): turns the sample's voice clips into one small Opus track (build script only)
