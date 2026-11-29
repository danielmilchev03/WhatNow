/** Search radiuses the host can pick for the places deck. */
export const RADIUS_OPTIONS = [500, 1000, 2000, 5000] as const;

/**
 * An i18n key and values for a distance under `keyPrefix`:
 * 650 -> ["distance.meters", { count: 650 }], 1500 -> ["distance.km", { count: 1.5 }]
 */
export function formatDistance(
  meters: number,
  keyPrefix = 'distance',
): [string, { count: number }] {
  if (meters < 1000) return [`${keyPrefix}.meters`, { count: Math.round(meters / 10) * 10 }];
  return [`${keyPrefix}.km`, { count: Math.round(meters / 100) / 10 }];
}
