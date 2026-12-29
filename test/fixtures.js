// A stand-in for the internet: answers each service's URL in that service's own
// format, with invented content. Used by the tests and by `npm run demo`.

const HOUR = 3600_000;
const when = (hours) => new Date(Date.now() - hours * HOUR);

const headlines = {
  top: ['Coastal towns begin clean-up after weekend storm surge', 'Parliament returns early to debate housing bill', 'National rail strike called off after overnight talks', 'Volunteers rebuild century-old bridge in ten days', 'Record turnout expected at city marathon', 'Libraries extend winter opening hours to midnight', 'Airports trial shorter security queues before holidays', 'Drought restrictions lifted across three provinces', 'Museum returns carved figures to island community', 'School lunch programme expands to every district'],
  finance: ['Central bank holds rates as inflation cools', 'Chipmaker shares jump after record quarter', 'Small lenders agree merger to cut costs', 'Copper prices climb on battery demand', 'Retailers report strongest December in five years', 'Pension funds shift billions into infrastructure', 'Start-up funding rebounds in third quarter', 'Shipping rates fall as canal traffic recovers'],
  technology: ['Open source browser engine ships first stable release', 'Regulators approve phone repair rules for makers', 'New battery design charges in under six minutes', 'Satellite internet reaches remote Arctic villages', 'Chip plant opens two years ahead of schedule', 'Password-free logins overtake passwords for first time', 'Robotics lab shows off kitchen assistant', 'Undersea cable link doubles regional bandwidth'],
};
const pool = (url) => {
  const u = decodeURIComponent(url).toLowerCase();
  if (/business|finance|econom/.test(u)) return headlines.finance;
  if (/tech/.test(u)) return headlines.technology;
  return headlines.top;
};
const blurb = 'This sample summary stands in for the publisher’s own introduction, and runs to about the length a real one would.';
const slug = (t) => t.toLowerCase().replace(/[^a-z]+/g, '-');
const image = (i) => `https://picsum.photos/seed/newsworld${i}/960/540`;

const rss = (url, site, { source, picture } = {}) => `<?xml version="1.0"?><rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel><title>Sample</title>
${pool(url).map((t, i) => `<item><title>${t}${source ? ` - ${source}` : ''}</title><link>https://${site}/${slug(t)}</link>
<description><![CDATA[${source ? `<ol><li><a href="https://x.example" target="_blank">${t}</a>&nbsp;<font color="#6f6f6f">${source}</font></li><li><a href="https://y.example/1" target="_blank">Another angle</a>&nbsp;<font color="#6f6f6f">Sample &amp; Sons</font></li></ol>` : `<p>${blurb}</p>`}]]></description><pubDate>${when(i * 1.7 + site.length / 9).toUTCString()}</pubDate>
${source ? `<source url="https://x.example">${source}</source>` : ''}${picture && i % 4 !== 3 ? `<media:thumbnail url="${image(i)}" width="640"/>` : ''}</item>`).join('\n')}</channel></rss>`;

const post = (t, i) => ({ t, votes: Math.round(2400 / (i + 1)) + 7, comments: Math.round(600 / (i + 2)) });

const routes = [
  [/^https:\/\/[^/]+\.example\//, () => `<html><head><title>Sample</title></head><body><article><h1>Sample</h1>${`<p>${blurb} ${blurb}</p>`.repeat(6)}<script>alert(1)</script></article></body></html>`],
  [/news\.google\.com/, (u) => rss(u, 'news.google.com', { source: 'Sample Gazette' })],
  [/api\.gdeltproject\.org/, (u) => ({ articles: pool(u).slice(0, 5).map((t, i) => ({ url: `https://sample-tribune.example/${slug(t)}`, title: t, seendate: when(i * 3 + 1).toISOString().replace(/[-:]|\.\d+/g, ''), socialimage: image(i + 20), domain: 'sample-tribune.example', language: 'English' })) })],
  [/content\.guardianapis\.com/, (u) => ({ response: { results: pool(u).slice(0, 4).map((t, i) => ({ webTitle: t, webUrl: `https://guardian.example/${slug(t)}`, webPublicationDate: when(i + 2).toISOString(), fields: { trailText: `<strong>${blurb}</strong>`, thumbnail: image(i), bodyText: `${blurb}\n${blurb}` } })) } })],
  [/hn\.algolia\.com/, () => ({ hits: headlines.technology.map(post).map(({ t, votes, comments }, i) => ({ objectID: String(i + 1), title: t, url: i % 3 ? `https://sample-blog.example/${slug(t)}` : null, points: votes, num_comments: comments, created_at: when(i * 2 + 1).toISOString() })) })],
  [/lemmy\.world/, (u) => ({ posts: pool(u).map(post).map(({ t, votes, comments }, i) => ({ post: { name: t, url: `https://sample-post.example/${slug(t)}`, ap_id: `https://lemmy.example/post/${slug(t)}`, published: when(i * 1.5).toISOString(), nsfw: false }, counts: { score: Math.round(votes / 3), comments }, community: { name: 'sample', title: 'Sample Community' } })) })],
  [/lobste\.rs/, () => headlines.technology.slice(0, 5).map(post).map(({ t, votes, comments }, i) => ({ title: `${t}, explained`, url: `https://sample-dev.example/${slug(t)}`, score: Math.round(votes / 30), comment_count: comments, created_at: when(i * 4).toISOString(), comments_url: `https://lobste.example/s/${i}` }))],
  [/spaceflightnewsapi/, () => ({ results: ['Sample probe completes comet flyby', 'Launch window opens for sample moon lander'].map((t, i) => ({ title: t, url: `https://sample-space.example/${slug(t)}`, summary: blurb, image_url: image(i + 40), news_site: 'Sample Space', published_at: when(i + 1).toISOString() })) })],
  [/open-meteo/, () => ({ current: { temperature_2m: -3.4, weather_code: 71 }, daily: { time: [0, 1, 2, 3, 4].map((d) => when(-24 * d).toISOString().slice(0, 10)), weather_code: [71, 3, 2, 61, 0], temperature_2m_max: [-1, 1.6, 3, 4, 2], temperature_2m_min: [-8, -6, -4, 0, -3] } })],
  [/coingecko/, () => [['Bitcoin', 'btc', 98765, 2.1], ['Ethereum', 'eth', 4321, -1.4], ['Solana', 'sol', 210, 4.8], ['XRP', 'xrp', 1.2345, -0.3], ['Dogecoin', 'doge', 0.1234, 0.9]].map(([name, symbol, price, change], n) => ({ name, symbol, current_price: price, price_change_percentage_24h: change, sparkline_in_7d: { price: Array.from({ length: 168 }, (_, i) => price * (1 + Math.sin(i / (9 + n)) / 20 + (change * i) / 9000)) } }))],
  [/frankfurter/, (u) => ({ base: new URL(u).searchParams.get('base'), date: when(12).toISOString().slice(0, 10), rates: { USD: 0.72, EUR: 0.66, GBP: 0.55, JPY: 108.4, AUD: 1.09 } })],
  [/thespacedevs/, () => ({ results: ['Falcon 9 | Sample Satellites', 'Ariane 6 | Sample Observatory'].map((name, i) => ({ name, net: when(-30 * (i + 1)).toISOString(), launch_service_provider: { name: 'Sample' }, pad: { location: { name: 'Sample Spaceport' } } })) })],
  [/site\.api\.espn\.com/, () => ({ events: ['post', 'in', 'pre'].map((state, i) => ({ date: when(-5 * i).toISOString(), status: { type: { state, shortDetail: { post: 'Final', in: '2nd 08:14', pre: 'Scheduled' }[state] } }, competitions: [{ competitors: [{ homeAway: 'home', score: '4', winner: state === 'post', team: { shortDisplayName: 'Harbour' } }, { homeAway: 'away', score: '2', winner: false, team: { shortDisplayName: 'Summit' } }] }] })) })],
  [/feeds\.|\/rss|\/feed|nytimes|cbc\.ca|cnbc|espn|techcrunch|theverge/, (u) => rss(u, `${new URL(u).hostname}.example`, { picture: true })],
];

export async function fakeFetch(url) {
  const [, answer] = routes.find(([pattern]) => pattern.test(url)) ?? [];
  if (!answer) return new Response('', { status: 404 });
  const body = answer(url);
  return typeof body === 'string'
    ? new Response(body, { headers: { 'content-type': 'text/html' } })
    : Response.json(body);
}
