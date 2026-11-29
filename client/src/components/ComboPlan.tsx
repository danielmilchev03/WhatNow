import { useTranslation } from 'react-i18next';
import type { ComboState } from '@whatnow/shared';
import { ShareResult } from './ShareResult';

/** The end of a combo night: one pick from each deck. */
export function ComboPlan({ combo, onLeave }: { combo: ComboState; onLeave: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-center text-xl font-semibold">{t('combo.planTitle')}</h2>
      <ol className="flex flex-col gap-2">
        {combo.picks.map(({ deckId, card }) => (
          <li
            key={deckId}
            className="flex items-center gap-3 rounded-lg bg-rose-50 p-3 dark:bg-rose-950"
          >
            <span className="text-3xl">{card.emoji}</span>
            <div>
              <p className="text-sm text-gray-500 dark:text-gray-400">{t(`decks.${deckId}`)}</p>
              <p className="font-semibold">{card.title}</p>
            </div>
          </li>
        ))}
      </ol>
      <ShareResult picks={combo.picks.map((p) => p.card)} />
      <button type="button" onClick={onLeave} className="rounded-lg border p-3">
        {t('results.backHome')}
      </button>
    </div>
  );
}
