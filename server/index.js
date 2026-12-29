import { createApp } from './app.js';
import { providers, hasKeys } from './providers.js';

const port = Number(process.env.PORT) || 3000;
createApp().listen(port, () => {
  const ready = providers.filter(hasKeys).length;
  console.log(`Newsworld is running at http://localhost:${port} (${ready} of ${providers.length} news sources ready)`);
});
