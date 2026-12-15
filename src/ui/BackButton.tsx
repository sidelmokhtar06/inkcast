import { t } from '../i18n';
import { Icon } from './Icon';

/** Round back button. The arrow points the other way in Arabic: it's UI chrome, not the board. */
export function BackButton(props: { onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={t('nav.back')}
      title={t('nav.back')}
      onClick={props.onClick}
      class="-ms-2 grid size-11 shrink-0 place-items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-highlight"
    >
      <Icon class="size-6 rtl:-scale-x-100">
        <path d="M15 5l-7 7 7 7" />
      </Icon>
    </button>
  );
}
