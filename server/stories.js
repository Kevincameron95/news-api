// Merge everything the providers returned: the same event reported by several
// outlets becomes one story, and how many covered it is the main popularity signal.

const STOP = new Set('a an and are as at be been but by for from has have he her his how in into is it its more new news not of on or over say says said she than that the their they this to up was were what when who why will with after amid live update updates'.split(' '));

function tokens(title) {
  const words = title.toLowerCase().normalize('NFKD').replace(/['’]s\b/g, '').match(/[\p{L}\p{N}]+/gu) ?? [];
  return new Set(words.filter((w) => w.length > 1 && !STOP.has(w)));
}

function similar(a, b) {
  const [small, large] = a.size < b.size ? [a, b] : [b, a];
  if (!small.size) return false;
  let shared = 0;
  for (const word of small) if (large.has(word)) shared++;
  if (shared / (a.size + b.size - shared) >= 0.5) return true;
  return shared >= 4 && shared / small.size >= 0.6;
}

const quality = (a) => (a.opaque ? 0 : 4) + (a.body ? 2 : 0) + (a.image ? 2 : 0) + (a.description ? 1 : 0);

export function mergeStories(lists) {
  const groups = [];
  for (const list of lists) {
    list.forEach((item, index) => {
      const prominence = 1 - index / list.length;
      const words = tokens(item.title);
      const group = groups.find((g) => g.items.some((i) => i.id === item.id) || similar(g.words, words));
      if (group) {
        group.items.push(item);
        group.prominence = Math.max(group.prominence, prominence);
      } else {
        groups.push({ words, items: [item], prominence });
      }
    });
  }

  return groups.map(({ items, prominence }) => {
    const lead = items.reduce((best, item) => (quality(item) > quality(best) ? item : best));
    const outlets = new Map();
    for (const item of [lead, ...items, ...items.flatMap((i) => i.related ?? [])]) {
      const name = item.source.toLowerCase();
      if (!outlets.has(name)) outlets.set(name, { source: item.source, url: item.url });
    }
    const dates = items.map((i) => i.publishedAt).filter(Boolean).sort();
    return {
      ...lead,
      image: lead.image ?? items.find((i) => i.image)?.image ?? null,
      description: lead.description || items.find((i) => i.description)?.description || '',
      publishedAt: lead.publishedAt ?? dates.at(-1) ?? null,
      coverage: [...outlets.values()],
      popularity: 0.6 * Math.min(1, (outlets.size - 1) / 4) + 0.4 * prominence,
    };
  });
}
