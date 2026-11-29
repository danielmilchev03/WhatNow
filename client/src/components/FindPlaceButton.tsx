import { useTranslation } from 'react-i18next';
import type { Card } from '@whatnow/shared';

/** "Find one nearby" for a matched card that names a kind of place (e.g. bowling). */
export function FindPlaceButton({
  card,
  onFind,
}: {
  card: Card;
  onFind: (cardId: string) => void;
}) {
  const { t } = useTranslation();
  if (typeof card.meta?.placeQuery !== 'string') return null;
  return (
    <button
      type="button"
      onClick={() => onFind(card.id)}
      className="shrink-0 rounded-lg border-2 border-rose-600 px-2 py-1 text-sm font-semibold text-rose-600 dark:text-rose-400"
    >
      {t('results.findNearby')}
    </button>
  );
}
