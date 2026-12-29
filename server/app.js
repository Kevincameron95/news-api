import express from 'express';
import { fileURLToPath } from 'node:url';
import { countries, topics, parseQuery } from './catalog.js';
import { providers, gather, hasKeys } from './providers.js';
import { communities, discuss } from './community.js';
import { mergeStories } from './stories.js';
import { panels, loadPanel } from './panels.js';
import { readArticle, remember } from './reader.js';

const PUBLIC = fileURLToPath(new URL('../public', import.meta.url));
const MAX_STORIES = 200;
const text = (value) => (typeof value === 'string' ? value : '');
const pick = (value, allowed) => (allowed.includes(value) ? value : allowed[0]);
const describe = (kind) => (s) => ({ id: s.id, name: s.name, note: s.note, kind, keys: s.keys ?? [], signup: s.signup, ready: hasKeys(s) });

export function createApp({ demo = false } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.set({
      'Content-Security-Policy': "default-src 'self'; img-src 'self' https: http: data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'self'; base-uri 'none'; form-action 'self'",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    });
    next();
  });
  app.use(express.static(PUBLIC));

  app.get('/api/config', (_req, res) => {
    res.json({
      demo,
      countries: Object.values(countries).map(({ code, name }) => ({ code, name })),
      topics: Object.entries(topics).map(([id, { label }]) => ({ id, label })),
      sources: [...providers.map(describe('news')), ...communities.map(describe('community'))],
    });
  });

  app.get('/api/news', async (req, res) => {
    const query = parseQuery({ country: text(req.query.country), topic: text(req.query.topic), q: text(req.query.q), lang: text(req.query.lang) });
    const { lists, sources } = await gather(query, { off: text(req.query.off).split(',') });
    const stories = mergeStories(lists);
    // Keep a mix of the most popular and the newest, so either ranking has enough to show.
    const popular = [...stories].sort((a, b) => b.popularity - a.popularity).slice(0, MAX_STORIES / 2);
    const recent = [...stories].sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? '')).slice(0, MAX_STORIES / 2);
    const kept = [...new Set([...popular, ...recent])];
    remember(kept);
    res.json({ stories: kept.map(({ body, opaque, related, ...story }) => story), sources });
  });

  app.get('/api/community', async (req, res) => {
    const { posts, sources } = await discuss({
      topic: pick(req.query.topic, Object.keys(topics)),
      country: Object.hasOwn(countries, text(req.query.country)) ? req.query.country : 'world',
      sort: pick(req.query.sort, ['popular', 'new']),
      period: pick(req.query.period, ['day', 'week', 'month']),
    }, { off: text(req.query.off).split(',') });
    remember(posts);
    res.json({ posts, sources });
  });

  app.get('/api/panel/:name', async (req, res) => {
    if (!Object.hasOwn(panels, req.params.name)) return res.status(404).json({ error: 'No such panel' });
    const code = text(req.query.country);
    try {
      res.json(await loadPanel(req.params.name, Object.hasOwn(countries, code) ? countries[code] : countries.world));
    } catch (err) {
      console.error(`[panel ${req.params.name}]`, err.message);
      res.status(502).json({ error: 'Unavailable right now' });
    }
  });

  app.get('/api/article/:id', async (req, res) => res.json(await readArticle(req.params.id)));

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));
  app.use((err, _req, res, _next) => {
    console.error(err);
    res.status(500).json({ error: 'Something went wrong' });
  });
  return app;
}
