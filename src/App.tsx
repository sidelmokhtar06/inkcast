import { useState } from 'preact/hooks';
import type { Take } from './engine/recorder';
import { Replay } from './screens/Replay';
import { Studio } from './screens/Studio';

// Record, then check the take. The Player and Library screens come next.
export function App() {
  const [take, setTake] = useState<Take | null>(null);
  // A fresh Studio (new board, new recorder) each time the teacher records again.
  return take ? <Replay take={take} onRedo={() => setTake(null)} /> : <Studio onDone={setTake} />;
}
