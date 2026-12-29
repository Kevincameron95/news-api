// Reader view: the article's text inside the app. Uses the text an API supplied if
// there is any; otherwise fetches the page the reader clicked and extracts it.

import { lookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';
import { JSDOM } from 'jsdom';
import { Readability } from '@mozilla/readability';
import { request, readText, UpstreamError } from './http.js';
import { cached } from './cache.js';

// Only articles this server has listed can be opened, so the endpoint can't be
// used to fetch arbitrary addresses.
const MAX_REMEMBERED = 5000;
const known = new Map();

export function remember(items) {
  for (const item of items) {
    known.delete(item.id);
    known.set(item.id, item);
  }
  while (known.size > MAX_REMEMBERED) known.delete(known.keys().next().value);
}

export async function readArticle(id) {
  const item = known.get(id);
  if (!item) return { paragraphs: [], reason: 'This story has dropped out of the current feed.' };
  if (item.body) return { paragraphs: split(item.body) };
  if (item.opaque) return { paragraphs: [], reason: 'This story came through Google News, which only links to the publisher.' };
  try {
    return await cached(`read|${id}`, 60, () => extract(item.url));
  } catch (err) {
    const blocked = [401, 402, 403].includes(err.status);
    return { paragraphs: [], reason: blocked ? 'The publisher doesn’t allow reader view.' : 'The full text couldn’t be loaded.' };
  }
}

const split = (text) => text.split(/\n+/).map((p) => p.trim()).filter(Boolean);

const internal = new BlockList();
for (const [net, bits] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3]]) {
  internal.addSubnet(net, bits, 'ipv4');
}

export function isPublicAddress(address) {
  const mapped = address.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped) return isPublicAddress(mapped[1]);
  if (isIP(address) === 4) return !internal.check(address, 'ipv4');
  return /^[23]/.test(address); // global unicast IPv6
}

export const resolver = { lookup: (host) => lookup(host, { all: true }) };

async function assertPublic(url) {
  const { protocol, hostname, port } = new URL(url);
  const host = hostname.replace(/^\[|\]$/g, '');
  if (!/^https?:$/.test(protocol) || port) throw new UpstreamError('Unsupported address');
  const addresses = isIP(host) ? [{ address: host }] : await resolver.lookup(host);
  if (!addresses.every((a) => isPublicAddress(a.address))) throw new UpstreamError('Unsupported address');
}

async function extract(startUrl) {
  let url = startUrl;
  for (let hop = 0; hop < 5; hop++) {
    await assertPublic(url);
    const res = await request(url, { redirect: 'manual', headers: { Accept: 'text/html' } });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      await res.body?.cancel();
      url = new URL(res.headers.get('location'), url).href;
      continue;
    }
    if (!res.ok || !/html/.test(res.headers.get('content-type') ?? '')) {
      await res.body?.cancel();
      throw new UpstreamError('Not readable', res.status);
    }
    const dom = new JSDOM(await readText(res, 3_000_000), { url }); // scripts never run
    try {
      const parsed = new Readability(dom.window.document).parse();
      const holder = dom.window.document.createElement('div');
      holder.innerHTML = parsed?.content ?? '';
      // Text only: nothing from the page's own markup reaches the browser.
      const paragraphs = [...holder.querySelectorAll('p, h2, h3, li, blockquote')]
        .filter((el) => !el.querySelector('p, li'))
        .map((el) => el.textContent.replace(/\s+/g, ' ').trim())
        .filter(Boolean);
      if (paragraphs.join(' ').length < 400) throw new UpstreamError('Too little text');
      return { paragraphs, byline: parsed.byline?.trim().slice(0, 120) || undefined };
    } finally {
      dom.window.close();
    }
  }
  throw new UpstreamError('Too many redirects');
}
