// Live data for the side of the dashboard. Which panels appear depends on the topic.

import { getJson, withParams } from './http.js';
import { cached } from './cache.js';

const COINS = 'bitcoin,ethereum,solana,ripple,dogecoin';
const CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'CAD', 'AUD'];

const leagues = {
  us: [['football', 'nfl', 'NFL'], ['basketball', 'nba', 'NBA'], ['baseball', 'mlb', 'MLB'], ['hockey', 'nhl', 'NHL']],
  ca: [['hockey', 'nhl', 'NHL'], ['basketball', 'nba', 'NBA'], ['baseball', 'mlb', 'MLB']],
  gb: [['soccer', 'eng.1', 'Premier League'], ['soccer', 'uefa.champions', 'Champions League']],
  es: [['soccer', 'esp.1', 'La Liga'], ['soccer', 'uefa.champions', 'Champions League']],
  de: [['soccer', 'ger.1', 'Bundesliga'], ['soccer', 'uefa.champions', 'Champions League']],
  it: [['soccer', 'ita.1', 'Serie A'], ['soccer', 'uefa.champions', 'Champions League']],
  fr: [['soccer', 'fra.1', 'Ligue 1'], ['soccer', 'uefa.champions', 'Champions League']],
  other: [['soccer', 'eng.1', 'Premier League'], ['basketball', 'nba', 'NBA'], ['soccer', 'uefa.champions', 'Champions League']],
};

export const panels = {
  weather: {
    minutes: 20,
    async load(place) {
      const data = await getJson(withParams('https://api.open-meteo.com/v1/forecast', {
        latitude: place.lat, longitude: place.lon, current: 'temperature_2m,weather_code',
        daily: 'weather_code,temperature_2m_max,temperature_2m_min', timezone: 'auto', forecast_days: 5,
      }));
      return {
        city: place.city, now: data.current.temperature_2m, code: data.current.weather_code,
        days: data.daily.time.map((date, i) => ({
          date, code: data.daily.weather_code[i], high: data.daily.temperature_2m_max[i], low: data.daily.temperature_2m_min[i],
        })),
      };
    },
  },
  crypto: {
    minutes: 5,
    async load() {
      const data = await getJson(withParams('https://api.coingecko.com/api/v3/coins/markets', { vs_currency: 'usd', ids: COINS, sparkline: true }));
      return data.map((c) => ({
        name: c.name, symbol: c.symbol.toUpperCase(), price: c.current_price, change: c.price_change_percentage_24h,
        week: (c.sparkline_in_7d?.price ?? []).filter((_, i) => i % 6 === 0),
      }));
    },
  },
  currencies: {
    minutes: 120,
    async load(place) {
      const latest = (base) => getJson(withParams('https://api.frankfurter.dev/v1/latest', { base }));
      // The ECB doesn't publish every currency; fall back to the dollar.
      const data = await latest(place.currency).catch(() => latest('USD'));
      return { base: data.base, date: data.date, rates: CURRENCIES.filter((c) => data.rates[c]).map((code) => ({ code, rate: data.rates[code] })) };
    },
  },
  launches: {
    minutes: 60, // the free limit is 15 calls an hour
    async load() {
      const data = await getJson('https://ll.thespacedevs.com/2.3.0/launches/upcoming/?limit=5');
      return data.results.map((l) => ({ name: l.name, time: l.net, provider: l.launch_service_provider?.name, site: l.pad?.location?.name }));
    },
  },
  scores: {
    minutes: 2,
    async load(place) {
      const results = await Promise.allSettled((leagues[place.code] ?? leagues.other).map(async ([sport, league, name]) => {
        const data = await getJson(`https://site.api.espn.com/apis/site/v2/sports/${sport}/${league}/scoreboard`);
        const games = data.events.slice(0, 6).map((event) => {
          const game = event.competitions[0];
          const side = (which) => {
            const team = game.competitors.find((c) => c.homeAway === which);
            return { name: team.team.shortDisplayName, score: team.score, winner: Boolean(team.winner) };
          };
          return { home: side('home'), away: side('away'), state: event.status.type.state, detail: event.status.type.shortDetail, time: event.date };
        });
        return { name, games };
      }));
      const good = results.filter((r) => r.status === 'fulfilled').map((r) => r.value);
      if (!good.length) throw results[0].reason;
      return good.filter((l) => l.games.length);
    },
  },
};

export const loadPanel = (name, place) =>
  cached(`panel|${name}|${place.code}`, panels[name].minutes, () => panels[name].load(place));
