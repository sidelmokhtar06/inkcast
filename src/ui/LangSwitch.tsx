import { VOICE_LANGS, currentLang, setLang, t, type Lang } from '../i18n';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-highlight';

/** EN · FR · ع: each language in its own script, no flags (a flag is a country, not a language). */
export function LangSwitch() {
  const now = currentLang();
  return (
    <div role="group" aria-label={t('lang.label')} class="flex rounded-full bg-kraft p-1">
      {(['en', 'fr', 'ar'] as Lang[]).map((code) => {
        const info = VOICE_LANGS.find((l) => l.code === code)!;
        return (
          <button
            type="button"
            key={code}
            lang={code}
            aria-label={info.name}
            aria-pressed={now === code}
            onClick={() => setLang(code)}
            class={`h-11 min-w-11 rounded-full px-3 font-semibold aria-pressed:bg-navy aria-pressed:text-paper ${FOCUS}`}
          >
            {info.short}
          </button>
        );
      })}
    </div>
  );
}
