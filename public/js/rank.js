// Balance between "newest" and "most popular". At either end the order is purely
// one or the other; in between, the two scores are blended.

const HALF_DAY = 12 * 3600 * 1000;

export function rank(stories, balance, now = Date.now()) {
  const weight = balance / 100;
  const score = (s) => {
    const recency = s.publishedAt ? Math.exp(-Math.max(0, now - Date.parse(s.publishedAt)) / HALF_DAY) : 0;
    return weight * s.popularity + (1 - weight) * recency;
  };
  return stories.map((s) => [score(s), s]).sort((a, b) => b[0] - a[0]).map(([, s]) => s);
}

export function unmuted(stories, words) {
  const muted = words.map((w) => w.toLowerCase());
  return stories.filter((s) => {
    const text = `${s.title} ${s.description}`.toLowerCase();
    return !muted.some((w) => text.includes(w));
  });
}
