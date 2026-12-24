import { useCallback, useEffect, useState } from 'react';
import MapView from '../components/MapView.jsx';
import { Avatar, Button, LeaveButton, MuteButton, Timer, useTimeLeft } from '../components/ui.jsx';
import { leaveRoom, lockGuess, placePin, useGame } from '../lib/game.js';
import { sound } from '../lib/sound.js';
import Results from './Results.jsx';

function Countdown({ startsAt, total }) {
  const left = useTimeLeft(startsAt);
  const shown = Math.min(3, Math.ceil(left / 1000));
  useEffect(() => {
    if (shown > 0) sound.tick();
  }, [shown]);
  return (
    <div className="absolute inset-0 z-10 grid place-content-center bg-navy/75 text-center">
      <p className="font-display text-2xl font-bold">{total} places. Get ready!</p>
      <p key={shown} className="animate-pop font-display text-9xl font-extrabold text-saffron">
        {shown || 'Go!'}
      </p>
    </div>
  );
}

export default function Game({ room }) {
  const { pin } = useGame();
  const [locking, setLocking] = useState(false);
  const { phase, round, players } = room;
  const me = players.find((p) => p.id === room.you);
  const inRound = phase === 'round';
  const locked = me.locked || locking;

  useEffect(() => {
    if (inRound) sound.round();
  }, [inRound, round]);

  const onPin = useCallback((position) => {
    sound.drop();
    placePin(position);
  }, []);

  const onLock = async () => {
    setLocking(true);
    const res = await lockGuess();
    if (res.ok) sound.lock();
    setLocking(false);
  };

  return (
    <main className="flex h-dvh flex-col overflow-hidden">
      <header className="flex items-center gap-2 px-2 py-1.5">
        <LeaveButton onLeave={leaveRoom} />
        <div className="min-w-0 flex-1 text-center">
          <p className="text-sm text-muted">Round {round} of {room.totalRounds}</p>
          <h1 key={room.placeName} aria-live="assertive"
            className="animate-pop font-display text-2xl leading-tight font-extrabold text-balance sm:text-4xl">
            {room.placeName ?? 'Pin India'}
          </h1>
        </div>
        <MuteButton />
        {inRound && <Timer key={round} endsAt={room.endsAt} seconds={room.settings.seconds} onTick={sound.tick} />}
      </header>

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <div className={`relative min-h-0 min-w-0 ${phase === 'results' ? 'h-[42%] md:h-auto md:flex-1' : 'flex-1'}`}>
          <MapView
            roundKey={round}
            me={me}
            pin={inRound ? pin : null}
            locked={locked || !inRound}
            onPin={onPin}
            reveal={room.reveal}
            players={players}
          />
          {phase === 'countdown' && <Countdown startsAt={room.startsAt} total={room.totalRounds} />}
        </div>
        {phase === 'results' && <Results key={round} room={room} />}
      </div>

      {phase !== 'results' && (
        <footer className="flex items-center gap-4 px-4 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          {!room.solo && (
            <ul className="flex flex-1 flex-wrap gap-1.5" aria-label="Players who have locked in">
              {players.map((p) => (
                <li key={p.id} className="relative" title={p.nickname}>
                  <Avatar player={p} size={32} />
                  <span className="sr-only">{p.nickname}: {p.locked ? 'locked in' : 'still guessing'}</span>
                  {p.locked && (
                    <svg viewBox="0 0 16 16" aria-hidden="true"
                      className="absolute -right-1 -bottom-1 size-4 animate-pop rounded-full bg-teal">
                      <path d="m4 8.5 2.7 2.7L12 5.5" fill="none" stroke="var(--color-navy)" strokeWidth="2.2" />
                    </svg>
                  )}
                </li>
              ))}
            </ul>
          )}
          <Button
            className={`${room.solo ? 'mx-auto w-full max-w-md' : 'min-w-44'}`}
            disabled={!inRound || !pin || locked}
            onClick={onLock}
          >
            {locked && inRound ? 'Locked in' : pin || !inRound ? 'Lock Guess' : 'Tap the map'}
          </Button>
        </footer>
      )}
    </main>
  );
}
