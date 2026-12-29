import { createHash } from 'node:crypto';
import { JSDOM } from 'jsdom';

const decoder = new JSDOM('').window.document.createElement('textarea');

/** Plain text from a string that may contain HTML tags and entities. */
export function plain(value, max = 400) {
  if (value === undefined || value === null) return '';
  let text = String(value);
  if (/&[#\w]+;/.test(text)) {
    decoder.innerHTML = text.replace(/</g, '&lt;');
    text = decoder.value;
  }
  text = text.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max).replace(/\s+\S*$/, '')}…` : text;
}

export function webUrl(value) {
  try {
    const url = new URL(String(value));
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch {
    return null;
  }
}

export function isoDate(value) {
  if (!value) return null;
  let v = value;
  if (typeof v === 'string') {
    const compact = v.match(/^(\d{4})(\d\d)(\d\d)T(\d\d)(\d\d)(\d\d)Z$/); // GDELT
    if (compact) v = `${compact[1]}-${compact[2]}-${compact[3]}T${compact[4]}:${compact[5]}:${compact[6]}Z`;
    // "2026-01-02 03:04:05" carries no zone; the APIs that send it mean UTC.
    else if (/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(v)) v = `${v.replace(' ', 'T')}Z`;
  }
  const date = new Date(v);
  if (Number.isNaN(date.getTime())) return null;
  // Some feeds post-date stories; don't let those sit at the top all day.
  return new Date(Math.min(date.getTime(), Date.now())).toISOString();
}

/** The one article shape used everywhere. Returns null if it can't be shown. */
export function article({ title, url, description, image, source, date, body, ...extra }) {
  const link = webUrl(url);
  const headline = plain(title, 300);
  if (!link || !headline || headline === '[Removed]') return null;
  const summary = plain(description);
  return {
    id: createHash('sha1').update(link).digest('hex').slice(0, 16),
    title: headline,
    url: link,
    description: summary === headline ? '' : summary,
    image: webUrl(image),
    source: plain(source, 80) || new URL(link).hostname.replace(/^www\./, ''),
    publishedAt: isoDate(date),
    ...(body ? { body: String(body) } : {}),
    ...extra,
  };
}
