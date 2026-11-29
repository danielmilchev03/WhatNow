import { z } from 'zod';
import {
  CUSTOM_CARD_MAX_LENGTH,
  DECK_IDS,
  PLAYER_NAME_MAX_LENGTH,
  ROOM_CODE_LENGTH,
} from '@whatnow/shared';

// Runtime validation for socket payloads: TypeScript types do not exist at runtime,
// so anything a client sends is checked here before it reaches the room logic.

const name = z.string().trim().min(1).max(PLAYER_NAME_MAX_LENGTH);

const location = z.object({
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  radiusMeters: z.number().min(100).max(20_000),
  label: z.string().trim().min(1).max(200).optional(),
});

const deckOptions = z.object({
  tags: z.array(z.string().max(50)).max(50).optional(),
  location: location.optional(),
  placeQuery: z
    .object({
      tag: z.string().regex(/^[a-z_:]+=[a-z0-9_]+$/),
      label: z.string().trim().min(1).max(100),
      emoji: z.string().max(16).optional(),
    })
    .optional(),
  region: z.string().length(2).optional(),
  limit: z.number().int().positive().max(200).optional(),
});

export const createRoomSchema = z.object({
  deckId: z.enum(DECK_IDS),
  name,
  options: deckOptions.optional(),
  combo: z.boolean().optional(),
});

export const joinRoomSchema = z.object({
  code: z.string().trim().length(ROOM_CODE_LENGTH),
  name,
});

export const rejoinSchema = z.object({
  code: z.string().trim().length(ROOM_CODE_LENGTH),
  playerId: z.uuid(),
});

export const roomOptionsSchema = z.object({
  tags: z.array(z.string().min(1).max(50)).max(50).optional(),
  location: location.nullable().optional(),
  addCustomCard: z.string().trim().min(1).max(CUSTOM_CARD_MAX_LENGTH).optional(),
  removeCustomCard: z.string().trim().min(1).max(CUSTOM_CARD_MAX_LENGTH).optional(),
});

export const comboPickSchema = z.object({
  cardId: z.string().min(1).max(200),
});

export const findPlaceSchema = z.object({
  cardId: z.string().min(1).max(200),
});

export const voteSchema = z.object({
  cardId: z.string().min(1).max(200),
  like: z.boolean(),
});
