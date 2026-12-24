import { useEffect, useMemo } from 'react';
import { Avatar, Button, CountUp, LeaveButton, MuteButton } from '../components/ui.jsx';
import { formatKm, formatPoints } from '../lib/format.js';
import { leaveRoom, playAgain } from '../lib/game.js';
import { sound } from '../lib/sound.js';

const CONFETTI = ['#ff9933', '#ffffff', '#2fd3bd', '#ffd23f', '#ff5d73'];

function Confetti() {
  const pieces = useMemo(
    () => Array.from({ length: 60 }, (_, i) => ({
      left: `${Math.random() * 100}%`,
      background: CONFETTI[i % CONFETTI.length],
      animationDuration: `${2.5 + Math.random() * 2.5}s`,
      animationDelay: `${Math.random() * 1.2}s`,
    })),
    [],
  );
  return (
    <div className="confetti pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
      {pieces.map((style, i) => <span key={i} style={style} />)}
    </div>
  );
}

// Shown second, first, third from left to right.
const STEPS = [
  { place: 1, height: 'h-24', tone: 'bg-raised text-ink', delay: '0.35s' },
  { place: 0, height: 'h-36', tone: 'bg-saffron text-navy', delay: '0.7s' },
  { place: 2, height: 'h-16', tone: 'bg-teal text-navy', delay: '0s' },
];

function Podium({ standings }) {
  return (
    <ol className="mx-auto grid w-full max-w-md grid-cols-3 items-end gap-2" aria-label="Podium">
      {STEPS.map(({ place, height, tone, delay }) => {
        const p = standings[place];
        if (!p) return <li key={place} aria-hidden="true" />;
        return (
          <li key={place} className="min-w-0 text-center">
            <div className="grid animate-pop justify-items-center" style={{ animationDelay: delay }}>
              <Avatar player={p} size={place === 0 ? 60 : 46} />
              <p className="w-full truncate pt-1 font-semibold">{p.nickname}</p>
            </div>
            <div className={`mt-1 origin-bottom animate-grow rounded-t-2xl pt-2 ${height} ${tone}`}
              style={{ animationDelay: delay }}>
              <p className="font-display text-3xl leading-none font-extrabold">{p.rank}</p>
              <CountUp to={p.score} ms={1600} className="font-semibold" />
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export default function Final({ room }) {
  const { standings, solo } = room;
  const isHost = room.you === room.hostId;
  const winners = standings.filter((p) => p.rank === 1);
  const host = room.players.find((p) => p.id === room.hostId);

  useEffect(() => {
    sound.win();
  }, []);

  let title = `${winners.map((p) => p.nickname).join(' and ')} ${winners.length > 1 ? 'tie' : 'wins'}!`;
  if (solo) title = 'Practice complete';

  return (
    <main className="mx-auto flex min-h-full max-w-xl flex-col px-5 pb-5">
      <Confetti />
      <div className="flex items-center justify-between py-2">
        <LeaveButton onLeave={leaveRoom} />
        <MuteButton />
      </div>
      <h1 className="mb-6 text-center font-display text-4xl font-extrabold text-balance">{title}</h1>

      {solo ? (
        <p className="text-center">
          <CountUp to={standings[0].score} ms={1600}
            className="font-display text-7xl font-extrabold text-saffron" />
          <span className="block text-muted">
            out of {formatPoints(room.totalRounds * 5500)} possible points
          </span>
        </p>
      ) : (
        <Podium standings={standings} />
      )}

      <section className={`rounded-3xl bg-panel p-4 ${solo ? 'mt-6' : ''}`}>
        <h2 className="mb-1 px-2 font-display text-xl font-bold">{solo ? 'Your best guess' : 'Best guesses'}</h2>
        <ul>
          {standings.map((p) => (
            <li key={p.id} className="flex min-h-14 items-center gap-3 px-2" data-testid="final-row">
              {!solo && <span className="w-4 font-display text-lg font-bold text-muted">{p.rank}</span>}
              <Avatar player={p} size={32} />
              <div className="min-w-0 flex-1 leading-snug">
                <p className="truncate font-semibold">{p.nickname}</p>
                <p className="text-sm text-muted">
                  {p.best ? `${p.best.place}, ${formatKm(p.best.distance)} away` : 'No pins dropped'}
                </p>
              </div>
              <span className="font-display text-lg font-bold tabular-nums" data-testid="final-score">
                {formatPoints(p.score)}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <footer className="sticky bottom-0 mt-auto bg-navy pt-4 pb-1">
        {isHost ? (
          <Button className="w-full" onClick={playAgain}>Play Again</Button>
        ) : (
          <p className="text-center text-muted">Waiting for {host?.nickname} to press Play Again.</p>
        )}
      </footer>
    </main>
  );
}
