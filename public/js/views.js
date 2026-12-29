import { h, api, segmented, plural } from './dom.js';
import { settings, save } from './store.js';
import { rank, unmuted } from './rank.js';
import { card, title, meta, votes } from './story.js';
import { panelColumn, sourceLine } from './panels.js';

const PAGE = 24;
const message = (heading, ...body) => h('div', { className: 'message' }, h('h2', {}, heading), ...body);
const loading = () => h('div', { className: 'skeletons', role: 'status', 'aria-label': 'Loading stories' }, Array.from({ length: 7 }, () => h('div', { className: 'skeleton' })));
const shared = () => ({ lang: settings.lang, off: settings.off.join(',') });

const nothing = (sources, retry) => {
  const failed = sources.filter((s) => !s.ok);
  return failed.length
    ? message('No stories came through', h('p', {}, `These services didn’t answer: ${failed.map((s) => `${s.name} (${s.error})`).join(', ')}.`), h('button', { type: 'button', className: 'button', onclick: retry }, 'Try again'))
    : message('No stories found', h('p', {}, 'Try another topic or country, or check which sources are turned on.'), h('a', { className: 'button', href: '#/sources' }, 'See sources'));
};

/** The main dashboard, and also search results (`q`). */
export function dashboard(view, { topic, q, heading, country, signal, reload }) {
  let stories = [];
  let limit = PAGE;
  const list = h('div', { className: 'stories' }, loading());
  const foot = h('div');

  function draw() {
    const ranked = rank(unmuted(stories, settings.mute), settings.balance);
    const page = ranked.slice(0, limit);
    // Lead with something that has a picture, if one is near the top.
    const leadIndex = Math.max(0, page.slice(0, 4).findIndex((s) => s.image));
    const [lead] = page.splice(leadIndex, 1);
    list.className = `stories as-${settings.layout}`;
    list.replaceChildren(...(lead ? [card(lead, { lead: true }), ...page.map((s) => card(s))] : [message('Everything here is muted', h('p', {}, 'Your muted words hide all of these stories. You can edit them in Customize.'))]));
    more.hidden = ranked.length <= limit;
  }
  const more = h('button', { type: 'button', className: 'button', hidden: true, onclick() { limit += PAGE; draw(); } }, 'Show more stories');

  const slider = h('input', {
    type: 'range', min: 0, max: 100, step: 5, value: settings.balance, id: 'balance', 'aria-label': 'Balance between newest and most popular',
    oninput(event) { save({ balance: Number(event.target.value) }); describeBalance(); if (stories.length) draw(); },
  });
  function describeBalance() {
    const b = settings.balance;
    slider.setAttribute('aria-valuetext', b === 0 ? 'Newest first' : b === 100 ? 'Most popular first' : `${b}% popular, ${100 - b}% new`);
  }
  describeBalance();

  view.replaceChildren(
    h('div', { className: 'view-head' },
      h('h1', {}, heading),
      h('div', { className: 'controls' },
        h('div', { className: 'balance' }, h('span', {}, 'Newest'), slider, h('span', {}, 'Most popular')),
        segmented('Layout', [['cards', 'Cards'], ['list', 'List']], settings.layout, (layout) => { save({ layout }); if (stories.length) draw(); }))),
    h('div', { className: 'dash' },
      h('div', {}, list, h('div', { className: 'foot' }, more, foot)),
      h('aside', { className: 'rail', 'aria-label': 'Live panels' }, panelColumn({ topic, country, signal }))));

  api('news', { country, topic, q, ...shared() }, signal).then((data) => {
    stories = data.stories;
    if (stories.length) { draw(); foot.replaceChildren(sourceLine(data.sources, reload)); } else list.replaceChildren(nothing(data.sources, reload));
  }).catch((err) => {
    if (err.name !== 'AbortError') list.replaceChildren(message('Couldn’t load stories', h('p', {}, 'Check your connection, then try again.'), h('button', { type: 'button', className: 'button', onclick: reload }, 'Try again')));
  });
}

/** Several countries side by side, on the same topic. */
export function world(view, { topic, q, label, countries, signal, reload }) {
  const chosen = settings.worldCountries.filter((c) => countries.some((x) => x.code === c));
  const setCountries = (worldCountries) => { save({ worldCountries }); reload(); };
  const name = (code) => countries.find((c) => c.code === code).name;
  const add = h('select', { 'aria-label': 'Add a country', onchange: (e) => setCountries([...chosen, e.target.value]) },
    h('option', { value: '' }, 'Add a country'),
    countries.filter((c) => c.code !== 'world' && !chosen.includes(c.code)).map((c) => h('option', { value: c.code }, c.name)));

  view.replaceChildren(
    h('div', { className: 'view-head' }, h('h1', {}, `Around the world: ${label}`), h('div', { className: 'controls' }, add)),
    chosen.length === 0 && message('No countries yet', h('p', {}, 'Add a few to compare what each one is talking about.')) || '',
    h('div', { className: 'world' }, chosen.map((code) => {
      const body = h('div', {}, h('p', { className: 'quiet' }, 'Loading…'));
      api('news', { country: code, topic, q, ...shared() }, signal).then(({ stories, sources }) => {
        const top = rank(unmuted(stories, settings.mute), settings.balance).slice(0, 6);
        const first = top.findIndex((s) => s.image);
        if (first > 0) top.unshift(...top.splice(first, 1));
        body.replaceChildren(...(top.length ? top.map((s, i) => (i === 0 ? card({ ...s, description: '' }) : h('div', { className: 'story row' }, title(s), meta(s))))
          : [h('p', { className: 'quiet' }, sources.some((s) => !s.ok) ? 'The news services didn’t answer.' : 'No stories found.')]));
      }).catch((err) => { if (err.name !== 'AbortError') body.replaceChildren(h('p', { className: 'quiet' }, 'Couldn’t load this country.')); });
      return h('section', { className: 'nation' },
        h('header', {}, h('h2', {}, name(code)), h('button', { type: 'button', className: 'save', 'aria-label': `Remove ${name(code)}`, onclick: () => setCountries(chosen.filter((c) => c !== code)) }, 'Remove')),
        body);
    })));
}

/** Reddit-style feed: ranked by votes or newest. */
export function community(view, { topic, label, country, signal, config, reload }) {
  const list = h('div', {}, loading());
  const change = (changes) => { save(changes); reload(); };
  const reddit = config.sources.find((s) => s.id === 'reddit');
  view.replaceChildren(
    h('div', { className: 'view-head' },
      h('h1', {}, `Community: ${label}`),
      h('div', { className: 'controls' },
        segmented('Order', [['popular', 'Most popular'], ['new', 'Most recent']], settings.communitySort, (communitySort) => change({ communitySort })),
        segmented('Period', [['day', 'Today'], ['week', 'This week'], ['month', 'This month']], settings.communityPeriod, (communityPeriod) => change({ communityPeriod })))),
    list,
    !reddit.ready && h('p', { className: 'quiet source-line' }, 'Reddit isn’t connected. It needs approved API credentials; ', h('a', { href: '#/sources' }, 'see Sources'), '.') || '');

  api('community', { topic, country, sort: settings.communitySort, period: settings.communityPeriod, off: settings.off.join(',') }, signal).then(({ posts, sources }) => {
    const visible = unmuted(posts, settings.mute);
    if (!visible.length) return list.replaceChildren(nothing(sources, reload));
    list.replaceChildren(
      h('ol', { className: 'posts' }, visible.map((p) => h('li', { className: 'story post' },
        h('div', { className: 'score' }, h('b', { className: 'num' }, (p.votes ?? 0).toLocaleString('en')), 'points'),
        h('div', { className: 'story-text' }, title(p), p.description && h('p', { className: 'summary' }, p.description),
          h('div', { className: 'story-foot' }, meta(p), h('a', { className: 'comments', href: p.discussion, target: '_blank', rel: 'noopener noreferrer' }, plural(p.comments ?? 0, 'comment'))))))),
      sourceLine(sources));
  }).catch((err) => { if (err.name !== 'AbortError') list.replaceChildren(message('Couldn’t load discussions', h('button', { type: 'button', className: 'button', onclick: reload }, 'Try again'))); });
}

export function saved(view) {
  view.replaceChildren(
    h('div', { className: 'view-head' }, h('h1', {}, 'Saved stories')),
    settings.saved.length
      ? h('div', { className: 'stories as-list' }, settings.saved.map((s) => card(s)))
      : message('Nothing saved yet', h('p', {}, 'Press Save on any story to keep it here. Open it once while saved, and its text is kept in this browser too, when the publisher allows reader view.'), h('a', { className: 'button', href: '#/' }, 'Find something to read')));
}

export function sources(view, { config }) {
  const row = (s) => {
    const on = !settings.off.includes(s.id);
    return h('li', { className: 'source-row' },
      h('div', {},
        h('h3', {}, s.name), h('p', {}, s.note),
        !s.ready && h('p', { className: 'quiet' }, 'To connect it, ', h('a', { href: s.signup, target: '_blank', rel: 'noopener noreferrer' }, 'get a key'), ' and set ', ...s.keys.flatMap((k, i) => [i ? ' and ' : '', h('code', {}, k)]), ' in the server’s ', h('code', {}, '.env'), ' file.')),
      s.ready
        ? h('label', { className: 'switch' }, h('input', { type: 'checkbox', checked: on, onchange(e) { save({ off: e.target.checked ? settings.off.filter((x) => x !== s.id) : [...settings.off, s.id] }); } }), h('span', {}, 'Use'))
        : h('span', { className: 'needs-key' }, 'Needs a key'));
  };
  const group = (heading, list) => list.length > 0 && h('section', {}, h('h2', {}, heading), h('ul', { className: 'source-list' }, list.map(row)));
  const ready = config.sources.filter((s) => s.ready);
  view.replaceChildren(
    h('div', { className: 'view-head' }, h('h1', {}, 'Sources')),
    ...[
      group('Connected news services', ready.filter((s) => s.kind === 'news')),
      group('Connected communities', ready.filter((s) => s.kind === 'community')),
      group('Available to connect', config.sources.filter((s) => !s.ready)),
    ].filter(Boolean));
}
