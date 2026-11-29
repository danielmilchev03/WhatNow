import { PRICE_LEVELS, SETTINGS, type Card } from '@whatnow/shared';
import { formatDistance } from './distance';

/** A short fact shown on a card, as an i18n key plus its interpolation values. */
export interface CardFact {
  key: string;
  values?: Record<string, string | number>;
}

const isOneOf = <T extends string>(list: readonly T[], value: unknown): value is T =>
  typeof value === 'string' && (list as readonly string[]).includes(value);

/** Turns well-known `meta` keys (distance, duration, rating, watch providers, price, setting) into facts. */
export function cardFacts(meta: Card['meta']): CardFact[] {
  if (!meta) return [];
  const facts: CardFact[] = [];

  if (typeof meta.distanceMeters === 'number') {
    const [key, values] = formatDistance(meta.distanceMeters, 'card.distance');
    facts.push({ key, values });
  }

  const minutes = meta.durationMinutes;
  if (typeof minutes === 'number' && minutes > 0) {
    facts.push(
      minutes < 60
        ? { key: 'card.durationMinutes', values: { count: minutes } }
        : // Rounded to the nearest half hour: 90 min -> 1.5 h.
          { key: 'card.durationHours', values: { count: Math.round(minutes / 30) / 2 } },
    );
  }
  if (typeof meta.rating === 'number' && meta.rating > 0) {
    facts.push({ key: 'card.rating', values: { rating: meta.rating.toFixed(1) } });
  }
  if (typeof meta.watchProviders === 'string' && meta.watchProviders) {
    facts.push({ key: 'card.watchOn', values: { providers: meta.watchProviders } });
  }
  if (isOneOf(PRICE_LEVELS, meta.price)) {
    facts.push({ key: 'card.price', values: { price: meta.price } });
  }
  if (isOneOf(SETTINGS, meta.setting)) {
    facts.push({ key: `card.setting.${meta.setting}` });
  }
  return facts;
}
