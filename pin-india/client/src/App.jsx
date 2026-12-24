import { useGame } from './lib/game.js';
import Final from './screens/Final.jsx';
import Game from './screens/Game.jsx';
import Home from './screens/Home.jsx';
import Lobby from './screens/Lobby.jsx';

function Screen({ ready, room }) {
  if (room?.phase === 'lobby') return <Lobby room={room} />;
  if (room?.phase === 'final') return <Final room={room} />;
  if (room) return <Game room={room} />;
  if (!ready) {
    return (
      <p className="grid h-full place-content-center font-display text-xl text-muted">Connecting…</p>
    );
  }
  return <Home />;
}

export default function App() {
  const { ready, online, room, toast } = useGame();
  return (
    <>
      <Screen ready={ready} room={room} />
      <div aria-live="polite"
        className="pointer-events-none fixed inset-x-0 top-3 z-[2000] flex flex-col items-center gap-2 px-4">
        {ready && !online && (
          <p className="animate-pop rounded-xl bg-alarm px-4 py-2 font-semibold text-navy">
            Connection lost. Reconnecting…
          </p>
        )}
        {toast && (
          <p className="animate-pop rounded-xl bg-ink px-4 py-2 text-center font-semibold text-navy">{toast}</p>
        )}
      </div>
    </>
  );
}
