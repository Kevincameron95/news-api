import { XMLParser } from 'fast-xml-parser';
import { getText, UpstreamError } from './http.js';

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  processEntities: true,
  parseTagValue: false,
  isArray: (name) => ['item', 'entry', 'link', 'media:content', 'media:thumbnail', 'enclosure'].includes(name),
});

const text = (node) => (node && typeof node === 'object' ? node['#text'] : node) ?? '';

/** Fetch an RSS 2.0, RDF or Atom feed and return its items in one shape. */
export async function readFeed(url) {
  return parseFeed(await getText(url));
}

export function parseFeed(xml) {
  let doc;
  try {
    doc = parser.parse(xml);
  } catch {
    throw new UpstreamError('Sent an unreadable feed');
  }
  const items = doc.rss?.channel?.item ?? doc['rdf:RDF']?.item ?? doc.feed?.entry;
  if (!items) {
    if (doc.rss || doc.feed || doc['rdf:RDF']) return [];
    throw new UpstreamError('Sent something other than a feed');
  }
  return items.map((item) => {
    const html = String(text(item.description) || text(item.summary) || text(item.content));
    return {
      title: text(item.title),
      url: feedLink(item.link) || text(item.guid),
      description: html,
      image: feedImage(item, html + String(text(item['content:encoded']))),
      date: text(item.pubDate) || text(item['dc:date']) || text(item.published) || text(item.updated),
      source: text(item.source),
    };
  });
}

function feedLink(links = []) {
  const alternate = links.find((l) => l?.['@href'] && (l['@rel'] ?? 'alternate') === 'alternate');
  return alternate?.['@href'] ?? text(links[0]);
}

function feedImage(item, html) {
  const media = [
    ...(item['media:content'] ?? []),
    ...(item['media:group']?.['media:content'] ?? []),
    ...(item['media:thumbnail'] ?? []),
    ...(item.enclosure ?? []),
  ].filter((m) => m?.['@url'] && !/^(audio|video)/.test(m['@type'] ?? m['@medium'] ?? ''));
  media.sort((a, b) => Number(b['@width'] ?? 0) - Number(a['@width'] ?? 0));
  return media[0]?.['@url'] ?? html.match(/<img[^>]+src=["']([^"']+)/i)?.[1]?.replaceAll('&amp;', '&');
}
