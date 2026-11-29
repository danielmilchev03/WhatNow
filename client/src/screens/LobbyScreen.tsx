import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LOCATION_DECKS, type PublicRoom } from '@whatnow/shared';
import { CustomCardsEditor } from '../components/CustomCardsEditor';
import { InviteShare } from '../components/InviteShare';
import { LocationPicker } from '../components/LocationPicker';
import { TagFilter } from '../components/TagFilter';
import { useRoom } from '../room';

export function LobbyScreen({ room }: { room: PublicRoom }) {
  const { t } = useTranslation();
  const { startRoom, leaveRoom, setTags, setLocation, addCustomCard, removeCustomCard, errorSeq } =
    useRoom();
  // Loading cards can take a while (e.g. OpenStreetMap), so the button shows it's working
  // until the room starts or the next error arrives.
  const [startedAtErrorSeq, setStartedAtErrorSeq] = useState<number | null>(null);
  const starting = startedAtErrorSeq === errorSeq;
  const isHost = room.players.some((p) => p.id === room.selfId && p.isHost);
  const needsLocation = LOCATION_DECKS.includes(room.deckId);
  const isCustom = room.deckId === 'custom';
  const customCards = room.options.customCards ?? [];
  const canStart =
    (!needsLocation || room.options.location !== undefined) &&
    (!isCustom || customCards.length >= 2);

  return (
    <div className="flex flex-col gap-6">
      <div className="text-center">
        <p className="text-sm text-gray-500 dark:text-gray-400">{t('lobby.codeLabel')}</p>
        <p className="font-mono text-5xl font-bold tracking-widest">{room.code}</p>
        {!room.combo && (
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            {t(`decks.${room.deckId}`)}
          </p>
        )}
      </div>

      <InviteShare code={room.code} />

      <section>
        <h2 className="mb-2 font-semibold">{t('lobby.players', { count: room.players.length })}</h2>
        <ul className="flex flex-col gap-1">
          {room.players.map((player) => (
            <li key={player.id} className="rounded-lg bg-gray-100 dark:bg-gray-800 p-2">
              {player.name}
              {player.isHost && ` · ${t('lobby.host')}`}
              {player.id === room.selfId && ` · ${t('lobby.you')}`}
            </li>
          ))}
        </ul>
      </section>

      {needsLocation && (
        <LocationPicker location={room.options.location} editable={isHost} onChange={setLocation} />
      )}

      {isCustom ? (
        <CustomCardsEditor
          cards={customCards}
          editable={isHost}
          onAdd={addCustomCard}
          onRemove={removeCustomCard}
        />
      ) : room.combo ? (
        <p className="rounded-lg bg-rose-50 p-3 text-center dark:bg-rose-950">
          <span className="font-semibold">{t('home.combo')}</span>
          <br />
          {room.combo.decks.map((id) => t(`decks.${id}`)).join(' → ')}
        </p>
      ) : room.options.placeQuery ? (
        <p className="rounded-lg bg-rose-50 p-3 text-center font-semibold dark:bg-rose-950">
          {t('lobby.lookingFor', {
            place: `${room.options.placeQuery.emoji ?? '📍'} ${room.options.placeQuery.label}`,
          })}
        </p>
      ) : (
        <TagFilter
          deckId={room.deckId}
          selected={room.options.tags ?? []}
          editable={isHost}
          onChange={setTags}
        />
      )}

      {isHost ? (
        <button
          type="button"
          onClick={() => {
            setStartedAtErrorSeq(errorSeq);
            startRoom();
          }}
          disabled={!canStart || starting}
          className="rounded-lg bg-rose-600 p-3 font-semibold text-white disabled:opacity-50"
        >
          {starting
            ? t('lobby.loadingCards')
            : canStart
              ? t('lobby.startButton')
              : isCustom
                ? t('lobby.custom.needed')
                : t('lobby.location.needed')}
        </button>
      ) : (
        <p className="text-center text-gray-500 dark:text-gray-400">{t('lobby.waitingForHost')}</p>
      )}

      {needsLocation && (
        <p className="text-center text-xs text-gray-500 dark:text-gray-400">
          {t('attribution.osm')}
        </p>
      )}

      <button
        type="button"
        onClick={leaveRoom}
        className="text-sm text-gray-500 dark:text-gray-400 underline"
      >
        {t('common.leave')}
      </button>
    </div>
  );
}
