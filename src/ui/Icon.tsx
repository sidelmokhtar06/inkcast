import type { ComponentChildren } from 'preact';

/** 24×24 line icon; pass <path>s as children. Decorative: the button carries the label. */
export function Icon(props: { class: string; filled?: boolean; children: ComponentChildren }) {
  return (
    <svg
      viewBox="0 0 24 24"
      class={props.class}
      fill={props.filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      {props.children}
    </svg>
  );
}
