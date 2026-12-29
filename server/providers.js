// Every news source. A provider is:
//   id, name, note      shown on the Sources page
//   keys, signup        environment variables it needs, and where to get them
//   minutes             how long to cache an answer (longer where quotas are tight)
//   accepts(query)      optional: which queries it can answer
//   load(query, key)    returns raw article fields; null entries are dropped
//
// To add one, append to this list. Nothing else needs to change.

import { getJson, withParams, UpstreamError } from './http.js';
import { article, plain, webUrl } from './article.js';
import { readFeed } from './rss.js';
import { feeds } from './feeds.js';
import { topics } from './catalog.js';
import { cached } from './cache.js';

const words = (query) => query.q || topics[query.topic].words;
/** Search text for APIs with no country filter: put the country in the words. */
const wordsWithPlace = (query) =>
  query.q || [query.country && query.place.name, topics[query.topic].words].filter(Boolean).join(' ');

export const providers = [
  {
    id: 'google', name: 'Google News', note: 'Headlines for every country and topic. For personal, non-commercial use.', minutes: 10,
    async load({ q, topic, country, place, lang }) {
      const gl = (country ?? 'us').toUpperCase();
      const edition = country ? place.edition : 'en';
      const locale = { hl: lang === 'en' ? `en-${gl}` : edition, gl, ceid: `${gl}:${edition}` };
      const section = { world: 'WORLD', finance: 'BUSINESS', technology: 'TECHNOLOGY', science: 'SCIENCE', health: 'HEALTH', sports: 'SPORTS', entertainment: 'ENTERTAINMENT' }[topic];
      const path =
        q || topic === 'politics' ? '/search'
        : section ? `/headlines/section/topic/${section}`
        : country ? '' : '/headlines/section/topic/WORLD';
      const search = path === '/search' ? `${q || 'politics'} when:2d` : undefined;
      const url = withParams(`https://news.google.com/rss${path}`, { q: search, ...locale });
      const items = await readFeed(url).catch(async (err) => {
        // Google turns away the odd request in a burst; a moment later it's fine.
        if (err.status !== 429) throw err;
        await new Promise((done) => setTimeout(done, pacing.googleRetry));
        return readFeed(url);
      });
      return items.map((item) => ({
        ...item,
        title: item.source ? item.title.replace(` - ${item.source}`, '') : item.title,
        description: '', // an HTML list of related reports, not a summary
        related: relatedReports(item.description),
        opaque: true, // links to a Google redirect page, so reader view can't follow it
      }));
    },
  },
  {
    id: 'rss', name: 'Publisher feeds', note: `Direct from ${feeds.slice(0, 3).map((f) => f.name).join(', ')} and ${feeds.length - 3} more.`, minutes: 10,
    accepts: ({ q, lang }) => !q && lang === 'en',
    async load({ topic, country }) {
      const wanted = feeds.filter((f) => f.urls[topic] && (!f.country || f.country === country));
      const results = await Promise.allSettled(
        wanted.map(async (feed) => {
          const items = await cached(`feed:${feed.urls[topic]}`, 10, () => readFeed(feed.urls[topic]));
          return items.slice(0, 25).map((item) => ({ ...item, source: feed.name }));
        }),
      );
      const good = results.filter((r) => r.status === 'fulfilled').map((r) => r.value);
      if (!good.length && results.length) throw results[0].reason;
      return interleave(good);
    },
  },
  {
    id: 'gdelt', name: 'GDELT', note: 'Open index of news from nearly every country.', minutes: 15,
    async load({ q, topic, country, place, lang }) {
      const about = q || { world: 'international', finance: '(economy OR markets OR business)' }[topic] || topics[topic].words;
      const query = [
        about,
        country && `sourcecountry:${place.name.replace(/\s/g, '').toLowerCase()}`,
        lang === 'en' && 'sourcelang:english',
      ].filter(Boolean).join(' ');
      await gdeltTurn();
      const data = await getJson(withParams('https://api.gdeltproject.org/api/v2/doc/doc', {
        query, mode: 'ArtList', format: 'json', maxrecords: 50, timespan: '1d', sort: 'HybridRel',
      }), { timeout: 12000 });
      return data.articles?.map((a) => ({ title: a.title, url: a.url, image: a.socialimage, source: a.domain, date: a.seendate }));
    },
  },
  {
    id: 'spaceflight', name: 'Spaceflight News', note: 'Space and launch coverage, on the Science topic.', minutes: 20,
    accepts: ({ q, topic }) => !q && topic === 'science',
    async load() {
      const data = await getJson('https://api.spaceflightnewsapi.net/v4/articles/?limit=20');
      return data.results.map((a) => ({ title: a.title, url: a.url, description: a.summary, image: a.image_url, source: a.news_site, date: a.published_at }));
    },
  },
  {
    id: 'guardian', name: 'The Guardian API', note: 'Includes full article text.', minutes: 15,
    keys: ['GUARDIAN_API_KEY'], signup: 'https://open-platform.theguardian.com/access/',
    accepts: ({ lang }) => lang === 'en',
    async load(query, key) {
      const { q, topic, country } = query;
      const section = {
        world: 'world', politics: 'politics', finance: 'business', technology: 'technology', science: 'science', sports: 'sport', entertainment: 'culture',
        top: { gb: 'uk-news', us: 'us-news', au: 'australia-news' }[country],
      }[topic];
      const data = await getJson(withParams('https://content.guardianapis.com/search', {
        section: q ? undefined : section,
        q: q || (section ? undefined : wordsWithPlace(query)),
        'show-fields': 'trailText,thumbnail,bodyText', 'page-size': 30, 'order-by': 'newest', 'api-key': key,
      }));
      return data.response.results.map((a) => ({
        title: a.webTitle, url: a.webUrl, description: a.fields?.trailText, image: a.fields?.thumbnail,
        source: 'The Guardian', date: a.webPublicationDate, body: a.fields?.bodyText,
      }));
    },
  },
  {
    id: 'nyt', name: 'New York Times API', note: 'Top stories, plus the real “most viewed” list.', minutes: 20,
    keys: ['NYT_API_KEY'], signup: 'https://developer.nytimes.com/get-started',
    accepts: ({ q, lang, country }) => !q && lang === 'en' && (!country || country === 'us'),
    async load({ topic }, key) {
      const auth = { 'api-key': key };
      const section = { top: 'home', finance: 'business', entertainment: 'arts' }[topic] ?? topic;
      const requests = [getJson(withParams(`https://api.nytimes.com/svc/topstories/v2/${section}.json`, auth))];
      if (topic === 'top') requests.unshift(getJson(withParams('https://api.nytimes.com/svc/mostpopular/v2/viewed/1.json', auth)));
      const lists = await Promise.all(requests);
      return lists.flatMap((data) => data.results.map((a) => ({
        title: a.title, url: a.url, description: a.abstract, source: 'The New York Times', date: a.published_date,
        image: a.multimedia?.[0]?.url ?? a.media?.[0]?.['media-metadata']?.at(-1)?.url,
      })));
    },
  },
  {
    id: 'newsapi', name: 'NewsAPI.org', note: 'Free keys are for development only and get articles a day late.', minutes: 60,
    keys: ['NEWSAPI_KEY'], signup: 'https://newsapi.org/register',
    async load(query, key) {
      const { q, topic, country, lang } = query;
      const category = { top: 'general', finance: 'business', technology: 'technology', science: 'science', health: 'health', sports: 'sports', entertainment: 'entertainment' }[topic];
      const url = !q && country === 'us' && category
        ? withParams('https://newsapi.org/v2/top-headlines', { country, category, pageSize: 50 })
        : withParams('https://newsapi.org/v2/everything', { q: wordsWithPlace(query) || 'news', language: lang, sortBy: 'publishedAt', pageSize: 50 });
      const data = await getJson(url, { headers: { 'X-Api-Key': key } });
      return data.articles.map((a) => ({ title: a.title, url: a.url, description: a.description, image: a.urlToImage, source: a.source?.name, date: a.publishedAt }));
    },
  },
  {
    id: 'gnews', name: 'GNews', note: 'Headlines by country and topic.', minutes: 60,
    keys: ['GNEWS_API_KEY'], signup: 'https://gnews.io/register',
    async load(query, key) {
      const { q, topic, country, lang } = query;
      const category = { top: 'general', finance: 'business', world: 'world', technology: 'technology', science: 'science', health: 'health', sports: 'sports', entertainment: 'entertainment' }[topic];
      const search = q || (category ? '' : words(query));
      const data = await getJson(withParams(`https://gnews.io/api/v4/${search ? 'search' : 'top-headlines'}`, {
        q: search, category: search ? undefined : category, country, lang, max: 10, apikey: key,
      }));
      return data.articles.map((a) => ({ title: a.title, url: a.url, description: a.description, image: a.image, source: a.source?.name, date: a.publishedAt }));
    },
  },
  {
    id: 'newsdata', name: 'NewsData.io', note: 'Wide country coverage.', minutes: 60,
    keys: ['NEWSDATA_API_KEY'], signup: 'https://newsdata.io/register',
    async load({ q, topic, country, lang }, key) {
      const data = await getJson(withParams('https://newsdata.io/api/1/latest', {
        apikey: key, country, language: lang, q, category: q ? undefined : ({ finance: 'business' }[topic] ?? topic),
      }));
      return data.results.map((a) => ({ title: a.title, url: a.link, description: a.description, image: a.image_url, source: a.source_name ?? a.source_id, date: a.pubDate }));
    },
  },
  {
    id: 'currents', name: 'Currents', note: 'Latest news by country, topic and keyword.', minutes: 30,
    keys: ['CURRENTS_API_KEY'], signup: 'https://currentsapi.services/en/register',
    async load({ q, topic, country, lang }, key) {
      const category = q || topic === 'top' ? undefined : ({ finance: 'business' }[topic] ?? topic);
      const data = await getJson(withParams('https://api.currentsapi.services/v1/search', {
        keywords: q, category, country: country?.toUpperCase(), language: lang,
      }), { headers: { Authorization: key } });
      return data.news.map((a) => ({ title: a.title, url: a.url, description: a.description, image: a.image, date: a.published }));
    },
  },
  {
    id: 'thenewsapi', name: 'TheNewsAPI', note: 'Free plan returns 3 articles per request.', minutes: 60,
    keys: ['THENEWSAPI_KEY'], signup: 'https://www.thenewsapi.com/register',
    async load({ q, topic, country, lang }, key) {
      const categories = { top: 'general', world: 'general', finance: 'business', technology: 'tech' }[topic] ?? topic;
      const data = await getJson(withParams('https://api.thenewsapi.com/v1/news/top', {
        api_token: key, locale: country, language: lang, search: q, categories: q ? undefined : categories, limit: 25,
      }));
      return data.data.map(fromNewsApiFamily);
    },
  },
  {
    id: 'mediastack', name: 'Mediastack', note: 'Small monthly quota, so answers are kept for 6 hours.', minutes: 360,
    keys: ['MEDIASTACK_API_KEY'], signup: 'https://mediastack.com/signup/free',
    async load(query, key) {
      const { q, topic, country, lang } = query;
      const category = { top: 'general', finance: 'business', technology: 'technology', science: 'science', health: 'health', sports: 'sports', entertainment: 'entertainment' }[topic];
      const data = await getJson(withParams('https://api.mediastack.com/v1/news', {
        access_key: key, countries: country, languages: lang, categories: q ? undefined : category,
        keywords: q || (category ? undefined : words(query)), sort: 'published_desc', limit: 50,
      }));
      return data.data.map((a) => ({ title: a.title, url: a.url, description: a.description, image: a.image, source: a.source, date: a.published_at }));
    },
  },
  {
    id: 'worldnews', name: 'World News API', note: 'Includes full article text.', minutes: 60,
    keys: ['WORLDNEWS_API_KEY'], signup: 'https://worldnewsapi.com/console/',
    async load({ q, topic, country, lang }, key) {
      const category = ['top', 'world'].includes(topic) ? undefined : ({ finance: 'business' }[topic] ?? topic);
      const data = await getJson(withParams('https://api.worldnewsapi.com/search-news', {
        text: q, categories: q ? undefined : category, 'source-country': country, language: lang,
        number: 20, sort: 'publish-time', 'sort-direction': 'DESC',
      }), { headers: { 'x-api-key': key } });
      return data.news.map((a) => ({ title: a.title, url: a.url, description: a.summary || a.text, image: a.image, date: a.publish_date, body: a.text }));
    },
  },
  {
    id: 'newsapiai', name: 'NewsAPI.ai (Event Registry)', note: 'Includes full article text.', minutes: 60,
    keys: ['NEWSAPI_AI_KEY'], signup: 'https://newsapi.ai/register',
    accepts: ({ lang }) => lang === 'en',
    async load({ q, topic, country, place }, key) {
      const category = { finance: 'Business', technology: 'Technology', science: 'Science', health: 'Health', sports: 'Sports', entertainment: 'Arts_and_Entertainment', politics: 'Politics' }[topic];
      const data = await getJson(withParams('https://eventregistry.org/api/v1/article/getArticles', {
        apiKey: key, keyword: q || (category || country ? undefined : 'world'), categoryUri: !q && category ? `news/${category}` : undefined,
        sourceLocationUri: country ? `http://en.wikipedia.org/wiki/${place.name.replaceAll(' ', '_')}` : undefined,
        lang: 'eng', resultType: 'articles', articlesSortBy: 'date', articlesCount: 50,
      }));
      return data.articles.results.map((a) => ({ title: a.title, url: a.url, description: a.body, image: a.image, source: a.source?.title, date: a.dateTimePub ?? a.dateTime, body: a.body }));
    },
  },
  {
    id: 'finnhub', name: 'Finnhub', note: 'Market news, on the Finance topic.', minutes: 15,
    keys: ['FINNHUB_API_KEY'], signup: 'https://finnhub.io/register',
    accepts: ({ q, topic }) => !q && topic === 'finance',
    async load(_query, key) {
      const data = await getJson('https://finnhub.io/api/v1/news?category=general', { headers: { 'X-Finnhub-Token': key } });
      return data.slice(0, 40).map((a) => ({ title: a.headline, url: a.url, description: a.summary, image: a.image, source: a.source, date: a.datetime * 1000 }));
    },
  },
  {
    id: 'marketaux', name: 'Marketaux', note: 'Stock and market news, on the Finance topic.', minutes: 60,
    keys: ['MARKETAUX_API_KEY'], signup: 'https://www.marketaux.com/register',
    accepts: ({ topic }) => topic === 'finance',
    async load({ q, country, lang }, key) {
      const data = await getJson(withParams('https://api.marketaux.com/v1/news/all', { api_token: key, search: q, countries: country, language: lang, limit: 25 }));
      return data.data.map(fromNewsApiFamily);
    },
  },
];

/** Google groups reports of one event: [{ source, url }] from its description HTML. */
export function relatedReports(html) {
  return [...html.matchAll(/<a href="([^"]+)"[^>]*>.*?<\/a>.*?<font[^>]*>(.*?)<\/font>/g)]
    .map(([, url, source]) => ({ source: plain(source, 80), url: webUrl(url) }))
    .filter((r) => r.source && r.url);
}

// GDELT allows one request every five seconds.
export const pacing = { gdelt: 5200, googleRetry: 1500 }; // no wait needed against fixtures
let gdeltFree = 0;
async function gdeltTurn() {
  const now = Date.now();
  const start = Math.max(now, gdeltFree);
  if (start - now > 25_000) throw new UpstreamError('Busy, will retry shortly');
  gdeltFree = start + pacing.gdelt;
  if (start > now) await new Promise((done) => setTimeout(done, start - now));
}

function fromNewsApiFamily(a) {
  return { title: a.title, url: a.url, description: a.description || a.snippet, image: a.image_url, source: a.source, date: a.published_at };
}

function interleave(lists) {
  const out = [];
  for (let i = 0; i < Math.max(0, ...lists.map((l) => l.length)); i++) {
    for (const list of lists) if (list[i]) out.push(list[i]);
  }
  return out;
}

export const hasKeys = (p) => (p.keys ?? []).every((name) => process.env[name]);

/**
 * Ask every usable provider at once. One failing never affects the others, and one
 * being slow doesn't hold up the page: after `patience` ms the rest go ahead, and
 * the late answer is cached for the next request.
 */
export async function gather(query, { off = [], patience = 5000 } = {}) {
  let timer;
  const deadline = new Promise((done) => { timer = setTimeout(done, patience, 'late'); });
  const active = providers.filter((p) => hasKeys(p) && !off.includes(p.id) && (p.accepts?.(query) ?? true));
  const cacheKey = [query.place.code, query.country, query.lang, query.topic, query.q.toLowerCase()].join('|');
  const lists = [];
  const sources = await Promise.all(active.map(async (p, i) => {
    try {
      const answer = cached(`${p.id}|${cacheKey}`, p.minutes, async () => {
        try {
          const raw = await p.load(query, process.env[p.keys?.[0]]);
          return (raw ?? []).map(article).filter(Boolean);
        } catch (err) {
          if (err instanceof UpstreamError) throw err;
          console.error(`[${p.id}] unexpected response:`, err.message);
          throw new UpstreamError('Sent an unexpected response');
        }
      });
      const list = await Promise.race([answer, deadline]);
      if (list === 'late') {
        answer.catch(() => {}); // reported on the next request
        return { id: p.id, name: p.name, ok: false, pending: true, error: 'Still loading' };
      }
      lists[i] = list;
      return { id: p.id, name: p.name, ok: true, count: list.length };
    } catch (err) {
      return { id: p.id, name: p.name, ok: false, error: err.message };
    }
  }));
  clearTimeout(timer);
  return { lists: lists.filter(Boolean), sources };
}
