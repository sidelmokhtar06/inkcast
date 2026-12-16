import { useEffect, useRef, useState } from 'preact/hooks';
import { useSyncExternalStore } from 'preact/compat';
import { decode } from './engine/format/decode';
import type { Lesson } from './engine/format/types';
import type { Take } from './engine/recorder';
import { AddVoice } from './screens/AddVoice';
import { Library, importError } from './screens/Library';
import { Player } from './screens/Player';
import { Save } from './screens/Save';
import { Studio } from './screens/Studio';
import { Welcome } from './screens/Welcome';
import { currentLang, subscribeLang } from './i18n';
import { currentTheme, subscribeTheme } from './ui/theme';
import { getLesson, saveLesson } from './store/db';
import { takeShared } from './store/shared';

type Screen =
  | { name: 'welcome' }
  | { name: 'library'; notice?: string }
  | { name: 'studio' }
  | { name: 'save'; take: Take }
  | { name: 'play'; lesson: Lesson }
  | { name: 'voice'; lesson: Lesson };

const WELCOMED = 'inkcast.welcomed';

function seenWelcome(): boolean {
  try {
    return localStorage.getItem(WELCOMED) === '1';
  } catch {
    return false; // storage blocked: show the welcome, it's harmless
  }
}

// First launch opens on the Welcome page; after that, straight to the Library.
export function App() {
  useSyncExternalStore(subscribeLang, currentLang); // re-render every screen when the language changes
  useSyncExternalStore(subscribeTheme, currentTheme); // and when the look changes
  const [screen, setScreen] = useState<Screen>(() => ({ name: seenWelcome() ? 'library' : 'welcome' }));
  const toLibrary = () => setScreen({ name: 'library' });

  // A new screen moves focus to its heading, so a screen reader says where you are now (otherwise
  // focus is left on a button that no longer exists). Not on first load: the page starts at the top.
  const firstScreen = useRef(true);
  useEffect(() => {
    if (firstScreen.current) {
      firstScreen.current = false;
      return;
    }
    const heading = document.querySelector<HTMLElement>('main h1');
    if (!heading) return;
    heading.tabIndex = -1; // focusable by script only, never a Tab stop
    heading.focus({ preventScroll: true });
  }, [screen]);
  const leaveWelcome = (next: Screen) => {
    try {
      localStorage.setItem(WELCOMED, '1');
    } catch {
      // not remembered: the welcome shows again next time
    }
    setScreen(next);
  };

  // Opened by "Share to Inkcast": check the file like any import, save it, and play it at once.
  useEffect(() => {
    void takeShared().then(async (bytes) => {
      if (!bytes) return;
      try {
        const lesson = decode(bytes);
        await saveLesson(lesson.manifest, bytes);
        leaveWelcome({ name: 'play', lesson });
      } catch (e) {
        leaveWelcome({ name: 'library', notice: importError(e) });
      }
    });
  }, []);

  /** Throws if the stored lesson can't be read: the Library shows a message. */
  async function open(id: string) {
    const stored = await getLesson(id);
    if (!stored) throw new Error('lesson not found');
    // Checked again on open: cheap, and the stored bytes are what every other phone will get.
    setScreen({ name: 'play', lesson: decode(new Uint8Array(await stored.file.arrayBuffer())) });
  }

  switch (screen.name) {
    case 'welcome':
      return (
        <Welcome onWatch={() => leaveWelcome({ name: 'library' })} onTeach={() => leaveWelcome({ name: 'studio' })} />
      );
    case 'library':
      return (
        <Library
          key={screen.notice ?? ''}
          onRecord={() => setScreen({ name: 'studio' })}
          onOpen={open}
          onAbout={() => setScreen({ name: 'welcome' })}
          notice={screen.notice}
        />
      );
    case 'studio':
      return <Studio onDone={(take) => setScreen({ name: 'save', take })} onBack={toLibrary} />;
    case 'save':
      return <Save take={screen.take} onSaved={toLibrary} onDiscard={toLibrary} />;
    case 'play':
      return (
        <Player
          key={screen.lesson.manifest.tracks.length} // a new voice: start fresh with it
          lesson={screen.lesson}
          onBack={toLibrary}
          onAddVoice={() => setScreen({ name: 'voice', lesson: screen.lesson })}
        />
      );
    case 'voice':
      return (
        <AddVoice
          lesson={screen.lesson}
          onBack={() => setScreen({ name: 'play', lesson: screen.lesson })}
          onDone={(lesson) => setScreen({ name: 'play', lesson })}
        />
      );
  }
}
