// Everything the reader has chosen or saved. Lives in this browser only.

const KEY = 'newsworld';

const defaults = {
  country: null, // guessed from the browser on first visit
  lang: 'en', // 'en' or 'local'
  topics: null, // visible topic ids, in order; null means all of them
  custom: [], // [{ id, label, q }]
  balance: 50, // 0 = newest first, 100 = most popular first
  layout: 'cards', // 'cards' or 'list'
  theme: 'auto',
  hiddenPanels: [],
  off: [], // source ids turned off
  mute: [],
  communitySort: 'popular',
  communityPeriod: 'day',
  worldCountries: ['ca', 'us', 'gb', 'au', 'nz', 'in'],
  saved: [],
  read: [],
};

function load() {
  try {
    return { ...defaults, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return { ...defaults };
  }
}

export const settings = load();

export function save(changes) {
  Object.assign(settings, changes);
  try {
    localStorage.setItem(KEY, JSON.stringify(settings));
  } catch {
    // Storage is full or blocked: choices still apply until the tab closes.
  }
}

// Another tab changed something: take its version, so neither overwrites the other.
addEventListener('storage', (event) => {
  if (event.key === KEY) Object.assign(settings, load());
});

export const isSaved = (story) => settings.saved.some((s) => s.id === story.id);

export function toggleSaved(story) {
  if (isSaved(story)) save({ saved: settings.saved.filter((s) => s.id !== story.id) });
  else save({ saved: [{ ...story, savedAt: new Date().toISOString() }, ...settings.saved] });
}

/** Keep the article's text with the saved copy, so it can be read later. */
export function keepText(id, text) {
  if (!settings.saved.some((s) => s.id === id)) return;
  save({ saved: settings.saved.map((s) => (s.id === id ? { ...s, text } : s)) });
}

export function markRead(story) {
  save({ read: [story.id, ...settings.read.filter((id) => id !== story.id)].slice(0, 500) });
}

export function visibleTopics(all) {
  const byId = new Map([...all, ...settings.custom].map((t) => [t.id, t]));
  const order = settings.topics ?? all.map((t) => t.id);
  return order.map((id) => byId.get(id)).filter(Boolean);
}
