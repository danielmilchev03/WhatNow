import { createAppServer } from './app';
import { config } from './config';
import { Geocoder } from './geocode';
import { createDefaultRegistry } from './providers';

const registry = createDefaultRegistry({
  tmdbApiKey: config.tmdbApiKey,
  region: config.region,
  overpassUrl: config.overpassUrl,
  userAgent: config.userAgent,
  placesProvider: config.placesProvider,
  foursquareApiKey: config.foursquareApiKey,
});
const geocoder = new Geocoder({ userAgent: config.userAgent });
const { httpServer } = createAppServer({ registry, geocoder });

httpServer.listen(config.port, () => {
  console.log(`WhatNow server listening on http://localhost:${config.port}`);
  console.log(`TMDB: ${config.tmdbApiKey ? 'on' : 'off (no TMDB_API_KEY, using local movies)'}`);
});
