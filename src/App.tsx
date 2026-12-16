import { useState } from 'preact/hooks';
import { useSyncExternalStore } from 'preact/compat';
import { decode } from './engine/format/decode';
import type { Lesson } from './engine/format/types';
import type { Take } from './engine/recorder';
import { Library } from './screens/Library';
import { Player } from './screens/Player';
import { Save } from './screens/Save';
import { Studio } from './screens/Studio';
import { Welcome } from './screens/Welcome';
import { currentLang, subscribeLang } from './i18n';
import { getLesson } from './store/db';

type Screen =
  | { name: 'welcome' }
  | { name: 'library' }
  | { name: 'studio' }
  | { name: 'save'; take: Take }
  | { name: 'play'; lesson: Lesson };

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
  const [screen, setScreen] = useState<Screen>(() => ({ name: seenWelcome() ? 'library' : 'welcome' }));
  const toLibrary = () => setScreen({ name: 'library' });
  const leaveWelcome = (next: Screen) => {
    try {
      localStorage.setItem(WELCOMED, '1');
    } catch {
      // not remembered: the welcome shows again next time
    }
    setScreen(next);
  };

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
          onRecord={() => setScreen({ name: 'studio' })}
          onOpen={open}
          onAbout={() => setScreen({ name: 'welcome' })}
        />
      );
    case 'studio':
      return <Studio onDone={(take) => setScreen({ name: 'save', take })} onBack={toLibrary} />;
    case 'save':
      return <Save take={screen.take} onSaved={toLibrary} onDiscard={toLibrary} />;
    case 'play':
      return <Player lesson={screen.lesson} onBack={toLibrary} />;
  }
}
