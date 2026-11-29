import { createAppServer } from './app';
import { config } from './config';
import { createDefaultRegistry } from './providers';

const registry = createDefaultRegistry({ tmdbApiKey: config.tmdbApiKey, region: config.region });
const { httpServer } = createAppServer({ registry });

httpServer.listen(config.port, () => {
  console.log(`WhatNow server listening on http://localhost:${config.port}`);
  console.log(`TMDB: ${config.tmdbApiKey ? 'on' : 'off (no TMDB_API_KEY, using local movies)'}`);
});
