import { h, svg, api, plural } from './dom.js';
import { settings } from './store.js';
import { openReader, votes } from './story.js';

// `topics: null` means the panel appears on every topic.
export const panels = [
  { id: 'crypto', title: 'Crypto', topics: ['finance'], render: crypto },
  { id: 'currencies', title: 'Exchange rates', topics: ['finance'], render: currencies },
  { id: 'scores', title: 'Scores', topics: ['sports'], render: scores },
  { id: 'launches', title: 'Next rocket launches', topics: ['science'], render: launches },
  { id: 'weather', title: 'Weather', topics: ['top'], render: weather },
  { id: 'discussion', title: 'What people are discussing', topics: null, render: null },
];

export function panelColumn({ topic, country, signal }) {
  const shown = panels.filter((p) => !settings.hiddenPanels.includes(p.id) && (!p.topics || p.topics.includes(topic)));
  return shown.map((panel) => {
    const body = h('div', { className: 'panel-body' }, h('p', { className: 'quiet' }, 'Loading…'));
    const section = h('section', { className: `panel panel-${panel.id}` }, h('h2', {}, panel.title), body);
    const load = panel.id === 'discussion'
      ? api('community', { topic, country, sort: settings.communitySort, period: settings.communityPeriod, off: settings.off.join(',') }, signal).then((d) => discussion(d, topic))
      : api(`panel/${panel.id}`, { country }, signal).then(panel.render);
    load.then((content) => body.replaceChildren(...[content].flat()), (err) => {
      if (err.name !== 'AbortError') body.replaceChildren(h('p', { className: 'quiet' }, 'Unavailable right now.'));
    });
    return section;
  });
}

function discussion({ posts }, topic) {
  if (!posts.length) return h('p', { className: 'quiet' }, 'Nothing to show right now.');
  return [
    h('ol', { className: 'rows' }, posts.slice(0, 7).map((p) => h('li', { className: 'story' },
      h('a', { href: p.url, onclick(e) { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); openReader(p); } }, p.title),
      h('p', { className: 'meta' }, h('span', { className: 'source' }, p.group), votes(p))))),
    h('a', { className: 'more', href: `#/community/${topic}` }, 'More discussions'),
  ];
}

function sparkline(values, up) {
  if (values.length < 2) return '';
  const [min, max] = [Math.min(...values), Math.max(...values)];
  const points = values.map((v, i) => `${((i / (values.length - 1)) * 80).toFixed(1)},${(22 - ((v - min) / (max - min || 1)) * 20).toFixed(1)}`);
  return svg('svg', { viewBox: '0 0 80 24', class: `spark ${up ? 'up' : 'down'}`, 'aria-hidden': 'true' }, svg('polyline', { points: points.join(' ') }));
}

function crypto(coins) {
  return h('table', { className: 'figures' },
    h('caption', {}, 'US dollars, change over 24 hours; the line shows 7 days'),
    h('tbody', {}, coins.map((c) => {
      const change = c.change ?? 0;
      return h('tr', {},
        h('th', { scope: 'row' }, c.name),
        h('td', {}, sparkline(c.week, c.week.at(-1) >= c.week[0])),
        h('td', { className: 'num' }, c.price.toLocaleString('en', { maximumFractionDigits: c.price < 10 ? 4 : 0 })),
        h('td', { className: `num ${change >= 0 ? 'up' : 'down'}` }, `${change >= 0 ? '+' : '−'}${Math.abs(change).toFixed(1)}%`));
    })));
}

function currencies({ base, date, rates }) {
  return h('table', { className: 'figures' },
    h('caption', {}, `1 ${base} buys, European Central Bank rates for ${date}`),
    h('tbody', {}, rates.map((r) => h('tr', {},
      h('th', { scope: 'row' }, new Intl.DisplayNames('en', { type: 'currency' }).of(r.code)),
      h('td', { className: 'num' }, `${r.rate.toLocaleString('en', { maximumFractionDigits: r.rate < 0.1 ? 5 : 3 })} ${r.code}`)))));
}

const clock = (iso) => new Date(iso).toLocaleString('en', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

function scores(leagues) {
  if (!leagues.length) return h('p', { className: 'quiet' }, 'No games scheduled today.');
  return leagues.map((league) => h('div', { className: 'league' },
    h('h3', {}, league.name),
    league.games.map((g) => {
      const side = (team) => h('div', { className: g.state === 'post' && !team.winner ? 'side lost' : 'side' }, h('span', {}, team.name), g.state !== 'pre' && h('b', { className: 'num' }, team.score));
      return h('div', { className: 'game' },
        h('div', {}, side(g.away), side(g.home)),
        h('span', { className: g.state === 'in' ? 'state live' : 'state' }, g.state === 'pre' ? clock(g.time) : g.detail));
    })));
}

function launches(list) {
  if (!list.length) return h('p', { className: 'quiet' }, 'No launches scheduled.');
  return h('ol', { className: 'rows' }, list.map((l) => h('li', {},
    h('strong', {}, l.name),
    h('p', { className: 'meta' }, h('time', { dateTime: l.time }, clock(l.time)), l.site && h('span', {}, l.site)))));
}

const SKY = [[0, 'Clear'], [2, 'Partly cloudy'], [3, 'Overcast'], [48, 'Fog'], [57, 'Drizzle'], [67, 'Rain'], [77, 'Snow'], [82, 'Showers'], [86, 'Snow showers'], [99, 'Thunderstorm']];
const sky = (code) => SKY.find(([max]) => code <= max)?.[1] ?? '';
const degrees = (n) => `${Math.round(n)}°`;

function weather({ city, now, code, days }) {
  return [
    h('p', { className: 'weather-now' }, h('b', {}, `${degrees(now)}C`), h('span', {}, sky(code), h('br'), city)),
    h('table', { className: 'figures' }, h('tbody', {}, days.map((d, i) => h('tr', {},
      h('th', { scope: 'row' }, i ? new Date(`${d.date}T12:00`).toLocaleDateString('en', { weekday: 'long' }) : 'Today'),
      h('td', {}, sky(d.code)),
      h('td', { className: 'num' }, `${degrees(d.high)} / ${degrees(d.low)}`))))),
  ];
}

/** One line on where the stories came from, with failures named. */
export function sourceLine(sources, reload) {
  const failed = sources.filter((s) => !s.ok && !s.pending);
  const pending = sources.filter((s) => s.pending);
  const good = sources.length - failed.length - pending.length;
  return h('p', { className: 'quiet source-line' },
    `Stories from ${plural(good, 'service')}.`,
    failed.length > 0 && ` Not answering: ${failed.map((s) => s.name).join(', ')}.`,
    pending.length > 0 && [` Still loading: ${pending.map((s) => s.name).join(', ')}. `, h('button', { type: 'button', className: 'link', onclick: reload }, 'Refresh to include')],
    ' ', h('a', { href: '#/sources' }, 'See all sources'));
}
