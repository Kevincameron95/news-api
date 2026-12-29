/**
 * Create an element. Children are inserted as text, never parsed as HTML, so
 * headlines from any source are safe to pass straight in.
 */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [key, value] of Object.entries(props ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on')) el.addEventListener(key.slice(2), value);
    else if (key in el && !['list', 'form'].includes(key)) el[key] = value;
    else el.setAttribute(key, value === true ? '' : value);
  }
  el.append(...children.flat(3).filter((c) => c !== null && c !== undefined && c !== false && c !== ''));
  return el;
}

export function svg(tag, attrs = {}, ...children) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value);
  el.append(...children);
  return el;
}

const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto', style: 'short' });
export function ago(iso) {
  if (!iso) return '';
  const minutes = Math.round((new Date(iso) - Date.now()) / 60000);
  if (minutes > -1) return 'just now';
  if (minutes > -60) return relative.format(minutes, 'minute');
  if (minutes > -60 * 24) return relative.format(Math.round(minutes / 60), 'hour');
  if (minutes > -60 * 24 * 14) return relative.format(Math.round(minutes / 1440), 'day');
  return new Date(iso).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' });
}

export const compact = new Intl.NumberFormat('en', { notation: 'compact' });
export const plural = (n, word) => `${n.toLocaleString('en')} ${word}${n === 1 ? '' : 's'}`;

export async function api(path, params = {}, signal) {
  const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v));
  const res = await fetch(`/api/${path}?${query}`, { signal });
  if (!res.ok) throw new Error('The server couldn’t answer.');
  return res.json();
}

/** A group of buttons where one is on. */
export function segmented(label, options, value, onpick) {
  return h('div', { className: 'segmented', role: 'group', 'aria-label': label },
    options.map(([id, text]) => h('button', {
      type: 'button', 'aria-pressed': String(id === value),
      onclick(event) {
        for (const b of event.currentTarget.parentNode.children) b.setAttribute('aria-pressed', String(b === event.currentTarget));
        onpick(id);
      },
    }, text)));
}
