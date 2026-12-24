import { Avatar, Button, LeaveButton, MuteButton } from '../components/ui.jsx';
import { leaveRoom, setReady, startGame, toast, updateSettings } from '../lib/game.js';

const DIFFICULTY = { easy: 'Easy', medium: 'Medium', hard: 'Hard', mixed: 'Mixed' };
const DIFFICULTY_HINT = {
  easy: 'Big cities and famous landmarks',
  medium: 'State capitals and tourist spots',
  hard: 'Lesser-known towns and sites',
  mixed: 'A bit of everything',
};

function Choice({ legend, name, options, value, format, disabled, onChange }) {
  return (
    <fieldset disabled={disabled}>
      <legend className="mb-1.5 font-semibold">{legend}</legend>
      <div className="grid auto-cols-fr grid-flow-col gap-1 rounded-2xl bg-navy p-1">
        {options.map((option) => (
          <label key={option} className={disabled ? '' : 'cursor-pointer'}>
            <input type="radio" name={name} className="peer sr-only" checked={value === option}
              onChange={() => onChange(option)} />
            <span className="grid min-h-11 place-items-center rounded-xl px-1 text-muted
              peer-checked:bg-teal peer-checked:font-semibold peer-checked:text-navy
              peer-focus-visible:outline-3 peer-focus-visible:outline-ink">
              {format(option)}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

async function share(code) {
  const url = `${window.location.origin}/r/${code}`;
  try {
    if (navigator.share) {
      await navigator.share({ title: 'Pin India', text: `Join my Pin India room: ${code}`, url });
    } else {
      await navigator.clipboard.writeText(url);
      toast('Link copied');
    }
  } catch (error) {
    if (error.name !== 'AbortError') toast(`Copy this link: ${url}`);
  }
}

export default function Lobby({ room }) {
  const { settings, limits, players, solo } = room;
  const isHost = room.you === room.hostId;
  const me = players.find((p) => p.id === room.you);
  const here = players.filter((p) => p.connected);
  const waiting = here.filter((p) => !p.ready && p.id !== room.hostId);
  const canStart = solo || (here.length >= limits.minPlayers && !waiting.length);

  let status = 'Everyone is ready.';
  if (here.length < limits.minPlayers) status = 'Share the link. You need at least 2 players.';
  else if (waiting.length) status = `Waiting for ${waiting.map((p) => p.nickname).join(', ')}.`;
  else if (!isHost) status = 'Waiting for the host to start.';

  return (
    <main className="mx-auto flex min-h-full max-w-4xl flex-col px-5 pb-6">
      <div className="flex items-center justify-between py-2">
        <LeaveButton onLeave={leaveRoom} />
        <MuteButton />
      </div>

      {solo ? (
        <h1 className="mb-6 font-display text-4xl font-extrabold">Solo practice</h1>
      ) : (
        <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-lg text-muted">Room code</h1>
            <p className="font-display text-6xl leading-none font-extrabold tracking-wider text-saffron select-all">
              {room.code}
            </p>
          </div>
          <Button tone="teal" className="w-full sm:w-auto" onClick={() => share(room.code)}>Share link</Button>
        </header>
      )}

      <div className={`grid items-start gap-5 ${solo ? 'max-w-lg' : 'md:grid-cols-2'}`}>
        {!solo && (
          <section className="rounded-3xl bg-panel p-5">
            <h2 className="mb-3 font-display text-xl font-bold">Players ({players.length} of {limits.maxPlayers})</h2>
            <ul className="grid gap-1">
              {players.map((p) => (
                <li key={p.id} className="flex min-h-12 animate-rise items-center gap-3">
                  <Avatar player={p} />
                  <span className="min-w-0 flex-1 truncate text-lg">
                    {p.nickname}
                    {p.id === room.you && <span className="text-muted"> (you)</span>}
                  </span>
                  <span className={`font-semibold ${
                    !p.connected ? 'text-alarm' : p.id === room.hostId ? 'text-saffron' : p.ready ? 'text-teal' : 'text-muted'}`}>
                    {!p.connected ? 'Offline' : p.id === room.hostId ? 'Host' : p.ready ? 'Ready' : 'Not ready'}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="grid gap-4 rounded-3xl bg-panel p-5">
          <h2 className="font-display text-xl font-bold">
            Game settings
            {!isHost && <span className="font-body text-base font-normal text-muted"> (set by the host)</span>}
          </h2>
          <Choice legend="Rounds" name="rounds" options={limits.rounds} value={settings.rounds}
            format={String} disabled={!isHost} onChange={(rounds) => updateSettings({ rounds })} />
          <Choice legend="Time per round" name="seconds" options={limits.seconds} value={settings.seconds}
            format={(s) => `${s}s`} disabled={!isHost} onChange={(seconds) => updateSettings({ seconds })} />
          <div>
            <Choice legend="Difficulty" name="difficulty" options={limits.difficulties} value={settings.difficulty}
              format={(d) => DIFFICULTY[d]} disabled={!isHost}
              onChange={(difficulty) => updateSettings({ difficulty })} />
            <p className="mt-1.5 text-muted">{DIFFICULTY_HINT[settings.difficulty]}</p>
          </div>
        </section>
      </div>

      <footer className="sticky bottom-0 mt-auto bg-navy pt-5 pb-1 md:static md:mt-6">
        {!solo && <p className="mb-2 text-center text-muted" aria-live="polite">{status}</p>}
        {isHost ? (
          <Button className="w-full" disabled={!canStart} onClick={startGame}>Start game</Button>
        ) : (
          <Button className="w-full" tone={me.ready ? 'quiet' : 'saffron'} onClick={() => setReady(!me.ready)}>
            {me.ready ? 'Not ready after all' : "I'm ready"}
          </Button>
        )}
      </footer>
    </main>
  );
}
