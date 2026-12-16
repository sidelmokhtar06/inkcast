import { t } from '../i18n';
import { THEMES, currentTheme, setTheme, type Theme } from './theme';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-highlight';
const NAMES = { paper: 'theme.paper', contrast: 'theme.contrast', dark: 'theme.dark' } as const;

/** One button that steps through paper → black on white → white on black. Its icon is a small page
 *  in the current look with an "A" on it, and its label names the look, so it's never colour alone. */
export function ContrastToggle() {
  const now = currentTheme();
  const next: Theme = THEMES[(THEMES.indexOf(now) + 1) % THEMES.length]!;
  const name = `${t('theme.label')}: ${t(NAMES[now])}`;
  // Fixed colours on purpose: the icon shows the look itself, whatever the theme tokens are.
  const [page, ink] = now === 'dark' ? ['#000000', '#FFFFFF'] : now === 'contrast' ? ['#FFFFFF', '#000000'] : ['#FBF7EC', '#1F2A44'];
  return (
    <button
      type="button"
      aria-label={name}
      title={name}
      onClick={() => setTheme(next)}
      class={`grid size-11 shrink-0 place-items-center rounded-full bg-kraft ${FOCUS}`}
    >
      <svg viewBox="0 0 24 24" class="size-7" aria-hidden="true">
        <rect x="3" y="3" width="18" height="18" rx="4" fill={page} stroke={ink} stroke-width={now === 'paper' ? 1.5 : 2.5} />
        <text x="12" y="17" text-anchor="middle" font-size="13" font-weight="700" fill={ink} font-family="system-ui, sans-serif">
          A
        </text>
      </svg>
    </button>
  );
}
