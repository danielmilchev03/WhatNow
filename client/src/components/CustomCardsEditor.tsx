import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { CUSTOM_CARDS_MAX, CUSTOM_CARD_MAX_LENGTH } from '@whatnow/shared';

interface CustomCardsEditorProps {
  cards: string[];
  /** Only the host can edit; everyone else sees the list. */
  editable: boolean;
  onAdd: (title: string) => void;
  onRemove: (title: string) => void;
}

/** The custom deck's cards, typed by the host in the lobby. */
export function CustomCardsEditor({ cards, editable, onAdd, onRemove }: CustomCardsEditorProps) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState('');

  const add = (e: FormEvent) => {
    e.preventDefault();
    const title = draft.trim();
    if (!title) return;
    onAdd(title);
    setDraft('');
  };

  return (
    <section className="flex flex-col gap-2">
      <h2 className="font-semibold">{t('lobby.custom.title')}</h2>
      {editable && (
        <>
          <p className="text-sm text-gray-500 dark:text-gray-400">{t('lobby.custom.hint')}</p>
          <form onSubmit={add} className="flex gap-2">
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              maxLength={CUSTOM_CARD_MAX_LENGTH}
              placeholder={t('lobby.custom.placeholder')}
              aria-label={t('lobby.custom.label')}
              disabled={cards.length >= CUSTOM_CARDS_MAX}
              className="min-w-0 flex-1 rounded-lg border p-2"
            />
            <button
              type="submit"
              disabled={!draft.trim() || cards.length >= CUSTOM_CARDS_MAX}
              className="rounded-lg border p-2 disabled:opacity-50"
            >
              {t('lobby.custom.add')}
            </button>
          </form>
        </>
      )}
      {cards.length === 0 ? (
        <p className="text-gray-500 dark:text-gray-400">
          {editable ? t('lobby.custom.empty') : t('lobby.custom.waitingForHost')}
        </p>
      ) : (
        <ul className="flex flex-col gap-1">
          {cards.map((title) => (
            <li
              key={title}
              className="flex items-center gap-2 rounded-lg bg-gray-100 p-2 dark:bg-gray-800"
            >
              <span className="flex-1">✏️ {title}</span>
              {editable && (
                <button
                  type="button"
                  onClick={() => onRemove(title)}
                  aria-label={t('lobby.custom.remove', { title })}
                  className="px-2"
                >
                  ✕
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
