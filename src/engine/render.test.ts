import { afterEach, describe, expect, it } from 'vitest';
import { CONTRAST_PALETTE, DARK_PALETTE, PALETTE, inkColor, setInkTheme } from './render';

/** WCAG contrast ratio between two #rrggbb colours. */
function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    const [r, g, bl] = [1, 3, 5].map((i) => lin(parseInt(hex.slice(i, i + 2), 16) / 255));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

describe('ink themes', () => {
  afterEach(() => setInkTheme('paper'));

  it('remaps the same palette index, so old lessons follow the theme too', () => {
    expect(inkColor(1)).toBe(PALETTE[1]);
    setInkTheme('contrast');
    expect(inkColor(1)).toBe(CONTRAST_PALETTE[1]);
    setInkTheme('dark');
    expect(inkColor(1)).toBe(DARK_PALETTE[1]);
    expect(inkColor(9)).toBe(DARK_PALETTE[0]); // unknown index: the first ink, never nothing
  });

  it('every high-contrast ink reaches 7:1 on its page (WCAG AAA)', () => {
    for (const hex of CONTRAST_PALETTE) expect(contrast(hex, '#FFFFFF')).toBeGreaterThanOrEqual(7);
    for (const hex of DARK_PALETTE) expect(contrast(hex, '#000000')).toBeGreaterThanOrEqual(7);
  });
});
