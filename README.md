# Inkcast

**Whiteboard lessons that fit on a cheap phone.** A teacher writes and talks; Inkcast keeps the pen
strokes and a small voice track, not a video. A 10-minute lesson is about 2 MB instead of about
50 MB, and students watch it offline, in the language they understand best.

Built solo for **Ryze Hacks 2026** (Accessible Education track).

**▶ Try it: https://inkcast.xyz** (backup link: https://inkcast.sidi-elmokhtar.workers.dev). Open it once online. After that it works in
airplane mode, and Android Chrome can install it like an app. A sample lesson is already inside.

**🎬 Demo video (2:37): https://youtu.be/nI8U9NOIbQY**

![Four phone screens: the lesson library, a lesson playing with the ink and its note, a question
that stops the lesson, and the same lesson in Arabic with white ink on black](docs/images/students.png)

## Why

Many students learn on old Android phones where every megabyte costs money, often in a language
that isn't their home language. A recorded lesson is usually a video, and most of that video is a
picture of a whiteboard that barely changes.

Inkcast records what actually happens: where the pen goes, when, and what the teacher says. The
student's phone draws the ink again, in sync with the voice.

![Bar chart: a 10-minute lesson is about 1.9 MB with Inkcast and about 50 MB as 360p video](docs/images/size.svg)

## For students

- **Watch it step by step.** The lesson stops after each step, with **Hear again** and **Next step**.
  Speed 0.75× / 1× / 1.25×, and earlier pages can be looked at while paused.
- **Answer questions.** The teacher can add a question with 2–4 answers. The lesson waits for the
  right answer, with the teacher's hint after a wrong one.
- **Choose the voice's language.** One lesson can carry the same handwriting explained in several
  languages (the sample has English, French and Arabic). The ink keeps pace with whichever voice is
  playing, and the notes and questions follow it.
- **Read along.** Each step can have a short note under the board, read out by screen readers, for
  students who can't hear the voice or read the teaching language better than they hear it.
- **Carry on later.** Inkcast remembers where you stopped and which questions you answered. The
  library shows "Step 2 of 3" or "✓ Watched".
- **See it clearly.** Three looks: the paper notebook, black on white, and white on black, with
  stronger, thicker ink. High contrast turns on by itself when the phone asks for more contrast,
  and follows the phone's dark mode.
- **Use your language.** The app is in English, French and Arabic, with a right-to-left layout in
  Arabic. The board and the maths never mirror.

## For teachers

![Two phone screens of the recording studio: writing a triangle while recording, then paused with
"Add a note or question"](docs/images/teachers.png)

- **Write and talk.** Pen, a partial eraser, 4 inks, undo and as many pages as you need, on any
  phone, tablet or laptop.
- **Pause to make steps.** Every pause ends a step, and so does turning the page. While paused, add a
  one-line note ("Subtract 3 from both sides") or a question.
- **Share a small file.** Save, then send the `.inkcast` file on WhatsApp or anywhere else. Students
  open it with **Import**, or with **Share → Inkcast** once the app is installed.
- **Add a voice in your language.** A colleague who speaks another language opens your lesson and
  taps **Add a voice**. Your handwriting replays step by step while they explain it, and they tap
  **Next step** as they go. The lesson now has both voices, and students pick one. One teacher
  writes; many teachers can explain.
- **Arabic maths stays readable.** In notes and questions written in Arabic, maths like
  `2 × 4 + 3 = 11` keeps its left-to-right order instead of being flipped by the browser.

## Built for real phones

- **Offline first.** A service worker keeps the app on the phone, and lessons live in the phone's
  storage. Nothing is uploaded anywhere: no server, no accounts, no analytics, no AI.
- **Cheap updates.** When a new version comes out, the phone downloads only the files that changed,
  then shows an **Update** button. It never reloads by itself in the middle of a lesson.
- **Honest about space.** If the phone is full, Inkcast says so plainly, and a teacher can still
  send the recording as a file instead of losing it.
- **Accessible.** Every control has a name for screen readers, a visible focus ring and a touch
  target of at least 44 px. Meaning is never carried by colour alone.
- **Small.** The whole app is about 56 KB gzipped.

## How it works

```mermaid
flowchart LR
  T["Teacher writes and talks"] --> F[".inkcast file<br/>strokes + voice, ~2 MB"]
  F -- "WhatsApp, Bluetooth, USB…" --> S["Student's phone<br/>(offline)"]
  F -. "a colleague adds a voice" .-> F
  S --> P["Ink redrawn in sync<br/>with the chosen voice"]
```

- **A lesson is a zip** with `manifest.json` (title, steps, notes, questions, voices),
  `events.json` (pen strokes as whole-number points with times, eraser drags, undo, page turns) and
  one audio file per voice. The format is defined in one place,
  [src/engine/format/types.ts](src/engine/format/types.ts), and every imported file is checked
  before it is used.
- **The voice is the clock.** Playback reads the audio's current time and redraws the ink for that
  moment, so ink and voice can't drift apart. Each voice has a small time map that lines it up with
  the ink, which is how one drawing can carry voices of different lengths.
- **Drawing stays fast.** Strokes are drawn on a canvas inside `requestAnimationFrame`, never through
  the UI framework, and moving forward only draws the new bits of ink.
- **Plain, tested engine.** Everything in [src/engine](src/engine) is plain TypeScript with Vitest
  tests: the file format, time maps, steps, erasing, covers and adding voices (119 tests).

## Measurements

Measured on the current build. "Headless Chrome" means a desktop Chrome with no screen, driven by a
script.

| What | Result |
| --- | --- |
| Voice | Opus at 24 kbit/s: about 180 KB a minute, so about 1.8 MB for 10 minutes |
| Ink | A busy 10-minute lesson (300 strokes) is about 23 KB zipped |
| Same lesson as 360p video | About 50 MB for 10 minutes (we compare with ~5 MB/min on purpose: a low quality) |
| Sample lesson | 53 seconds with 3 voices (English, French, Arabic): 0.55 MB |
| App shell (JS + CSS + service worker + HTML, gzipped) | About 56 KB |
| App update | Only changed files are downloaded (tested: a new sample = 2 files, not 10) |
| Offline | Loads with the server shut down, after one visit (tested in headless Chrome) |
| Playback on a slow phone | CPU slowed 6× in headless Chrome, busy 4-page lesson: 60 fps while ink is written; during long eraser swipes on a full page the slowest frames drop to about 17 fps |

## Limits and what's next

- **Measured, not yet field-tested.** The numbers above come from headless Chrome with a slowed-down
  CPU. Testing on real low-end phones with teachers and students is the next step.
- **Long eraser swipes** on a full page are the slowest part of playback (about 17 fps at worst).
- **Voices are added one language at a time**, by a teacher who speaks it. Next: spoken-only
  languages such as Hassaniya and Wolof, and lessons grouped into series.

## Built during the event

All the code in this repository was written during Ryze Hacks 2026 (Dec 10–17). The commit history
is unedited, so every commit's date can be checked with `git log`.

Before the event I only planned: on Dec 8–9 I wrote a product brief
([docs/PROJECT_BRIEF.md](docs/PROJECT_BRIEF.md)) and tried the browser APIs in a throwaway
prototype. That prototype is not in this repository, and none of its code was copied here.

## Run it

```
npm install
npm run dev        # dev server (add --host to open it on a phone on the same Wi-Fi)
npm test           # Vitest
npm run build && npm run preview   # test offline here, not in dev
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
- [Cloudflare Workers](https://workers.cloudflare.com): hosts the app's static files
- [gen.xyz](https://gen.xyz): the inkcast.xyz domain
- **Sample lesson ("Solving 2x + 3 = 11")**: the voices were generated with
  [ElevenLabs](https://elevenlabs.io) text-to-speech; they are not real teachers. The ink is drawn in
  code by [scripts/make-sample.ts](scripts/make-sample.ts), timed to the voices, and the file is
  made with the app's own encoder. The app itself has no AI features: teachers record their own
  voice.
- [ffmpeg](https://ffmpeg.org): turns the sample's voice clips into small Opus tracks (build script only)
- [ImageMagick](https://imagemagick.org): put the README screenshots together. The screenshots were
  taken from the app itself in headless Chrome at phone size.
- **Demo video**: narration is an AI voice made with [ElevenLabs](https://elevenlabs.io). The app
  footage is screen recordings of the live app in headless Chrome at phone size, edited with ffmpeg.
  Music: "Wallpaper" by Kevin MacLeod ([incompetech.com](https://incompetech.com)), licensed under
  [Creative Commons: By Attribution 4.0](http://creativecommons.org/licenses/by/4.0/).

## License

MIT, see [LICENSE](LICENSE). The demo music is by Kevin MacLeod under CC BY 4.0 (see credits above).
