import { useState } from 'preact/hooks';
import { decode } from './engine/format/decode';
import type { Lesson } from './engine/format/types';
import type { Take } from './engine/recorder';
import { Library } from './screens/Library';
import { Replay } from './screens/Replay';
import { Save } from './screens/Save';
import { Studio } from './screens/Studio';
import { getLesson } from './store/db';

type Screen =
  | { name: 'library' }
  | { name: 'studio' }
  | { name: 'save'; take: Take }
  | { name: 'play'; lesson: Lesson };

// The app opens on the Library for now; it opens on the sample lesson once that exists.
export function App() {
  const [screen, setScreen] = useState<Screen>({ name: 'library' });
  const toLibrary = () => setScreen({ name: 'library' });

  async function open(id: string) {
    const stored = await getLesson(id);
    if (!stored) return;
    // Checked again on open: cheap, and the stored bytes are what every other phone will get.
    setScreen({ name: 'play', lesson: decode(new Uint8Array(await stored.file.arrayBuffer())) });
  }

  switch (screen.name) {
    case 'library':
      return <Library onRecord={() => setScreen({ name: 'studio' })} onOpen={(id) => void open(id)} />;
    case 'studio':
      return <Studio onDone={(take) => setScreen({ name: 'save', take })} onBack={toLibrary} />;
    case 'save':
      return <Save take={screen.take} onSaved={toLibrary} onDiscard={toLibrary} />;
    case 'play':
      return <Replay lesson={screen.lesson} onBack={toLibrary} />;
  }
}
