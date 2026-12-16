import { describe, expect, it } from 'vitest';
import en from './en.json';
import fr from './fr.json';
import ar from './ar.json';
import { chooseLang, pickLang } from './index';

// Every English key must exist in the other languages, so no screen falls back by accident.
describe('translations', () => {
  for (const [name, dict] of Object.entries({ fr, ar })) {
    it(`${name} has every English key`, () => {
      expect(Object.keys(dict).sort()).toEqual(Object.keys(en).sort());
    });
  }
});

describe('chooseLang', () => {
  it('uses the language the user picked', () => {
    expect(chooseLang('ar', ['fr-FR'])).toBe('ar');
  });

  it('otherwise follows the phone, ignoring the region', () => {
    expect(chooseLang(null, ['de-DE', 'fr-MR', 'en'])).toBe('fr');
  });

  it('falls back to English, and ignores a saved value it does not know', () => {
    expect(chooseLang('xx', ['de'])).toBe('en');
  });
});

describe('pickLang', () => {
  it("names the language of the text pick() shows: the UI's if there, else the first one", () => {
    expect(pickLang({ fr: 'Résoudre', en: 'Solving' })).toBe('en'); // the UI starts in English
    expect(pickLang({ ar: 'حل', fr: 'Résoudre' })).toBe('ar');
    expect(pickLang({})).toBeUndefined();
  });
});
