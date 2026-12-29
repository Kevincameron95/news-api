import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.js';
import { setFetch } from '../server/http.js';
import { clearCache, cached } from '../server/cache.js';
import { parseQuery } from '../server/catalog.js';
import { parseFeed } from '../server/rss.js';
import { article, plain } from '../server/article.js';
import { mergeStories } from '../server/stories.js';
import { isPublicAddress, resolver } from '../server/reader.js';
import { providers, gather, pacing } from '../server/providers.js';
import { rank, unmuted } from '../public/js/rank.js';
import { fakeFetch } from './fixtures.js';

pacing.gdelt = 0;
pacing.googleRetry = 0;
let server;
let base;
const get = async (path) => (await fetch(base + path)).json();
before(async () => {
  for (const p of providers) for (const k of p.keys ?? []) delete process.env[k];
  await new Promise((done) => { server = createApp().listen(0, done); });
  base = `http://localhost:${server.address().port}/api/`;
});
after(() => server.close());
beforeEach(() => {
  clearCache();
  setFetch(fakeFetch);
  resolver.lookup = async () => [{ address: '93.184.215.14' }];
});

test('merges the same story from several outlets', async () => {
  const { stories, sources } = await get('news?country=ca&topic=technology');
  assert.ok(sources.every((s) => s.ok), JSON.stringify(sources));
  assert.equal(stories.filter((s) => /battery design/.test(s.title)).length, 1);
  assert.ok(stories[0].coverage.length > 1);
  assert.ok(stories[0].coverage.some((c) => c.source === 'Sample & Sons')); // from Google's own grouping
  assert.ok(stories.every((s) => !('related' in s)));
  assert.ok(stories.every((s) => !('body' in s) && s.url.startsWith('https://')));
});

test('one source failing leaves the rest working', async () => {
  setFetch((url) => (url.includes('gdelt') ? Promise.reject(new Error('down')) : fakeFetch(url)));
  const { stories, sources } = await get('news?country=us&topic=top');
  assert.ok(stories.length);
  assert.deepEqual(sources.filter((s) => !s.ok).map((s) => s.id), ['gdelt']);
});

test('one refusal from Google is retried', async () => {
  let refused = 0;
  setFetch(async (url) => (url.includes('news.google') && !refused++ ? new Response('', { status: 429 }) : fakeFetch(url)));
  const { sources } = await get('news?topic=top&off=gdelt,rss');
  assert.equal(sources[0].ok, true);
});

test('a slow source does not hold up the others', async () => {
  let release;
  setFetch((url) => (url.includes('spaceflight') ? new Promise((done) => { release = () => done(fakeFetch(url)); }) : fakeFetch(url)));
  const query = parseQuery({ topic: 'science' });
  const first = await gather(query, { off: ['gdelt'], patience: 50 });
  assert.ok(first.lists.length);
  assert.deepEqual(first.sources.filter((s) => s.pending).map((s) => s.id), ['spaceflight']);
  release();
  assert.ok((await gather(query, { off: ['gdelt'] })).sources.every((s) => s.ok));
});

test('sources can be turned off', async () => {
  const { sources } = await get('news?topic=top&off=gdelt,rss');
  assert.deepEqual(sources.map((s) => s.id), ['google']);
});

test('API keys never appear in responses', async () => {
  process.env.GNEWS_API_KEY = 'secret-key';
  setFetch(async (url) => (url.includes('gnews.io') ? new Response('bad', { status: 401 }) : fakeFetch(url)));
  const body = JSON.stringify([await get('news?topic=top'), await get('config')]);
  delete process.env.GNEWS_API_KEY;
  assert.match(body, /Access refused/);
  assert.doesNotMatch(body, /secret-key/);
});

test('community sorts by votes or by date', async () => {
  const fresh = (await get('community?topic=technology&sort=new')).posts.map((p) => p.publishedAt);
  assert.deepEqual(fresh, [...fresh].sort().reverse());
  const { posts, sources } = await get('community?topic=technology&sort=popular');
  assert.ok(posts[0].votes > posts.at(-1).votes);
  assert.deepEqual(sources.map((s) => s.id), ['hackernews', 'lemmy', 'lobsters']);
});

test('every panel returns data, and unknown ones 404', async () => {
  for (const name of ['weather', 'crypto', 'currencies', 'launches', 'scores']) {
    assert.ok(!(await get(`panel/${name}?country=ca`)).error, name);
  }
  assert.equal((await fetch(`${base}panel/constructor`)).status, 404);
});

test('reader view extracts text without markup, only for listed stories', async () => {
  const { stories } = await get('news?topic=top&off=google');
  const { paragraphs } = await get(`article/${stories[0].id}`);
  assert.equal(paragraphs.length, 6);
  assert.doesNotMatch(paragraphs.join(), /alert|</);
  assert.equal((await get('article/unknown')).paragraphs.length, 0);
});

test('reader view refuses internal addresses, including after a redirect', async () => {
  for (const a of ['127.0.0.1', '10.1.2.3', '169.254.169.254', '192.168.0.1', '::1', 'fd00::1', '::ffff:10.0.0.1']) assert.equal(isPublicAddress(a), false, a);
  for (const a of ['93.184.215.14', '2606:4700::1111']) assert.equal(isPublicAddress(a), true, a);
  const { stories } = await get('news?topic=top&off=google');
  const seen = [];
  setFetch(async (url) => { seen.push(url); return new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/' } }); });
  assert.equal((await get(`article/${stories[0].id}`)).paragraphs.length, 0);
  assert.equal(seen.length, 1);
});

test('queries: abroad in English becomes a search, local keeps the edition', () => {
  const english = parseQuery({ country: 'jp', topic: 'technology', lang: 'en' });
  assert.deepEqual([english.q, english.country, english.lang], ['Japan technology', null, 'en']);
  const local = parseQuery({ country: 'jp', topic: 'technology', lang: 'local' });
  assert.deepEqual([local.q, local.country, local.lang], ['', 'jp', 'ja']);
  assert.equal(parseQuery({ country: '__proto__', topic: 'constructor' }).topic, 'top');
});

test('feeds: Atom links, encoded titles, unsafe URLs', () => {
  const [entry] = parseFeed('<feed><entry><title type="html">A &amp;amp; B</title><link rel="self" href="https://a.example/self"/><link rel="alternate" href="https://a.example/1"/><published>2026-01-01T00:00:00Z</published></entry></feed>');
  const a = article(entry);
  assert.deepEqual([a.title, a.url, a.publishedAt], ['A & B', 'https://a.example/1', '2026-01-01T00:00:00.000Z']);
  assert.equal(article({ title: 'x', url: 'javascript:alert(1)' }), null);
  assert.equal(plain('<b>Hi</b> &quot;there&quot;'), 'Hi "there"');
});

test('different stories stay separate', () => {
  const list = ['Storm hits northern coast', 'Storm chasers film wins top prize', 'Prime minister visits northern farms'].map((title, i) => article({ title, url: `https://x.example/${i}` }));
  assert.equal(mergeStories([list]).length, 3);
});

test('balance goes from purely newest to purely popular; muted words hide stories', () => {
  const now = Date.now();
  const stories = [{ id: 'old', popularity: 1, h: 40 }, { id: 'mid', popularity: 0.5, h: 5 }, { id: 'new', popularity: 0, h: 0 }].map((s) => ({ ...s, title: s.id, description: '', publishedAt: new Date(now - s.h * 3600_000).toISOString() }));
  assert.deepEqual(rank(stories, 0, now).map((s) => s.id), ['new', 'mid', 'old']);
  assert.deepEqual(rank(stories, 100, now).map((s) => s.id), ['old', 'mid', 'new']);
  assert.equal(unmuted(stories, ['OLD']).length, 2);
});

test('cache shares requests and falls back to the last good answer', async () => {
  let calls = 0;
  const load = async () => { calls++; if (calls > 1) throw new Error('down'); return calls; };
  assert.deepEqual(await Promise.all([cached('k', 0, load), cached('k', 0, load)]), [1, 1]);
  await new Promise((r) => setTimeout(r, 2));
  assert.equal(await cached('k', 0, load), 1);
  assert.equal(calls, 2);
});
