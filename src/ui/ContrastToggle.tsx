import { t } from '../i18n';
import { highContrast, setContrast } from './theme';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-highlight';

/** A half-filled circle (the usual contrast symbol) plus aria-pressed, so the state isn't colour alone. */
export function ContrastToggle() {
  const on = highContrast();
  return (
    <button
      type="button"
      aria-label={t('theme.contrast')}
      title={t('theme.contrast')}
      aria-pressed={on}
      onClick={() => setContrast(!on)}
      class={`grid size-11 shrink-0 place-items-center rounded-full bg-kraft aria-pressed:bg-navy aria-pressed:text-paper ${FOCUS}`}
    >
      <svg viewBox="0 0 24 24" class="size-6" aria-hidden="true">
        <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2" />
        <path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor" />
      </svg>
    </button>
  );
}
