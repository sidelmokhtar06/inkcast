import { describe, expect, it } from 'vitest';
import en from './en.json';
import fr from './fr.json';
import ar from './ar.json';

// Every English key must exist in the other languages, so no screen falls back by accident.
describe('translations', () => {
  for (const [name, dict] of Object.entries({ fr, ar })) {
    it(`${name} has every English key`, () => {
      expect(Object.keys(dict).sort()).toEqual(Object.keys(en).sort());
    });
  }
});
