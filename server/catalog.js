// Countries and topics the app knows about. Add a row here and it shows up in the UI.

// code, name, language, currency, capital, latitude, longitude, [Google News edition language]
const rows = [
  ['world', 'Worldwide', 'en', 'USD', 'London', 51.51, -0.13],
  ['ar', 'Argentina', 'es', 'ARS', 'Buenos Aires', -34.6, -58.38, 'es-419'],
  ['au', 'Australia', 'en', 'AUD', 'Canberra', -35.28, 149.13],
  ['at', 'Austria', 'de', 'EUR', 'Vienna', 48.21, 16.37],
  ['be', 'Belgium', 'fr', 'EUR', 'Brussels', 50.85, 4.35],
  ['br', 'Brazil', 'pt', 'BRL', 'Brasília', -15.79, -47.88, 'pt-419'],
  ['ca', 'Canada', 'en', 'CAD', 'Ottawa', 45.42, -75.7],
  ['co', 'Colombia', 'es', 'COP', 'Bogotá', 4.71, -74.07, 'es-419'],
  ['fr', 'France', 'fr', 'EUR', 'Paris', 48.86, 2.35],
  ['de', 'Germany', 'de', 'EUR', 'Berlin', 52.52, 13.41],
  ['in', 'India', 'en', 'INR', 'New Delhi', 28.61, 77.21],
  ['ie', 'Ireland', 'en', 'EUR', 'Dublin', 53.35, -6.26],
  ['it', 'Italy', 'it', 'EUR', 'Rome', 41.9, 12.5],
  ['jp', 'Japan', 'ja', 'JPY', 'Tokyo', 35.68, 139.69],
  ['kr', 'South Korea', 'ko', 'KRW', 'Seoul', 37.57, 126.98],
  ['mx', 'Mexico', 'es', 'MXN', 'Mexico City', 19.43, -99.13, 'es-419'],
  ['nl', 'Netherlands', 'nl', 'EUR', 'Amsterdam', 52.37, 4.9],
  ['nz', 'New Zealand', 'en', 'NZD', 'Wellington', -41.29, 174.78],
  ['ng', 'Nigeria', 'en', 'NGN', 'Abuja', 9.08, 7.4],
  ['no', 'Norway', 'no', 'NOK', 'Oslo', 59.91, 10.75],
  ['ph', 'Philippines', 'en', 'PHP', 'Manila', 14.6, 120.98],
  ['pl', 'Poland', 'pl', 'PLN', 'Warsaw', 52.23, 21.01],
  ['pt', 'Portugal', 'pt', 'EUR', 'Lisbon', 38.72, -9.14, 'pt-150'],
  ['sg', 'Singapore', 'en', 'SGD', 'Singapore', 1.35, 103.82],
  ['za', 'South Africa', 'en', 'ZAR', 'Pretoria', -25.75, 28.19],
  ['es', 'Spain', 'es', 'EUR', 'Madrid', 40.42, -3.7],
  ['se', 'Sweden', 'sv', 'SEK', 'Stockholm', 59.33, 18.07],
  ['ch', 'Switzerland', 'de', 'CHF', 'Bern', 46.95, 7.45],
  ['gb', 'United Kingdom', 'en', 'GBP', 'London', 51.51, -0.13],
  ['us', 'United States', 'en', 'USD', 'Washington', 38.9, -77.04],
];

export const countries = Object.fromEntries(
  rows.map(([code, name, lang, currency, city, lat, lon, edition]) => [
    code,
    { code, name, lang, currency, city, lat, lon, edition: edition ?? lang },
  ]),
);

export const topics = {
  top: { label: 'Top stories', words: '' },
  world: { label: 'World', words: 'world' },
  politics: { label: 'Politics', words: 'politics' },
  finance: { label: 'Finance', words: 'business' },
  technology: { label: 'Technology', words: 'technology' },
  science: { label: 'Science', words: 'science' },
  health: { label: 'Health', words: 'health' },
  sports: { label: 'Sports', words: 'sports' },
  entertainment: { label: 'Entertainment', words: 'entertainment' },
};

/**
 * Turn raw request parameters into the one query object every provider receives.
 * English news about a non-English country isn't a category anywhere, so that
 * case becomes a keyword search ("Japan technology") against an English edition.
 */
export function parseQuery({ country, topic, q, lang } = {}) {
  const c = Object.hasOwn(countries, country ?? '') ? countries[country] : countries.world;
  const t = Object.hasOwn(topics, topic ?? '') ? topic : 'top';
  let text = String(q ?? '').trim().slice(0, 100);
  const abroad = lang !== 'local' && c.lang !== 'en';
  if (abroad) text = [c.name, text || topics[t].words].filter(Boolean).join(' ');
  return {
    place: c,
    // Edition to ask for: a two-letter code, or null for worldwide.
    country: c.code === 'world' || abroad ? null : c.code,
    lang: abroad ? 'en' : c.lang,
    topic: t,
    q: text,
  };
}
