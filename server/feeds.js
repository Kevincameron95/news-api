// Public RSS feeds from publishers. `country: null` feeds are used everywhere;
// the rest only when that country is selected.

const bbc = (path) => `https://feeds.bbci.co.uk/${path}/rss.xml`;
const nyt = (name) => `https://rss.nytimes.com/services/xml/rss/nyt/${name}.xml`;
const npr = (id) => `https://feeds.npr.org/${id}/rss.xml`;
const cbc = (name) => `https://www.cbc.ca/webfeed/rss/rss-${name}`;
const guardian = (path) => `https://www.theguardian.com/${path}/rss`;
const rnz = (name) => `https://www.rnz.co.nz/rss/${name}.xml`;

export const feeds = [
  { name: 'BBC News', country: null, urls: {
    top: bbc('news/world'), world: bbc('news/world'), politics: bbc('news/politics'), finance: bbc('news/business'),
    technology: bbc('news/technology'), science: bbc('news/science_and_environment'), health: bbc('news/health'),
    sports: bbc('sport'), entertainment: bbc('news/entertainment_and_arts') } },
  { name: 'The Guardian', country: null, urls: {
    top: guardian('world'), world: guardian('world'), politics: guardian('politics'), finance: guardian('business'),
    technology: guardian('technology'), science: guardian('science'), sports: guardian('sport'), entertainment: guardian('culture') } },
  { name: 'Al Jazeera', country: null, urls: { world: 'https://www.aljazeera.com/xml/rss/all.xml' } },
  { name: 'Deutsche Welle', country: null, urls: { world: 'https://rss.dw.com/rdf/rss-en-world' } },
  { name: 'France 24', country: null, urls: { world: 'https://www.france24.com/en/rss' } },
  { name: 'Ars Technica', country: null, urls: { technology: 'https://feeds.arstechnica.com/arstechnica/index' } },
  { name: 'The Verge', country: null, urls: { technology: 'https://www.theverge.com/rss/index.xml' } },
  { name: 'TechCrunch', country: null, urls: { technology: 'https://techcrunch.com/feed/' } },
  { name: 'CNBC', country: null, urls: { finance: 'https://www.cnbc.com/id/100003114/device/rss/rss.html' } },
  { name: 'ESPN', country: null, urls: { sports: 'https://www.espn.com/espn/rss/news' } },

  { name: 'BBC News UK', country: 'gb', urls: { top: bbc('news/uk') } },
  { name: 'NPR', country: 'us', urls: {
    top: npr(1001), politics: npr(1014), finance: npr(1006), technology: npr(1019), science: npr(1007), health: npr(1128), entertainment: npr(1008) } },
  { name: 'The New York Times', country: 'us', urls: {
    top: nyt('HomePage'), politics: nyt('Politics'), finance: nyt('Business'), technology: nyt('Technology'),
    science: nyt('Science'), health: nyt('Health'), sports: nyt('Sports'), entertainment: nyt('Arts') } },
  { name: 'CBC News', country: 'ca', urls: {
    top: cbc('topstories'), world: cbc('world'), politics: cbc('politics'), finance: cbc('business'),
    technology: cbc('technology'), health: cbc('health'), sports: cbc('sports'), entertainment: cbc('arts') } },
  { name: 'ABC News Australia', country: 'au', urls: { top: 'https://www.abc.net.au/news/feed/51120/rss.xml' } },
  { name: 'RNZ', country: 'nz', urls: {
    top: rnz('national'), world: rnz('world'), politics: rnz('political'), finance: rnz('business'), sports: rnz('sport') } },
  { name: 'The Hindu', country: 'in', urls: { top: 'https://www.thehindu.com/news/national/feeder/default.rss' } },
  { name: 'RTÉ', country: 'ie', urls: { top: 'https://www.rte.ie/feeds/rss/?index=/news/' } },
];
