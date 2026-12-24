const { test } = require('node:test');
const assert = require('node:assert');
const {
  FUN_THEME_KEYS, FUN_THEMES, CLASSIC, SURPRISE, storageKey, parseChoice, readChoice, writeChoice,
  nextChoice, themeOfTheDay, effectiveFunTheme, greetingFor,
} = require('./funThemes.cjs');

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (k) => (data.has(k) ? data.get(k) : null),
    setItem: (k, v) => data.set(k, String(v)),
    removeItem: (k) => data.delete(k),
    data,
  };
}

test('every theme key has its details', () => {
  assert.deepStrictEqual(Object.keys(FUN_THEMES), FUN_THEME_KEYS);
  for (const key of FUN_THEME_KEYS) {
    assert.ok(FUN_THEMES[key].label && FUN_THEMES[key].effect && /^#[0-9a-f]{6}$/.test(FUN_THEMES[key].color));
  }
  assert.strictEqual(FUN_THEMES.starry.dark, true);
});

test('a stored choice is read back, and anything unreadable means the normal look', () => {
  assert.deepStrictEqual(parseChoice('{"mode":"theme","theme":"garden"}'), { mode: 'theme', theme: 'garden' });
  assert.deepStrictEqual(parseChoice('{"mode":"surprise"}'), { mode: SURPRISE });
  for (const raw of [null, '', 'not json', '{"mode":"theme","theme":"neon"}', '{"mode":"other"}', '[]', '42']) {
    assert.deepStrictEqual(parseChoice(raw), CLASSIC, String(raw));
  }
});

test('choices are kept per user, and the normal look clears the stored value', () => {
  const storage = memoryStorage();
  writeChoice(storage, 7, { mode: 'theme', theme: 'ocean' });
  assert.deepStrictEqual(readChoice(storage, 7), { mode: 'theme', theme: 'ocean' });
  assert.deepStrictEqual(readChoice(storage, 8), CLASSIC);
  writeChoice(storage, 7, CLASSIC);
  assert.strictEqual(storage.data.has(storageKey(7)), false);
});

test('blocked storage falls back to the normal look without throwing', () => {
  const blocked = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); }, removeItem() { throw new Error('blocked'); } };
  assert.deepStrictEqual(readChoice(blocked, 1), CLASSIC);
  assert.doesNotThrow(() => writeChoice(blocked, 1, { mode: 'theme', theme: 'sakura' }));
});

test('picking a theme turns it on, and picking it again goes back to the normal look', () => {
  const sakura = nextChoice(CLASSIC, 'sakura');
  assert.deepStrictEqual(sakura, { mode: 'theme', theme: 'sakura' });
  assert.deepStrictEqual(nextChoice(sakura, 'winter'), { mode: 'theme', theme: 'winter' });
  assert.deepStrictEqual(nextChoice(sakura, 'sakura'), CLASSIC);
  assert.deepStrictEqual(nextChoice(sakura, null), CLASSIC);
  assert.deepStrictEqual(nextChoice(sakura, 'neon'), sakura);
});

test('Surprise me toggles, and shows one theme a day that changes the next day', () => {
  const surprise = nextChoice({ mode: 'theme', theme: 'garden' }, SURPRISE);
  assert.deepStrictEqual(surprise, { mode: SURPRISE });
  assert.deepStrictEqual(nextChoice(surprise, SURPRISE), CLASSIC);
  const morning = new Date(2026, 11, 24, 9, 0);
  const night = new Date(2026, 11, 24, 23, 30);
  const tomorrow = new Date(2026, 11, 25, 9, 0);
  assert.strictEqual(themeOfTheDay(morning), themeOfTheDay(night));
  assert.notStrictEqual(themeOfTheDay(morning), themeOfTheDay(tomorrow));
  assert.ok(FUN_THEME_KEYS.includes(effectiveFunTheme(surprise, morning)));
  assert.strictEqual(effectiveFunTheme(CLASSIC, morning), null);
  assert.strictEqual(effectiveFunTheme({ mode: 'theme', theme: 'starry' }, morning), 'starry');
});

test('the greeting follows the time of day', () => {
  assert.strictEqual(greetingFor(new Date(2026, 0, 1, 8)), 'Good morning');
  assert.strictEqual(greetingFor(new Date(2026, 0, 1, 13)), 'Good afternoon');
  assert.strictEqual(greetingFor(new Date(2026, 0, 1, 19)), 'Good evening');
});
