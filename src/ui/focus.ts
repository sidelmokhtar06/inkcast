/**
 * ref={focusOnMount}: focus this element when it appears. Instead of autoFocus, which browsers honour
 * only once per page load, so a second sheet or step end would leave focus behind. Kept as one stable
 * function on purpose: an inline ref callback would run on every render and keep stealing focus.
 */
export function focusOnMount(el: HTMLElement | null): void {
  el?.focus();
}
