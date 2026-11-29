import { useTranslation } from 'react-i18next';
import type { PublicRoom } from '@whatnow/shared';
import { useRoom } from '../room';
import { ChooseButton } from '../components/ChooseButton';
import { ComboPlan } from '../components/ComboPlan';
import { FindPlaceButton } from '../components/FindPlaceButton';
import { isComboFinished } from '../combo';
import { ShareResult } from '../components/ShareResult';
import { nextRoundCardIds } from '../rounds';
import { sharedPicks } from '../share';

export function ResultsScreen({ room }: { room: PublicRoom }) {
  const { t } = useTranslation();
  const { leaveRoom, nextRound, findPlace, comboPick } = useRoom();
  const isHost = room.players.some((p) => p.id === room.selfId && p.isHost);
  const done = room.status === 'done';
  const candidates = nextRoundCardIds(room);
  const winner =
    done && candidates.length === 1 ? room.cards.find((c) => c.id === candidates[0]) : undefined;
  const matches = room.matches
    .map((id) => room.cards.find((c) => c.id === id))
    .filter((c) => c !== undefined);
  const almost = room.almostMatches.flatMap(({ cardId, likes }) => {
    const card = room.cards.find((c) => c.id === cardId);
    return card ? [{ card, likes }] : [];
  });

  if (room.combo && isComboFinished(room.combo))
    return <ComboPlan combo={room.combo} onLeave={leaveRoom} />;
  // Combo night: the host picks one card per step; finding places would leave the combo.
  const canChoose = isHost && done && room.combo !== undefined;
  const canFindPlace = isHost && done && room.combo === undefined;
  const nextDeck = room.combo?.decks[room.combo.step + 1];

  return (
    <div className="flex flex-col gap-4">
      <h2 className="text-center text-xl font-semibold">{t('results.title')}</h2>
      {canChoose && (
        <p className="text-center text-sm">
          {nextDeck
            ? t('combo.chooseHint', { deck: t(`decks.${nextDeck}`) })
            : t('combo.chooseLastHint')}
        </p>
      )}
      {room.round > 1 && (
        <p className="-mt-3 text-center text-sm text-gray-500 dark:text-gray-400">
          {t('results.roundLabel', { round: room.round })}
        </p>
      )}
      {!done && (
        <p className="text-center text-gray-500 dark:text-gray-400">
          {t('results.waitingForOthers')}
        </p>
      )}

      {winner && (
        <section className="flex flex-col items-center gap-2 rounded-2xl bg-rose-600 p-6 text-white">
          <p className="font-semibold">{t('results.winnerTitle')}</p>
          <span className="text-6xl">{winner.emoji}</span>
          <p className="text-2xl font-bold">{winner.title}</p>
          {canChoose && <ChooseButton onChoose={() => comboPick(winner.id)} />}
          {canFindPlace && typeof winner.meta?.placeQuery === 'string' && (
            <div className="rounded-lg bg-white">
              <FindPlaceButton card={winner} onFind={findPlace} />
            </div>
          )}
        </section>
      )}

      {winner ? null : matches.length === 0 ? (
        <p className="text-center text-gray-500 dark:text-gray-400">{t('results.noMatches')}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {matches.map((card) => (
            <li
              key={card.id}
              className="flex items-center gap-3 rounded-lg bg-rose-50 dark:bg-rose-950 p-3"
            >
              <span className="text-3xl">{card.emoji}</span>
              <div className="flex-1">
                <p className="font-semibold">{card.title}</p>
                {card.subtitle && (
                  <p className="text-sm text-gray-500 dark:text-gray-400">{card.subtitle}</p>
                )}
              </div>
              {canFindPlace && <FindPlaceButton card={card} onFind={findPlace} />}
              {canChoose && <ChooseButton onChoose={() => comboPick(card.id)} />}
            </li>
          ))}
        </ul>
      )}

      {almost.length > 0 && (
        <section className="flex flex-col gap-2">
          <h3 className="text-lg font-semibold">{t('results.almostTitle')}</h3>
          <ul className="flex flex-col gap-2">
            {almost.map(({ card, likes }) => (
              <li
                key={card.id}
                className="flex items-center gap-3 rounded-lg bg-gray-50 dark:bg-gray-900 p-3"
              >
                <span className="text-3xl">{card.emoji}</span>
                <div className="flex-1">
                  <p className="font-semibold">{card.title}</p>
                  <p className="text-sm text-gray-500 dark:text-gray-400">
                    {t('results.almostLikes', { likes, total: room.players.length })}
                  </p>
                </div>
                {canChoose && <ChooseButton onChoose={() => comboPick(card.id)} />}
              </li>
            ))}
          </ul>
        </section>
      )}

      {done && !room.combo && sharedPicks(room).length > 0 && (
        <ShareResult picks={sharedPicks(room)} />
      )}

      {done && candidates.length >= 2 && (
        <div className="flex flex-col gap-1">
          {isHost ? (
            <>
              <button
                type="button"
                onClick={nextRound}
                className="rounded-lg bg-rose-600 p-3 font-semibold text-white"
              >
                {t('results.nextRound')}
              </button>
              <p className="text-center text-sm text-gray-500 dark:text-gray-400">
                {t('results.nextRoundHint', { count: candidates.length })}
              </p>
            </>
          ) : (
            <p className="text-center text-sm text-gray-500 dark:text-gray-400">
              {t('results.waitingForHost')}
            </p>
          )}
        </div>
      )}

      <button type="button" onClick={leaveRoom} className="rounded-lg border p-3">
        {t('results.backHome')}
      </button>
    </div>
  );
}
