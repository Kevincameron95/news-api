import { h, api } from './dom.js';
import { settings, save, visibleTopics } from './store.js';
import * as views from './views.js';
import { openCustomize } from './customize.js';

const $ = (id) => document.getElementById(id);
const TABS = [['', 'Dashboard'], ['world', 'World'], ['community', 'Community'], ['saved', 'Saved'], ['sources', 'Sources']];
const BY_TOPIC = ['', 'world', 'community'];

let config;
let request = new AbortController();
let lastTopic = null;

// Addresses look like #/technology, #/world/finance, #/community, #/search/mars
function route() {
  let parts;
  try {
    parts = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  } catch {
    parts = [''];
  }
  const [first, second] = parts;
  if (first === 'search' && second) return { page: 'search', q: second };
  if (TABS.some(([id]) => id && id === first)) return { page: first, topic: second };
  return { page: '', topic: first };
}

const link = (page, topic) => `#/${[page, topic].filter(Boolean).map(encodeURIComponent).join('/')}`;

function render() {
  request.abort();
  request = new AbortController();
  const { page, topic: wanted, q } = route();
  // Communities are organised by the built-in topics; they can't follow a custom one.
  const custom = page === 'community' ? [] : settings.custom;
  const all = [...config.topics, ...custom];
  const chosen = visibleTopics(config.topics).filter((t) => all.includes(t));
  const shown = chosen.length ? chosen : config.topics;
  const topic = all.find((t) => t.id === (wanted || lastTopic)) ?? shown[0];
  const usesTopic = BY_TOPIC.includes(page);
  if (usesTopic) lastTopic = topic.id;
  const isCustom = Boolean(topic.q);

  document.documentElement.dataset.topic = usesTopic ? topic.id : 'top';
  $('tabs').replaceChildren(...TABS.map(([id, label]) => h('a', { href: link(id, BY_TOPIC.includes(id) ? topic.id : ''), 'aria-current': page === id && 'page' }, label)));
  $('topics').replaceChildren(...shown.map((t) => h('a', { href: link(page, t.id), 'aria-current': usesTopic && t.id === topic.id && 'page' }, t.label)));
  $('filters').hidden = !usesTopic && page !== 'search';
  $('topics').hidden = !usesTopic;
  $('country').hidden = page === 'world';
  $('country').value = settings.country;
  $('search').elements.q.value = q ?? '';
  // Bring the current topic into view on narrow screens, without moving the page.
  const current = $('topics').querySelector('[aria-current]');
  if (current) $('topics').scrollLeft = current.offsetLeft - $('topics').offsetLeft - 24;

  const place = config.countries.find((c) => c.code === settings.country).name;
  const context = {
    config, signal: request.signal, reload: render, countries: config.countries, country: settings.country,
    topic: isCustom ? 'top' : topic.id, q: topic.q, label: topic.label,
    heading: `${topic.label}, ${place}`,
  };
  const view = $('view');
  if (page === 'search') views.dashboard(view, { ...context, topic: 'top', q, heading: `Results for “${q}”, ${place}` });
  else if (page) views[page](view, context);
  else views.dashboard(view, context);
  if (config.demo) view.prepend(h('p', { className: 'demo' }, 'Demo mode: every headline and number here is made up.'));
  document.title = `${page === 'search' ? q : usesTopic ? topic.label : TABS.find(([id]) => id === page)[1]} | Newsworld`;
}

function guessCountry() {
  for (const tag of navigator.languages ?? []) {
    const region = tag.split('-').at(-1).toLowerCase();
    if (tag.includes('-') && config.countries.some((c) => c.code === region)) return region;
  }
  return 'world';
}

async function start() {
  try {
    config = await api('config');
  } catch {
    $('view').replaceChildren(h('div', { className: 'message' }, h('h2', {}, 'Newsworld can’t reach its server'), h('button', { type: 'button', className: 'button', onclick: start }, 'Try again')));
    return;
  }
  if (!config.countries.some((c) => c.code === settings.country)) save({ country: guessCountry() });
  $('country').replaceChildren(...config.countries.map((c) => h('option', { value: c.code }, c.name)));
  $('country').onchange = (e) => { save({ country: e.target.value }); render(); };
  $('customize').onclick = () => openCustomize(config, render);
  $('search').onsubmit = (event) => {
    event.preventDefault();
    const q = event.target.elements.q.value.trim();
    if (q) location.hash = link('search', q);
  };
  addEventListener('hashchange', () => { render(); scrollTo(0, 0); });
  render();
}

start();
