import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { DeckId } from '@whatnow/shared';
import { toggleTag } from '../tags';

interface TagFilterProps {
  deckId: DeckId;
  selected: string[];
  /** Only the host can change the filter; everyone else sees it read-only. */
  editable: boolean;
  onChange: (tags: string[]) => void;
}

export function TagFilter({ deckId, selected, editable, onChange }: TagFilterProps) {
  const { t } = useTranslation();
  const [tags, setTags] = useState<string[]>([]);

  useEffect(() => {
    fetch(`/api/decks/${deckId}/tags`)
      .then((res) => (res.ok ? (res.json() as Promise<string[]>) : []))
      .then(setTags)
      .catch(() => setTags([]));
  }, [deckId]);

  if (!editable) {
    return (
      <section>
        <h2 className="mb-2 font-semibold">{t('lobby.filtersTitle')}</h2>
        <p className="text-gray-500 dark:text-gray-400">
          {selected.length ? selected.join(', ') : t('lobby.filtersAll')}
        </p>
      </section>
    );
  }

  if (tags.length === 0) return null;

  return (
    <section>
      <h2 className="font-semibold">{t('lobby.filtersTitle')}</h2>
      <p className="mb-2 text-sm text-gray-500 dark:text-gray-400">{t('lobby.filtersHint')}</p>
      <div className="flex flex-wrap gap-2">
        {tags.map((tag) => {
          const active = selected.includes(tag);
          return (
            <button
              key={tag}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(toggleTag(selected, tag))}
              className={`rounded-full border px-3 py-1 text-sm ${
                active
                  ? 'border-rose-600 bg-rose-600 text-white'
                  : 'border-gray-300 dark:border-gray-600'
              }`}
            >
              {tag}
            </button>
          );
        })}
      </div>
    </section>
  );
}
