import { useEffect } from 'react';
import { Avatar, Button, CountUp, useTimeLeft } from '../components/ui.jsx';
import { formatKm, formatPoints } from '../lib/format.js';
import { nextRound } from '../lib/game.js';
import { sound } from '../lib/sound.js';

export default function Results({ room }) {
  const { place, guesses } = room.reveal;
  const mine = guesses.find((g) => g.playerId === room.you);
  const guessOf = (id) => guesses.find((g) => g.playerId === id);
  const last = room.round === room.totalRounds;
  const seconds = Math.ceil(useTimeLeft(room.endsAt) / 1000);

  useEffect(() => {
    if (mine.points >= 3000) sound.good();
    else sound.meh();
  }, [mine.points]);

  return (
    <section aria-label="Round results"
      className="flex min-h-0 flex-1 animate-rise flex-col bg-panel max-md:rounded-t-3xl md:w-96 md:flex-none">
      <div className="min-h-0 flex-1 overflow-y-auto p-5">
        <div className="flex items-end justify-between gap-3">
          <p className="font-display text-5xl leading-none font-extrabold text-saffron" data-testid="points">
            +<CountUp to={mine.points} />
          </p>
          <p className="text-right leading-snug">
            <span className="block text-lg font-semibold">
              {mine.pin ? `${formatKm(mine.distance)} away` : 'No pin dropped'}
            </span>
            {mine.pin && (
              <span className="text-muted">
                {formatPoints(mine.base)} accuracy + {mine.bonus} speed
              </span>
            )}
          </p>
        </div>

        <div className="mt-4 border-l-4 border-teal pl-3">
          <p className="font-semibold">{place.name}, {place.state}</p>
          <p className="text-muted">{place.fact}</p>
        </div>

        {!room.solo && <h2 className="mt-5 font-display text-xl font-bold">Leaderboard</h2>}
        <ol className="mt-2 grid gap-1">
          {room.standings.map((p) => {
            const gained = guessOf(p.id)?.points ?? 0;
            return (
              <li key={p.id}
                className={`flex min-h-12 items-center gap-3 rounded-xl px-2 ${p.id === room.you ? 'bg-raised' : ''}`}>
                {!room.solo && <span className="w-4 font-display text-lg font-bold text-muted">{p.rank}</span>}
                <Avatar player={p} size={32} />
                <span className="min-w-0 flex-1 truncate">{room.solo ? 'Total score' : p.nickname}</span>
                {!room.solo && <span className="text-sm text-teal tabular-nums">+{formatPoints(gained)}</span>}
                <CountUp from={p.score - gained} to={p.score}
                  className="min-w-14 text-right font-display text-lg font-bold" />
              </li>
            );
          })}
        </ol>
      </div>

      <footer className="border-t border-line p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        {room.you === room.hostId ? (
          <Button className="w-full" onClick={nextRound}>
            {last ? 'See final scores' : 'Next round'} ({seconds})
          </Button>
        ) : (
          <p className="text-center text-muted">
            {last ? 'Final scores' : 'Next round'} in {seconds}s
          </p>
        )}
      </footer>
    </section>
  );
}
