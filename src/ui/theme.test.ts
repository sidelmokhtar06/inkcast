import { describe, expect, it } from 'vitest';
import { chooseTheme } from './theme';

describe('chooseTheme', () => {
  it("the user's choice wins over the phone", () => {
    expect(chooseTheme('paper', true, true)).toBe('paper');
    expect(chooseTheme('dark', false, false)).toBe('dark');
  });
  it('reads the on/off value the first version stored', () => {
    expect(chooseTheme('1', false, false)).toBe('contrast');
    expect(chooseTheme('0', true, false)).toBe('paper');
  });
  it('follows the phone: more contrast, then light or dark', () => {
    expect(chooseTheme(null, false, true)).toBe('paper');
    expect(chooseTheme(null, true, false)).toBe('contrast');
    expect(chooseTheme(null, true, true)).toBe('dark');
    expect(chooseTheme('junk', true, true)).toBe('dark');
  });
});
