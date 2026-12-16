# Inkcast: project brief

Read this before building any feature. It explains what Inkcast is, who it's for, how it should
look and behave, and what's in and out of scope. CLAUDE.md holds the coding rules; this file holds
the product.

---

## 1. The idea in one paragraph

Inkcast records whiteboard lessons as **data instead of video**: pen strokes with timestamps, plus
compressed voice. Playback redraws the ink in sync with the voice, so it looks like a video, but a
10-minute lesson is about 1–2 MB instead of tens of MB. Lessons work offline, stay sharp when
zoomed, can carry narration in several languages over the same ink, and pause for
"pause and try" questions so students answer instead of just watching.

**One-line pitch:** Lessons that fit on any phone, in your language.

## 2. The problem

- Mobile data is expensive for students in low- and middle-income countries. A video lesson can
  cost a real share of a student's data budget.
- Around 40% of the world's population is not taught in a language they speak or understand
  (UNESCO). Many students learn STEM in a school language (French, English) while thinking in
  their home language (Arabic, Hassaniya, Wolof, Hindi…).
- Cheap phones struggle with video, and lessons are usually passive: students watch but don't
  practise.

Origin story: the founder studied STEM in French in Mauritania while thinking in Arabic and
Hassaniya. Mauritania is the first test case; the product is for students anywhere with the same
problems.

## 3. Who uses it

| User | Device | What they want |
| --- | --- | --- |
| **Student** (main user, ~13–22) | Cheap Android phone, slow or expensive data, often offline | Understand a lesson in their language, at their own pace, without burning data |
| **Teacher** | Laptop, tablet or a better phone | Record a lesson quickly by writing and talking, add questions, send it to students over WhatsApp |

Teachers record on any device. Students watch on cheap phones.

## 4. What makes it different

1. **Tiny files:** ink + voice, not pixels (~50–100× smaller than a screen video; measure it).
2. **Offline-first:** installable PWA; lessons live on the phone.
3. **Multilingual:** one set of strokes, several narration tracks (e.g. EN / FR / AR), one-tap switch.
   The UI flips to right-to-left for Arabic; the math does not.
4. **Active learning:** checkpoints stop the lesson and ask a question before the teacher shows the
   answer.
5. **Accessible:** captions per step (deaf and hard-of-hearing students), high contrast, crisp zoom,
   step-by-step mode, keyboard support, screen-reader labels.
6. **No accounts, no server:** lessons spread the way students already share files (WhatsApp,
   Bluetooth, Nearby Share).

Closest prior art: ShowMe, Educreations, Explain Everything (all export video), Scrimba (records
events instead of pixels, but for code only, online only). Inkcast brings the events-not-pixels
idea to handwriting, offline, multilingual and interactive.

## 5. Screens

### 5.1 Player (the app opens here)
- Header: back, lesson title, subject + duration + current voice language, high-contrast button.
- **Board**: notebook paper (ruled lines, red margin). Ink redraws in sync with the voice. The
  pen position shows as a small dot while writing.
- **Caption bar** at the bottom of the board: the teacher's text for the current step.
- Step row: ◀ previous step · "Step 7 of 18" · next step ▶ · "Hear again" (replays this step).
- Timeline: progress bar, ◆ diamonds for checkpoints (filled = answered, outline = coming).
- Bottom: language switch (EN / FR / ع), big play/pause, speed (1×).
- Pinch to zoom; strokes re-render sharp.

### 5.2 Checkpoint card
- The lesson pauses; a sheet slides up: "Your turn", the question, 2–4 large answer buttons.
- Wrong answer: ✕ "Not quite" + a hint + "Show me the step" (steps back and replays).
- Right answer: ✓ "Correct" + a one-line explanation + "Continue the lesson".
- Right/wrong is always shown with an icon and words, never colour alone.

### 5.3 End of lesson
- "You answered 2 of 2", then: Next lesson (if it's part of a series), Watch again, Share.
- First time only: suggest "Add Inkcast to your home screen to watch offline".

### 5.4 Library
- Title "Lessons", storage line ("4 lessons, 6.3 MB, all work offline"), Import button.
- **Continue watching** section first (lessons started but not finished).
- **Subject tabs**: All · Maths · Physics · Chemistry · Biology · Other (show only those present).
- Lessons grouped by subject, then by **series** (ordered parts), then single lessons.
- Each lesson row: thumbnail (last frame), title, duration + size, language badges, progress
  (✓ done / 45% / not started), share button.
- Empty state: "No lessons yet. Open a sample lesson or import one someone sent you."

### 5.5 Studio (recording)
- Header: red dot + "Recording", timer, mic level, Finish.
- Tool rail: pen, eraser, undo, ink colours (graphite, red, blue, green), ∑ math symbols, new page.
- Bottom: "Add question ◆", big record/pause button, page number + size so far.
- Hold the pen still at the end of a stroke to snap it to a line, circle, rectangle or arrow.
- Microphone permission is asked only when the teacher taps Record, with one line explaining why.

### 5.6 Save lesson (after Finish)
- Title (per language), subject (chips), series + part number (optional), level (optional free
  text, e.g. "Grade 9"), teacher name (optional), narration language.
- Optional: write a caption for each step (can be done later).

### 5.7 Add another voice (re-voice)
- The lesson replays one step at a time; the teacher speaks in another language and taps Next.
- Each tap records an anchor so the new voice lines up with the same ink.

### 5.8 Share sheet
- Tick which voices to include; the file size updates live.
- **Size reveal**: big number (e.g. "0.8 MB") + bar compared with the same lesson as a screen
  video (use the real measured size).
- Send (system share: WhatsApp, Bluetooth, Nearby Share) or Save file to this phone.

## 6. User flows

**Student, first open:** link opens → Player with a sample lesson, in the phone's language if
available, with a small banner "Voice: English · Change" → play → checkpoint → end screen → Library.

**Student, receiving a lesson:** WhatsApp file → Share to Inkcast (or Import) → lands in the
Library under its subject/series → play.

**Teacher:** Library → Record a lesson → Studio → Finish → Save lesson → Library → Share, or
Add another voice.

No welcome screens or onboarding. The lesson is the onboarding. Teach features in context with
one-time tips (first checkpoint, first use of step mode), shown once.

## 7. How lessons are organised

Three levels: **Subject → Series → Lesson.**

- Subject: fixed list (Maths, Physics, Chemistry, Biology, Other).
- Series: optional ordered group ("Linear equations", parts 1–4). Finishing a part offers the next.
- Lesson: one recording.

Set once by the teacher on the Save screen and stored in the file, so a lesson sent over WhatsApp
lands in the right place automatically. No folders, custom tags or curriculum mapping.

## 8. The .inkcast file (summary)

A zip containing:
- `manifest.json`: format + version, id, titles per language, subject, series {name, part},
  level, teacher, board size, palette, duration, tracks (one per language: lang, dir, file, mime,
  bytes, duration, timeMap), checkpoints (time, question per language, choices, answer, hint),
  captions per step per language.
- `events.json`: time-ordered strokes, shapes, symbols, erases, undos and page breaks. Integer
  coordinates, delta-encoded points, colours as palette indices.
- `audio/<lang>.webm` (or `.m4a`): one voice track per language, mono, ~16–32 kbps.
- `thumb.webp`: last frame for the Library.

Events come first so a lesson can open silently before audio downloads (data saver). Full spec:
see the blueprint's file-format section and `src/engine/format/types.ts`.

## 9. Design system (direction A: "notebook", chosen Dec 8)

**Identity:** the whole app is a school notebook, not an app with a notebook inside. The Player
screen IS the page; the Library is a desk with notebook pages, divider tabs, tape and stamps.
Confident, not quiet: filled shapes, big titles, one dark navy anchor per screen.
Mockups: "Inkcast Screens" canvas, frames starting "A ·" (the v1 frames are rejected).

| Token | Value | Use |
| --- | --- | --- |
| Paper | `#FBF7EC` | Board / Player background, lesson cards |
| Ruled line | `#D5E0EA` | Lines every 36 px |
| Margin line | `#E8A39B` | Vertical red margin, full height, always on the left (board never mirrors) |
| Desk | `#F1EAD8` | Library and other list screens |
| Kraft | `#E2D6BA` / `#EDE4CF` | Secondary filled buttons, tape, badges |
| Ink navy | `#1F2A44` | Text, icons, the dock, primary buttons |
| Secondary text | `#556070` | Meta text |
| Highlighter yellow | `#F2C94C` | ONLY play, record, resume, current position (incl. caption highlight), checkpoint marker |
| Sticky note | `#F7E08A` | Checkpoint card only |
| Subjects (solid / tint) | Maths `#2F5DA8`/`#DCE6F4` · Physics `#C8423B`/`#EBCBC6` · Chemistry `#2E7D5B`/`#C9E2D5` · Biology `#7A5F12`/`#F0E6C4` (added Dec 9: ochre, white text passes contrast) · All/Other `#E2D6BA` | Divider tabs and subject panels, always with the subject name |
| Ink: graphite / red / blue / green | `#2B2B2B` / `#C8423B` / `#2F5DA8` / `#2E7D5B` | Lesson ink (palette indices 0–3) |
| Right / wrong | `#1F6B4B` on `#E6F2EC` / `#A3332D` on `#FBEAE8` | Checkpoint feedback, always with ✓/✕ + text |

- **Type:** Rubik for Latin and Arabic (one family, both scripts), weights 400 + 600 only,
  self-hosted subsets. Titles big (28–34 px). Arabic body ≥ 15–17 px, line-height ~1.6.
  The handwriting font on the canvas mockups only fakes ink; the app draws real strokes.
- **Shapes:** pill buttons; 12–14 px radius on cards, 18 px on subject panels, 28 px on the dock.
  Filled buttons, no outline-only circles.
- **Touch targets:** ≥ 44×44 px; play/record 68–76 px.
- **Themes:** Paper (default), Chalkboard (dark green board, chalk colours), High contrast. Ink
  colours remap per theme because files store palette indices.
- **RTL:** UI flips for Arabic (logical CSS only). The board, math, timeline and step ◀ ▶ do NOT
  mirror.
- **Motion:** only where it explains something (checkpoint note sliding up, ink being drawn).
  Respect `prefers-reduced-motion`. Tilts are static CSS, never animated.
- **Never:** colour as the only signal, emoji icons, gradient decoration, onboarding carousels,
  stock photos, mascots, blurred glows, uppercase labels, flags for languages.

### Patterns

- **Player = the page:** paper fills the screen, red margin top to bottom, title starts after
  the margin. The subject hangs from the top edge as a divider tab ("∑ Maths").
- **Caption on the lines:** current step's caption is written on the ruled lines with a yellow
  highlighter stroke behind it (counts as "current position").
- **Navy dock:** one solid navy bar at the bottom: row 1 ◀ "Step 7 of 18" ▶ + "Hear again";
  row 2 segmented timeline; row 3 languages · big yellow play · speed.
- **Segmented timeline:** one segment per step; done = paper colour, current = taller + yellow,
  upcoming = faint; ◆ (yellow outline) above checkpoint steps.
- **Checkpoint = sticky note:** yellow note, slight tilt (−1.2°), tape on top, answers on cream
  cards with A/B/C circles, feedback = icon + "Not quite." + hint, one navy action.
- **Library:** big "Lessons" title + storage line; "Continue watching" = a taped, tilted
  notebook page with ink preview and yellow resume; subjects = binder divider tabs (active tab
  taller and joined to its solid panel); lessons = paper cards on the panel; "Record a lesson" =
  full-width navy button.
- **Lesson row:** thumbnail with a stamp on its corner (✓ Done / dashed "New") · title ·
  "Part 2 · 4 min · 0.8 MB" · language badges · share. Size is shown everywhere: it's our pitch.
- **Language buttons:** native script ("English", "Français", "العربية", "Hassaniya"; short
  EN / FR / ع). No flags: a flag is a country, not a language.
- **Arabic:** maths inside Arabic text is wrapped in `<bdi dir="ltr">` (or U+2066…U+2069 in
  strings). Arabic rows need more line height: test long Arabic lists.

### Layout across devices (decided Dec 15)

- **One board shape:** every lesson's board is a 4:5 portrait page (1000 × 1250 grid, stored × 2).
  Changed Dec 15 evening from 4:3, to match a notebook page and the prototype. A lesson recorded
  on a laptop looks the same on a portrait phone. The board is as large as the screen allows.
- **Pages:** a lesson can have up to 50 pages ("‹ Page 2 of 3 › + New page" under the board).
  Turning the page also starts a new step. Students can look back at earlier pages while paused.
- **Player in landscape:** the board takes the full height; title, notes and controls sit in a
  column beside it.
- **Tools on the short side:** one navy tray, at the bottom in portrait and on the side in
  landscape (laptop, tablet, phone on its side). Pen, eraser, one colour button that opens the
  4 inks, undo, then the yellow record button. Fits a 360 px phone.
- **Microphone:** a one-line "why" sheet before the browser's prompt (skipped if already
  allowed), and a separate sheet that explains how to unblock it.

### Finger writing (decided Dec 8)

Dec 15: only the Must below is built. The Should and Stretch items are cut for the hackathon (§12).

- **Must:** stroke smoothing at capture + a minimum stroke width.
- **Should:** "Write big" pad: a strip that shows a zoomed piece of the board; the teacher
  writes large, ink lands small inside a moving box (→ space, ↵ new line). Capture-time
  transform only, no format change. Fallback: two-finger zoom while writing.
- **Should:** typed text tool (T): new `text` event (bump format version), appears letter by
  letter on playback. Words by keyboard, maths by finger.
- **Stretch, only if a 1-hour spike scores ~9/10:** $P shape matching for ~25 maths symbols
  (0–9 + − × ÷ = ( ) x y √ → <), shown as a suggestion chip the teacher taps; saved as a
  symbol event. No ML model, no server. Pitch line: "simple shape matching, no AI".

## 10. Writing style in the app

Plain, short, active. Name things by what the user does: "Record a lesson", "Add question",
"Send", "Save file to this phone". Errors say what happened and what to do; they don't apologise.
All strings go through i18n (EN, FR, AR); UI follows the phone's language.

## 11. Sample lessons (preloaded)

Basic, universal topics so anyone understands them in seconds:

1. **Solving 2x + 3 = 11** (Maths): the hero demo; EN + FR + AR voices; checkpoint "What's the
   next step?".
2. **Forces and F = ma** (Physics): shows drawing: arrows, a box, shape snapping.
3. **Balancing H₂ + O₂ → H₂O** (Chemistry): step-by-step with a clear right answer.

At least one lesson also has a Hassaniya voice to show spoken-language support. 3–4 minutes each,
2 checkpoints each, captions on every step.

Dec 15: lesson 1 comes first and must be excellent (judges see it first). Its extra voices are
recorded by me and added to the file directly; there is no re-voice screen. Lessons 2–3 only if
time allows.

## 12. Scope

| Tier | Features |
| --- | --- |
Revised Dec 15 so everything in the demo video is built and polished:

| Tier | Features |
| --- | --- |
| **Must ship** | Record ink + voice, synced playback, step mode, captions, high contrast, offline Library (PWA, flat list), share/import files, size reveal, checkpoints, language switch with RTL UI |
| **Should ship** | Crisp pinch zoom, continue watching, data saver |
| **Cut for the hackathon** | Re-voice screen (sample voices are added by hand), series, subject tabs, shape snapping, math symbols, Chalkboard theme, "Write big" pad, typed text, $P symbol matching |
| **Stretch** | Student question pins, student notes layer, QR transfer between phones |
| **Never** | Accounts, server, AI transcription/translation, camera/video, analytics |

**Status, Dec 16 afternoon.** Built: record ink + voice, synced playback, step mode (stop after each
step, hear again, speed), step notes (the "captions"), checkpoints (questions that stop the lesson),
three looks (paper, black on white, white on black; follows "more contrast" and dark mode), pages,
offline Library with install and lesson covers, share / import / "Share to Inkcast", size compared
with video, language switch with RTL UI, delete with undo, safe recording (auto-pause, keep the take
if the mic is lost), continue watching, a clear message when the phone is full, several voices per
lesson with a voice switch, **Add a voice** (the re-voice screen, first cut, then built), maths kept
left to right in Arabic notes, and app updates that download only changed files.
All Must ship is built. Not built: data saver, pinch zoom.

When time is short: polish the must-ship features before adding should-ship ones. A small app that
works smoothly beats a big one that stutters in the demo.

## 13. Success for the hackathon (Ryze Hacks 2026, Dec 10–17)

- Live link that installs and works in airplane mode.
- 1 excellent preloaded lesson with 2+ languages and 2 checkpoints (more lessons if time allows).
- Measured size: Inkcast vs screen video vs WhatsApp-compressed video.
- Real quotes from 2–3 students and a teacher.
- 3-minute demo video showing: the size reveal, a checkpoint, the language switch.

## 14. Questions to ask before building something new

1. Does it work offline on a cheap Android phone?
2. Does it add to the download size? Is that worth it?
3. Does it work in Arabic (RTL) as well as English?
4. Can someone who can't hear, or can't see colours well, still use it?
5. Is it in the must-ship list? If not, is the must-ship list done?
