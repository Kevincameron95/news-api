// The whole app on invented data: no keys, and no network except placeholder photos. `npm run demo`
import { setFetch } from '../server/http.js';
import { resolver } from '../server/reader.js';
import { createApp } from '../server/app.js';
import { pacing } from '../server/providers.js';
import { fakeFetch } from './fixtures.js';

setFetch(fakeFetch);
pacing.gdelt = 0;
resolver.lookup = async () => [{ address: '93.184.215.14' }];
const port = Number(process.env.PORT) || 3000;
createApp({ demo: true }).listen(port, () => console.log(`Demo with invented stories: http://localhost:${port}`));
