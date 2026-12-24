// Manager themes: optional looks a manager picks from the top bar.
// The choice is kept per user in this browser, so nobody else signing in here gets it.

const FUN_THEME_KEYS = ['sakura', 'starry', 'ocean', 'garden', 'winter'];

const FUN_THEMES = {
  sakura: { label: 'Sakura', effect: 'petals', color: '#db2777', dark: false },
  starry: { label: 'Starry night', effect: 'stars', color: '#7c3aed', dark: true },
  ocean: { label: 'Ocean sunset', effect: 'bubbles', color: '#0d9488', dark: false },
  garden: { label: 'Garden', effect: 'leaves', color: '#16a34a', dark: false },
  winter: { label: 'Winter', effect: 'snow', color: '#2563eb', dark: false },
};

const CLASSIC = Object.freeze({ mode: 'classic' });
const SURPRISE = 'surprise';

function storageKey(userId) {
  return `gsf-fun-theme:${userId}`;
}

function parseChoice(raw) {
  try {
    const value = JSON.parse(raw);
    if (value && value.mode === 'theme' && FUN_THEMES[value.theme]) return { mode: 'theme', theme: value.theme };
    if (value && value.mode === SURPRISE) return { mode: SURPRISE };
  } catch {
    // An unreadable value means no theme.
  }
  return CLASSIC;
}

function readChoice(storage, userId) {
  try {
    return parseChoice(storage.getItem(storageKey(userId)));
  } catch {
    return CLASSIC;
  }
}

function writeChoice(storage, userId, choice) {
  try {
    if (choice.mode === 'classic') storage.removeItem(storageKey(userId));
    else storage.setItem(storageKey(userId), JSON.stringify(choice));
  } catch {
    // Storage can be blocked (private windows); the theme then lasts until the page reloads.
  }
}

// Picking the theme that is already on, or Surprise me twice, goes back to the normal look.
function nextChoice(previous, picked) {
  if (!picked) return CLASSIC;
  if (picked === SURPRISE) return previous.mode === SURPRISE ? CLASSIC : { mode: SURPRISE };
  if (!FUN_THEMES[picked]) return previous;
  if (previous.mode === 'theme' && previous.theme === picked) return CLASSIC;
  return { mode: 'theme', theme: picked };
}

function themeOfTheDay(date) {
  const start = Date.UTC(date.getFullYear(), 0, 1);
  const day = Math.floor((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - start) / 86400000);
  return FUN_THEME_KEYS[day % FUN_THEME_KEYS.length];
}

function effectiveFunTheme(choice, date) {
  if (choice.mode === 'theme') return choice.theme;
  if (choice.mode === SURPRISE) return themeOfTheDay(date);
  return null;
}

function greetingFor(date) {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

module.exports = {
  FUN_THEME_KEYS,
  FUN_THEMES,
  CLASSIC,
  SURPRISE,
  storageKey,
  parseChoice,
  readChoice,
  writeChoice,
  nextChoice,
  themeOfTheDay,
  effectiveFunTheme,
  greetingFor,
};
