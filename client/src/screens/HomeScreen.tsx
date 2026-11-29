import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  COMBO_DECKS,
  PLAYER_NAME_MAX_LENGTH,
  ROOM_CODE_LENGTH,
  type DeckId,
  type DeckInfo,
} from '@whatnow/shared';
import { pickDeck } from '../decks';
import { inviteCodeFromPath } from '../invite';
import { useRoom } from '../room';

export function HomeScreen() {
  const { t } = useTranslation();
  const { createRoom, joinRoom } = useRoom();
  const [decks, setDecks] = useState<DeckInfo[]>([]);
  const [deckId, setDeckId] = useState<DeckId>('movies');
  const [combo, setCombo] = useState(false);
  const [name, setName] = useState('');
  const [invitedCode] = useState(() => inviteCodeFromPath(window.location.pathname));
  const [code, setCode] = useState(invitedCode ?? '');

  useEffect(() => {
    fetch('/api/decks')
      .then((res) => res.json() as Promise<DeckInfo[]>)
      .then((list) => {
        setDecks(list);
        setDeckId((current) => pickDeck(list, current));
      })
      .catch(() => setDecks([]));
  }, []);

  const trimmedName = name.trim();

  const onCreate = (e: FormEvent) => {
    e.preventDefault();
    if (trimmedName) {
      createRoom(deckId, trimmedName, combo);
      // Drop /r/CODE so the stale invite code isn't pre-filled again after leaving the room.
      history.replaceState(null, '', '/');
    }
  };

  const onJoin = (e: FormEvent) => {
    e.preventDefault();
    if (trimmedName && code.trim().length === ROOM_CODE_LENGTH) {
      joinRoom(code.trim(), trimmedName);
      // Drop /r/CODE so a refresh doesn't prefill a stale code.
      history.replaceState(null, '', '/');
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <label className="flex flex-col gap-1">
        <span className="font-medium">{t('home.nameLabel')}</span>
        <input
          className="rounded-lg border p-3"
          value={name}
          maxLength={PLAYER_NAME_MAX_LENGTH}
          placeholder={t('home.namePlaceholder')}
          onChange={(e) => setName(e.target.value)}
          autoComplete="nickname"
          autoFocus={invitedCode !== null}
        />
      </label>

      <form onSubmit={onCreate} className="flex flex-col gap-3 rounded-xl border p-4">
        <h2 className="text-lg font-semibold">{t('home.createTitle')}</h2>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 font-medium">{t('home.deckLabel')}</legend>
          {decks.map((deck) => (
            <label
              key={deck.id}
              className={`flex items-start gap-2 ${deck.available ? '' : 'opacity-50'}`}
            >
              <input
                type="radio"
                name="deck"
                value={deck.id}
                checked={!combo && deckId === deck.id}
                disabled={!deck.available}
                onChange={() => {
                  setDeckId(deck.id);
                  setCombo(false);
                }}
                className="mt-1"
              />
              <span className="flex flex-col">
                {t(`decks.${deck.id}`)}
                {!deck.available && (
                  <span className="text-xs text-gray-500 dark:text-gray-400">
                    {t(`home.deckUnavailable.${deck.reason ?? 'NO_PROVIDER'}`)}
                  </span>
                )}
              </span>
            </label>
          ))}
          {COMBO_DECKS.every((id) => decks.some((d) => d.id === id && d.available)) && (
            <label className="flex items-start gap-2">
              <input
                type="radio"
                name="deck"
                value="combo"
                checked={combo}
                onChange={() => setCombo(true)}
                className="mt-1"
              />
              <span className="flex flex-col">
                {t('home.combo')}
                <span className="text-xs text-gray-500 dark:text-gray-400">
                  {COMBO_DECKS.map((id) => t(`decks.${id}`)).join(' → ')}
                </span>
              </span>
            </label>
          )}
        </fieldset>
        <button
          type="submit"
          disabled={!trimmedName}
          className="rounded-lg bg-rose-600 p-3 font-semibold text-white disabled:opacity-50"
        >
          {t('home.createButton')}
        </button>
      </form>

      <form onSubmit={onJoin} className="flex flex-col gap-3 rounded-xl border p-4">
        <h2 className="text-lg font-semibold">{t('home.joinTitle')}</h2>
        <input
          className="rounded-lg border p-3 text-center text-2xl tracking-widest uppercase"
          value={code}
          maxLength={ROOM_CODE_LENGTH}
          placeholder={t('home.codePlaceholder')}
          aria-label={t('home.codeLabel')}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          autoCapitalize="characters"
          autoComplete="off"
        />
        <button
          type="submit"
          disabled={!trimmedName || code.trim().length !== ROOM_CODE_LENGTH}
          className="rounded-lg border-2 border-rose-600 p-3 font-semibold text-rose-600 dark:text-rose-400 disabled:opacity-50"
        >
          {t('home.joinButton')}
        </button>
      </form>
    </div>
  );
}
