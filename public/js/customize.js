import { h, segmented } from './dom.js';
import { settings, save } from './store.js';
import { panels } from './panels.js';

const dialog = document.getElementById('settings');

/** The Customize drawer. Changes save as they're made; `onchange` runs on close. */
export function openCustomize(config, onchange) {
  let changed = false;
  const set = (changes) => { save(changes); changed = true; };

  const topicList = h('ul', { className: 'arrange' });
  function drawTopics() {
    const all = [...config.topics, ...settings.custom];
    const order = settings.topics ?? config.topics.map((t) => t.id);
    const rows = [...order.map((id) => all.find((t) => t.id === id)).filter(Boolean), ...all.filter((t) => !order.includes(t.id))];
    topicList.replaceChildren(...rows.map((t) => {
      const shown = order.includes(t.id);
      const index = order.indexOf(t.id);
      const move = (by) => {
        const next = [...order];
        next.splice(index, 1);
        next.splice(index + by, 0, t.id);
        set({ topics: next });
        drawTopics();
      };
      return h('li', {},
        h('label', {}, h('input', {
          type: 'checkbox', checked: shown, disabled: shown && order.length === 1,
          onchange() { set({ topics: shown ? order.filter((id) => id !== t.id) : [...order, t.id] }); drawTopics(); },
        }), t.label),
        t.q && h('button', { type: 'button', 'aria-label': `Delete ${t.label}`, onclick() { set({ custom: settings.custom.filter((c) => c.id !== t.id), topics: order.filter((id) => id !== t.id) }); drawTopics(); } }, 'Delete'),
        shown && h('button', { type: 'button', 'aria-label': `Move ${t.label} earlier`, disabled: index === 0, onclick: () => move(-1) }, '↑'),
        shown && h('button', { type: 'button', 'aria-label': `Move ${t.label} later`, disabled: index === order.length - 1, onclick: () => move(1) }, '↓'));
    }));
  }
  drawTopics();

  const addTopic = h('form', {
    className: 'inline',
    onsubmit(event) {
      event.preventDefault();
      const input = event.target.elements.topic;
      const q = input.value.trim();
      const id = `my-${q.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-')}`;
      if (!q || settings.custom.some((c) => c.id === id)) return;
      set({ custom: [...settings.custom, { id, label: q, q }], topics: [...(settings.topics ?? config.topics.map((t) => t.id)), id] });
      input.value = '';
      drawTopics();
    },
  }, h('input', { name: 'topic', maxLength: 60, placeholder: 'e.g. climate, Formula 1, your city', 'aria-label': 'New topic' }), h('button', { type: 'submit', className: 'button' }, 'Add topic'));

  const field = (heading, ...body) => h('section', { className: 'field' }, h('h2', {}, heading), ...body);

  dialog.replaceChildren(
    h('div', { className: 'drawer-bar' }, h('h1', {}, 'Customize'), h('button', { type: 'button', className: 'close', onclick: () => dialog.close() }, 'Done')),
    field('Topics', topicList, addTopic),
    field('Dashboard panels', h('div', { className: 'checks' }, panels.map((p) => h('label', {}, h('input', {
      type: 'checkbox', checked: !settings.hiddenPanels.includes(p.id),
      onchange(e) { set({ hiddenPanels: e.target.checked ? settings.hiddenPanels.filter((x) => x !== p.id) : [...settings.hiddenPanels, p.id] }); },
    }), p.title, h('span', { className: 'quiet' }, p.topics ? `on ${p.topics.map((id) => config.topics.find((t) => t.id === id).label).join(', ')}` : 'on every topic'))))),
    field('Muted words', h('p', { className: 'quiet' }, 'Stories mentioning any of these are hidden. Separate them with commas.'),
      h('input', { type: 'text', value: settings.mute.join(', '), 'aria-label': 'Muted words', onchange(e) { set({ mute: e.target.value.split(',').map((w) => w.trim()).filter(Boolean) }); } })),
    field('News language', h('p', { className: 'quiet' }, 'For countries where English isn’t the main language.'),
      segmented('News language', [['en', 'In English'], ['local', 'Local language']], settings.lang, (lang) => set({ lang }))),
    field('Appearance', segmented('Appearance', [['auto', 'Match device'], ['light', 'Light'], ['dark', 'Dark']], settings.theme, (theme) => {
      set({ theme });
      if (theme === 'auto') delete document.documentElement.dataset.theme;
      else document.documentElement.dataset.theme = theme;
    })));
  dialog.onclose = () => { if (changed) onchange(); };
  dialog.showModal();
}

dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
