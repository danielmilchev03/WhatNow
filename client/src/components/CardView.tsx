import { useTranslation } from 'react-i18next';
import type { Card } from '@whatnow/shared';
import { cardFacts } from '../cardFacts';

export function CardView({ card }: { card: Card }) {
  const { t } = useTranslation();
  const facts = cardFacts(card.meta);
  return (
    <article className="flex min-h-80 flex-col items-center justify-center gap-3 rounded-2xl border bg-white p-6 text-center shadow-lg dark:border-gray-700 dark:bg-gray-900">
      {card.imageUrl ? (
        <img src={card.imageUrl} alt="" className="max-h-64 rounded-lg" />
      ) : (
        <span className="text-7xl">{card.emoji}</span>
      )}
      <h2 className="text-2xl font-bold">{card.title}</h2>
      {card.subtitle && <p className="text-gray-500 dark:text-gray-400">{card.subtitle}</p>}
      {card.description && <p>{card.description}</p>}
      {facts.length > 0 && (
        <ul className="flex flex-wrap justify-center gap-2 text-sm">
          {facts.map((fact) => (
            <li
              key={fact.key}
              className="rounded-full bg-gray-100 dark:bg-gray-800 px-3 py-1 text-gray-700 dark:text-gray-200"
            >
              {t(fact.key, fact.values ?? {})}
            </li>
          ))}
        </ul>
      )}
      {card.source === 'osm' && (
        <p className="text-xs text-gray-500 dark:text-gray-400">{t('attribution.osm')}</p>
      )}
      {card.source === 'foursquare' && (
        <p className="text-xs text-gray-500 dark:text-gray-400">{t('attribution.foursquare')}</p>
      )}
      {typeof card.meta?.watchProviders === 'string' && (
        <p className="text-xs text-gray-500 dark:text-gray-400">{t('card.justWatchCredit')}</p>
      )}
    </article>
  );
}
