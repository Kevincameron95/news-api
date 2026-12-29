import { h, ago, api, compact, plural } from './dom.js';
import { settings, isSaved, toggleSaved, markRead, keepText } from './store.js';

const reader = document.getElementById('reader');
let openedId = null;

export function meta(story) {
  const others = (story.coverage?.length ?? 1) - 1;
  return h('p', { className: 'meta' },
    h('span', { className: 'source' }, story.group ?? story.source),
    story.publishedAt && h('time', { dateTime: story.publishedAt, title: new Date(story.publishedAt).toLocaleString() }, ago(story.publishedAt)),
    others > 0 && h('span', { className: 'coverage' }, `+${plural(others, 'more source')}`),
  );
}

export function saveButton(story) {
  const button = h('button', { type: 'button', className: 'save', onclick() { toggleSaved(story); paint(); } });
  function paint() {
    const saved = isSaved(story);
    button.textContent = saved ? 'Saved' : 'Save';
    button.setAttribute('aria-pressed', String(saved));
    button.setAttribute('aria-label', `${saved ? 'Remove from saved' : 'Save for later'}: ${story.title}`);
  }
  paint();
  return button;
}

export function picture(story, eager = false) {
  if (!story.image) return null;
  return h('img', {
    className: 'picture', src: story.image, alt: '', loading: eager ? 'eager' : 'lazy', decoding: 'async', referrerPolicy: 'no-referrer',
    onerror(event) {
      event.currentTarget.closest('.story')?.classList.add('no-picture');
      event.currentTarget.remove();
    },
  });
}

export function title(story, level = 'h3') {
  return h(level, { className: 'title' },
    h('a', {
      href: story.url,
      onclick(event) {
        if (event.metaKey || event.ctrlKey || event.shiftKey) return; // let new-tab clicks through
        event.preventDefault();
        event.currentTarget.closest('.story')?.classList.add('is-read');
        openReader(story);
      },
    }, story.title));
}

export function card(story, { lead = false, extra } = {}) {
  const classes = ['story', lead && 'lead', !story.image && 'no-picture', settings.read.includes(story.id) && 'is-read'];
  return h('article', { className: classes.filter(Boolean).join(' ') },
    picture(story, lead),
    h('div', { className: 'story-text' },
      title(story, lead ? 'h2' : 'h3'),
      story.description && h('p', { className: 'summary' }, story.description),
      h('div', { className: 'story-foot' }, meta(story), extra, saveButton(story))));
}

export async function openReader(story) {
  markRead(story);
  openedId = story.id;
  const text = h('div', { className: 'reader-text', 'aria-live': 'polite' }, h('p', { className: 'quiet' }, 'Getting the full text…'));
  const others = (story.coverage ?? []).filter((c) => c.source !== story.source);
  reader.replaceChildren(
    h('div', { className: 'drawer-bar' },
      h('a', { className: 'button primary', href: story.url, target: '_blank', rel: 'noopener noreferrer' }, `Open at ${story.source}`),
      saveButton(story),
      h('button', { type: 'button', className: 'close', onclick: () => reader.close() }, 'Close')),
    h('article', { className: 'reader-body story' },
      h('h1', {}, story.title),
      meta({ ...story, coverage: null }),
      story.discussion && h('p', {}, h('a', { href: story.discussion, target: '_blank', rel: 'noopener noreferrer' },
        `Join the discussion (${plural(story.votes ?? 0, 'point')}, ${plural(story.comments ?? 0, 'comment')})`)),
      picture(story, true),
      text,
      others.length > 0 && h('section', { className: 'also' },
        h('h2', {}, 'Also covered by'),
        h('ul', {}, others.map((c) => h('li', {}, h('a', { href: c.url, target: '_blank', rel: 'noopener noreferrer' }, c.source)))))),
  );
  if (!reader.open) reader.showModal();
  reader.scrollTop = 0;

  let result = settings.saved.find((s) => s.id === story.id)?.text;
  if (!result) {
    try {
      result = await api(`article/${story.id}`);
      if (result.paragraphs.length) keepText(story.id, result);
    } catch {
      result = { paragraphs: [], reason: 'The full text couldn’t be loaded.' };
    }
  }
  if (openedId !== story.id) return; // another story was opened meanwhile
  if (result.paragraphs.length) {
    text.replaceChildren(...[result.byline && h('p', { className: 'quiet' }, result.byline), ...result.paragraphs.map((p) => h('p', {}, p))].filter(Boolean));
  } else {
    text.replaceChildren(...[story.description && h('p', {}, story.description), h('p', { className: 'quiet' }, `${result.reason} Use the button above to read it there.`)].filter(Boolean));
  }
}

reader.addEventListener('click', (event) => { if (event.target === reader) reader.close(); });
reader.addEventListener('close', () => { openedId = null; });

export function votes(post) {
  return h('span', { className: 'votes' }, `${compact.format(post.votes ?? 0)} points · ${compact.format(post.comments ?? 0)} comments`);
}
