// Generates the sample lesson's voice with ElevenLabs: one mp3 per step, into scripts/sample-voice/.
// Then `npx jiti scripts/make-sample.ts` builds the lesson from them.
//
// The key is read from your terminal only. Never write it into a file in this repo.
//
//   ELEVENLABS_API_KEY=... node scripts/make-voice.mjs --list            list your voices and their ids
//   ELEVENLABS_API_KEY=... node scripts/make-voice.mjs                   make en-1/2/3.mp3 with a calm voice
//   ELEVENLABS_API_KEY=... VOICE_ID=... node scripts/make-voice.mjs      the same, with the voice you pick
//   ELEVENLABS_API_KEY=... node scripts/make-voice.mjs fr ar             French and Arabic (fr-1/2/3, ar-1/2/3)

import { mkdirSync, writeFileSync } from 'node:fs';

const KEY = process.env.ELEVENLABS_API_KEY;
const VOICE = process.env.VOICE_ID;
const API = 'https://api.elevenlabs.io/v1';

// One text per step: the same words as the step notes and ink in make-sample.ts.
const TEXTS = {
  'en-1':
    "Let's solve this equation: two x plus three equals eleven. Our goal is to get x on its own. Right now, three is added to two x. So what can we do to both sides to get rid of it? Think about it before you go on.",
  'en-2':
    'We subtract three from both sides. Whatever we do to one side, we do to the other, so the equation stays balanced. Eleven minus three is eight, so two x equals eight. Now x is multiplied by two. So we divide both sides by two. Eight divided by two is four. x equals four.',
  'en-3':
    "Let's check our answer on a new page. We put four in place of x. Two times four is eight. Eight plus three is eleven. That's exactly the right side. So x equals four is correct. Well done!",
  'fr-1':
    "Résolvons cette équation : deux x plus trois égale onze. Notre but, c'est d'avoir x tout seul. Pour l'instant, on ajoute trois à deux x. Alors, que peut-on faire des deux côtés pour l'enlever ? Réfléchis avant de continuer.",
  'fr-2':
    "On soustrait trois des deux côtés. Ce qu'on fait d'un côté, on le fait de l'autre, pour garder l'équilibre. Onze moins trois égale huit, donc deux x égale huit. Maintenant, x est multiplié par deux. Alors on divise les deux côtés par deux. Huit divisé par deux égale quatre. x égale quatre.",
  'fr-3':
    'Vérifions notre réponse sur une nouvelle page. On remplace x par quatre. Deux fois quatre égale huit. Huit plus trois égale onze. C’est exactement le côté droit. Donc x égale quatre, c’est juste. Bravo !',
  'ar-1':
    'لِنَحُلَّ هذه المعادلة: اثنان إكس زائد ثلاثة يساوي أحد عشر. هدفنا أن نجعل إكس وحده. الآن، ثلاثة مضافة إلى اثنين إكس. فماذا نفعل في الطرفين للتخلص منها؟ فكّر قبل أن تُكمل.',
  'ar-2':
    'نطرح ثلاثة من الطرفين. ما نفعله في طرف نفعله في الطرف الآخر، حتى تبقى المعادلة متوازنة. أحد عشر ناقص ثلاثة يساوي ثمانية، إذن اثنان إكس يساوي ثمانية. الآن إكس مضروب في اثنين، فنقسم الطرفين على اثنين. ثمانية على اثنين يساوي أربعة. إكس يساوي أربعة.',
  'ar-3':
    'لنتحقق من الجواب في صفحة جديدة. نعوّض إكس بأربعة. اثنان في أربعة يساوي ثمانية. ثمانية زائد ثلاثة يساوي أحد عشر. وهذا هو الطرف الأيمن تمامًا. إذن إكس يساوي أربعة صحيح. أحسنت!',
};

// Which languages to make: `node scripts/make-voice.mjs fr ar` makes only those. Default: English.
const LANGS = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const wanted = LANGS.length ? LANGS : ['en'];

if (!KEY) {
  console.error('Set ELEVENLABS_API_KEY in your terminal first (see the top of this file).');
  process.exit(1);
}

// Rachel, one of ElevenLabs' ready-made voices: calm and clear. Used when we can't list voices.
const DEFAULT_VOICE = { voice_id: '21m00Tcm4TlvDq8ikWAM', name: 'Rachel', labels: { default: 'calm' } };
const about = (v) => `${v.name} (${Object.values(v.labels ?? {}).join(', ')})`;

// Listing voices needs the key's "Voices: read" permission. A key made only for speech can't, which is fine.
const res = await fetch(`${API}/voices`, { headers: { 'xi-api-key': KEY } });
const voices = res.ok ? (await res.json()).voices : null;

if (process.argv.includes('--list')) {
  if (!voices) throw new Error(`ElevenLabs said ${res.status}: ${await res.text()}`);
  for (const v of voices) console.log(`${v.voice_id}  ${about(v)}`);
  process.exit(0);
}

// VOICE_ID wins. Else a calm voice made for narration or teaching, if we can see the list. Else Rachel.
// The free plan can only use the account's built-in ("premade") voices through the API, so try those first.
const calm = (v) => /narrat|educat|calm|warm|informative/i.test(JSON.stringify(v.labels ?? {}) + (v.description ?? ''));
const free = voices?.filter((v) => v.category === 'premade') ?? [];
const chosen = VOICE
  ? (voices?.find((v) => v.voice_id === VOICE) ?? { voice_id: VOICE, name: VOICE })
  : (free.find(calm) ?? free[0] ?? voices?.find(calm) ?? voices?.[0] ?? DEFAULT_VOICE);
console.log(`Voice: ${about(chosen)}`);

mkdirSync('scripts/sample-voice', { recursive: true });
for (const [name, text] of Object.entries(TEXTS).filter(([n]) => wanted.includes(n.split('-')[0]))) {
  const res = await fetch(`${API}/text-to-speech/${chosen.voice_id}?output_format=mp3_44100_128`, {
    method: 'POST',
    headers: { 'xi-api-key': KEY, 'content-type': 'application/json', accept: 'audio/mpeg' },
    body: JSON.stringify({
      text,
      model_id: 'eleven_multilingual_v2',
      // A calm teacher: steady, not dramatic, a little slower than normal speech.
      voice_settings: { stability: 0.6, similarity_boost: 0.75, style: 0, use_speaker_boost: true, speed: 0.92 },
    }),
  });
  if (!res.ok) throw new Error(`${name}: ElevenLabs said ${res.status}: ${await res.text()}`);
  const file = `scripts/sample-voice/${name}.mp3`;
  writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  console.log(`Wrote ${file}`);
}
console.log('Done. Now build the lesson: npx jiti scripts/make-sample.ts');
