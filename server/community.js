// Discussion sites: what people are voting on, rather than what editors chose.

import { getJson, withParams, UpstreamError } from './http.js';
import { article, plain } from './article.js';
import { cached } from './cache.js';
import { hasKeys } from './providers.js';

const lemmyCommunities = {
  top: ['news@lemmy.world', 'world@lemmy.world'],
  world: ['world@lemmy.world', 'worldnews@lemmy.ml'],
  politics: ['politics@lemmy.world'],
  finance: ['finance@lemmy.world', 'economics@lemmy.world'],
  technology: ['technology@lemmy.world'],
  science: ['science@lemmy.world', 'space@lemmy.world'],
  health: ['health@lemmy.world'],
  sports: ['sports@lemmy.world'],
  entertainment: ['movies@lemmy.world', 'television@lemmy.world'],
};

const subreddits = {
  top: 'news+worldnews', world: 'worldnews', politics: 'politics+geopolitics', finance: 'finance+stocks+economics', technology: 'technology',
  science: 'science+space', health: 'health', sports: 'sports', entertainment: 'movies+television+music',
};
const countrySubreddits = {
  ar: 'argentina', au: 'australia', at: 'austria', be: 'belgium', br: 'brasil', ca: 'canada', co: 'colombia', fr: 'france', de: 'de', in: 'india',
  ie: 'ireland', it: 'italy', jp: 'japan', kr: 'korea', mx: 'mexico', nl: 'thenetherlands', nz: 'newzealand', ng: 'nigeria', no: 'norway',
  ph: 'philippines', pl: 'poland', pt: 'portugal', sg: 'singapore', za: 'southafrica', es: 'spain', se: 'sweden', ch: 'switzerland', gb: 'unitedkingdom', us: 'usanews',
};

const DAY = 86400;
const windows = { day: DAY, week: 7 * DAY, month: 30 * DAY };

export const communities = [
  {
    id: 'hackernews', name: 'Hacker News', note: 'Technology, startups and science.',
    accepts: ({ topic }) => ['top', 'technology', 'science'].includes(topic),
    async load({ topic, sort, period }) {
      const since = Math.floor(Date.now() / 1000 / 600) * 600 - windows[period];
      const data = await getJson(withParams(`https://hn.algolia.com/api/v1/${sort === 'new' ? 'search_by_date' : 'search'}`, {
        tags: 'story', query: topic === 'science' ? 'science' : undefined, hitsPerPage: 40,
        numericFilters: `created_at_i>${since}${sort === 'new' ? '' : ',points>20'}`,
      }));
      return data.hits.map((h) => {
        const discussion = `https://news.ycombinator.com/item?id=${h.objectID}`;
        return { title: h.title, url: h.url || discussion, date: h.created_at, votes: h.points, comments: h.num_comments, discussion, group: 'Hacker News' };
      });
    },
  },
  {
    id: 'lemmy', name: 'Lemmy', note: 'An open, Reddit-style network of communities.',
    async load({ topic, sort, period }) {
      const order = sort === 'new' ? 'New' : { day: 'TopDay', week: 'TopWeek', month: 'TopMonth' }[period];
      const lists = await Promise.allSettled(lemmyCommunities[topic].map((name) =>
        getJson(withParams('https://lemmy.world/api/v3/post/list', { community_name: name, sort: order, limit: 25 }))));
      const good = lists.filter((l) => l.status === 'fulfilled');
      if (!good.length) throw lists[0].reason;
      return good.flatMap((l) => l.value.posts).filter(({ post }) => !post.nsfw && !post.removed && !post.deleted).map(({ post, counts, community }) => ({
        title: post.name, url: post.url || post.ap_id, description: post.body, image: post.thumbnail_url, date: post.published,
        votes: counts.score, comments: counts.comments, discussion: post.ap_id, group: community.title || community.name,
      }));
    },
  },
  {
    id: 'lobsters', name: 'Lobsters', note: 'Programming and computing.',
    accepts: ({ topic }) => topic === 'technology',
    async load({ sort }) {
      const data = await getJson(`https://lobste.rs/${sort === 'new' ? 'newest' : 'hottest'}.json`);
      return data.map((p) => ({ title: p.title, url: p.url || p.comments_url, date: p.created_at, votes: p.score, comments: p.comment_count, discussion: p.comments_url, group: 'Lobsters' }));
    },
  },
  {
    id: 'reddit', name: 'Reddit', note: 'Needs approved Reddit API credentials. Reddit has been closing public API access.',
    keys: ['REDDIT_CLIENT_ID', 'REDDIT_CLIENT_SECRET'], signup: 'https://support.reddithelp.com/hc/en-us/articles/42728983564564',
    async load({ topic, country, sort, period }) {
      const names = topic === 'top' && country !== 'world' ? countrySubreddits[country] : subreddits[topic];
      const token = await redditToken();
      const data = await getJson(withParams(`https://oauth.reddit.com/r/${names}/${sort === 'new' ? 'new' : 'top'}`, { t: period, limit: 50, raw_json: 1 }), {
        headers: { Authorization: `Bearer ${token}` },
      });
      return data.data.children.map(({ data: p }) => p).filter((p) => !p.over_18 && !p.stickied).map((p) => ({
        title: p.title, url: p.url_overridden_by_dest || `https://www.reddit.com${p.permalink}`, description: p.selftext,
        image: p.preview?.images?.[0]?.source?.url, date: p.created_utc * 1000, votes: p.score, comments: p.num_comments,
        discussion: `https://www.reddit.com${p.permalink}`, group: `r/${p.subreddit}`,
      }));
    },
  },
];

const redditToken = () => cached('reddit-token', 50, async () => {
  const basic = Buffer.from(`${process.env.REDDIT_CLIENT_ID}:${process.env.REDDIT_CLIENT_SECRET}`).toString('base64');
  const data = await getJson('https://www.reddit.com/api/v1/access_token', {
    method: 'POST', body: new URLSearchParams({ grant_type: 'client_credentials' }), headers: { Authorization: `Basic ${basic}` },
  });
  if (!data.access_token) throw new UpstreamError('Reddit rejected the credentials');
  return data.access_token;
});

export async function discuss(query, { off = [] } = {}) {
  const active = communities.filter((c) => hasKeys(c) && !off.includes(c.id) && (c.accepts?.(query) ?? true));
  const posts = [];
  const sources = await Promise.all(active.map(async (c) => {
    try {
      const list = await cached(`${c.id}|${Object.values(query).join('|')}`, 5, async () => {
        try {
          return (await c.load(query)).map((p) => article({ ...p, description: plain(p.description, 280) })).filter(Boolean);
        } catch (err) {
          if (err instanceof UpstreamError) throw err;
          console.error(`[${c.id}] unexpected response:`, err.message);
          throw new UpstreamError('Sent an unexpected response');
        }
      });
      // Vote counts aren't comparable between sites, so rank within each one first.
      const byVotes = [...list].sort((a, b) => b.votes - a.votes);
      posts.push(...byVotes.map((p, i) => ({ ...p, site: c.id, rank: i })));
      return { id: c.id, name: c.name, ok: true, count: list.length };
    } catch (err) {
      return { id: c.id, name: c.name, ok: false, error: err.message };
    }
  }));
  const unique = [...new Map(posts.map((p) => [p.discussion, p])).values()];
  unique.sort(query.sort === 'new'
    ? (a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? '')
    : (a, b) => a.rank - b.rank || b.votes - a.votes);
  return { posts: unique.slice(0, 80), sources };
}
