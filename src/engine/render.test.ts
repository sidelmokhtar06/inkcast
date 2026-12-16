import { afterEach, describe, expect, it } from 'vitest';
import { CONTRAST_PALETTE, PALETTE, inkColor, setHighContrast } from './render';

/** WCAG contrast ratio of a #rrggbb colour against white. */
function contrastOnWhite(hex: string): number {
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const [r, g, b] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255));
  const l = 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  return 1.05 / (l + 0.05);
}

describe('ink themes', () => {
  afterEach(() => setHighContrast(false));

  it('remaps the same palette index, so old lessons follow the theme too', () => {
    expect(inkColor(1)).toBe(PALETTE[1]);
    setHighContrast(true);
    expect(inkColor(1)).toBe(CONTRAST_PALETTE[1]);
    expect(inkColor(9)).toBe(CONTRAST_PALETTE[0]); // unknown index: the first ink, never nothing
  });

  it('every high-contrast ink reaches 7:1 on white (WCAG AAA)', () => {
    for (const hex of CONTRAST_PALETTE) expect(contrastOnWhite(hex)).toBeGreaterThanOrEqual(7);
  });
});
