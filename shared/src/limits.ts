export const PLAYER_NAME_MAX_LENGTH = 24;
export const ROOM_CODE_LENGTH = 4;
/** Letters only, without I, L and O, which are easy to confuse with 1 and 0. */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ';

/** Values of the well-known `Card.meta` keys `price` and `setting` that the UI knows how to show. */
export const PRICE_LEVELS = ['$', '$$', '$$$'] as const;
export const SETTINGS = ['indoor', 'outdoor', 'both'] as const;

/** Custom deck limits. */
export const CUSTOM_CARD_MAX_LENGTH = 60;
export const CUSTOM_CARDS_MAX = 50;
