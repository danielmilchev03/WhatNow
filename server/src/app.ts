import { existsSync } from 'node:fs';
import { createServer, type Server as HttpServer } from 'node:http';
import { join } from 'node:path';
import express from 'express';
import { DECK_IDS, type DeckId } from '@whatnow/shared';
import { Server } from 'socket.io';
import { Geocoder } from './geocode';
import { CLIENT_DIST_DIR } from './paths';
import { createDefaultRegistry } from './providers';
import { attachSocketHandlers, type SocketDeps, type TypedServer } from './socket';
import { RoomStore } from './store';

/** Everything is optional; tests pass short timings or their own registry/store. */
export type AppDeps = Partial<SocketDeps> & { geocoder?: Geocoder };

/**
 * HTTP + Socket.IO on one origin. In production Express also serves the built client,
 * so there is no CORS to configure; in dev the Vite server proxies /api and /socket.io here.
 */
export function createAppServer(deps: AppDeps = {}): { httpServer: HttpServer; io: TypedServer } {
  const registry = deps.registry ?? createDefaultRegistry();
  const store = deps.store ?? new RoomStore();
  const geocoder = deps.geocoder ?? new Geocoder({ userAgent: 'WhatNow/0.1' });

  const app = express();
  app.disable('x-powered-by');

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/decks', (_req, res) => {
    res.json(registry.list());
  });

  /** City or address -> coordinates, for the places deck when the host doesn't share a location. */
  app.get('/api/geocode', async (req, res, next) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    if (q.length < 2 || q.length > 100) {
      res.status(400).json({ code: 'INVALID_PAYLOAD' });
      return;
    }
    try {
      const result = await geocoder.geocode(q);
      if (result) res.json(result);
      else res.status(404).json({ code: 'PLACE_NOT_FOUND' });
    } catch (err) {
      next(err);
    }
  });

  /** Tags the host can filter by in the lobby. */
  app.get('/api/decks/:deckId/tags', async (req, res, next) => {
    const deckId = req.params.deckId as DeckId;
    if (!DECK_IDS.includes(deckId) || !registry.get(deckId)) {
      res.status(404).json({ code: 'DECK_UNAVAILABLE' });
      return;
    }
    try {
      res.json(await registry.getTags(deckId));
    } catch (err) {
      next(err);
    }
  });

  if (existsSync(CLIENT_DIST_DIR)) {
    app.use(express.static(CLIENT_DIST_DIR));
    // Single-page app: unknown non-API paths (e.g. /r/KTVZ later) get index.html.
    app.use((req, res, next) => {
      if (req.method !== 'GET' || req.path.startsWith('/api/')) return next();
      res.sendFile(join(CLIENT_DIST_DIR, 'index.html'));
    });
  }

  const httpServer = createServer(app);
  const io: TypedServer = new Server(httpServer);
  attachSocketHandlers(io, { ...deps, registry, store });
  return { httpServer, io };
}
