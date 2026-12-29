// In-memory cache. Free API tiers are often ~100 calls a day, so every upstream
// call goes through here: repeat requests are shared, a failure falls back to the
// last good answer, and a failing source is left alone for a while.

const MAX_ENTRIES = 1000;
const entries = new Map();
const inFlight = new Map();
const MINUTE = 60_000;

export async function cached(key, minutes, load) {
  const hit = entries.get(key);
  const now = Date.now();
  if (hit && now < hit.until) {
    if (hit.error) throw hit.error;
    return hit.value;
  }
  if (inFlight.has(key)) return inFlight.get(key);

  const work = (async () => {
    try {
      const value = await load();
      store(key, { value, lastGood: { value }, until: Date.now() + minutes * MINUTE });
      return value;
    } catch (error) {
      const pause = error.status === 429 ? 15 : 1;
      const until = Date.now() + pause * MINUTE;
      if (hit?.lastGood) {
        store(key, { value: hit.lastGood.value, lastGood: hit.lastGood, until });
        return hit.lastGood.value;
      }
      store(key, { error, until });
      throw error;
    } finally {
      inFlight.delete(key);
    }
  })();
  inFlight.set(key, work);
  return work;
}

function store(key, entry) {
  entries.delete(key);
  entries.set(key, entry);
  if (entries.size > MAX_ENTRIES) entries.delete(entries.keys().next().value);
}

export function clearCache() {
  entries.clear();
}
