# Newsworld

News from many sources in one place, by country and topic, arranged your way.

    npm install
    npm start        # http://localhost:3000 (needs Node 22.9 or newer)

It works with no API keys. `npm run demo` runs the same app on invented stories,
and `npm test` runs the tests.

## What's in it

- **Dashboard**: pick a country and topic. Reports of the same event are merged into
  one story, and the slider moves the order between newest and most popular. Side
  panels follow the topic: markets on Finance, scores on Sports, launches on Science.
- **World**: several countries side by side on one topic.
- **Community**: Hacker News, Lemmy and Lobsters (and Reddit, with credentials), by
  most popular or most recent.
- **Saved**: a reading list, with article text kept in the browser when available.
- **Sources**: which services are connected, with a switch for each.
- **Customize**: reorder, hide or add topics, choose panels, mute words, set language and theme.

"Most popular" is worked out from how many outlets carry a story and how prominently.
News APIs don't publish view counts (the New York Times "most viewed" list, used when
that key is set, is the exception).

## Adding API keys

Copy `.env.example` to `.env` and fill in any you like, then restart. Keys stay on the
server and are never sent to the browser. Free tiers are small, so answers are cached.
Check each service's terms before using this publicly: several free tiers, and Google
News feeds, are for personal or development use only. Reader view shows publishers'
text and is likewise meant for personal reading.

## Finding your way around

| File | What it does |
| --- | --- |
| `server/catalog.js` | Countries and topics |
| `server/providers.js` | News services, one entry each |
| `server/feeds.js` | Publisher RSS feeds |
| `server/community.js` | Discussion sites |
| `server/stories.js` | Merging duplicates and scoring popularity |
| `server/panels.js` | Weather, markets, scores, launches |
| `server/reader.js` | Full-text reader view |
| `public/js/` | The interface: plain JavaScript modules, no build step |
