import { useState } from 'react';
import IndiaArt from '../components/IndiaArt.jsx';
import { Button, MuteButton } from '../components/ui.jsx';
import { codeFromUrl, createRoom, joinRoom } from '../lib/game.js';

const COLORS = [
  ['#ff9933', 'Saffron'], ['#ff5d73', 'Coral'], ['#ffd23f', 'Yellow'], ['#a78bfa', 'Violet'],
  ['#4cc9f0', 'Sky blue'], ['#f78fd0', 'Pink'], ['#b5e550', 'Lime'], ['#ffffff', 'White'],
];

function loadProfile() {
  try {
    const saved = JSON.parse(localStorage.getItem('pin-india-profile'));
    if (saved?.color) return { nickname: String(saved.nickname ?? ''), color: saved.color };
  } catch { /* nothing saved */ }
  return { nickname: '', color: COLORS[Math.floor(Math.random() * COLORS.length)][0] };
}

const field = 'h-12 w-full rounded-2xl border-2 border-line bg-navy px-4 text-lg placeholder:text-muted';

export default function Home() {
  const [profile, setProfile] = useState(loadProfile);
  const [invite, setInvite] = useState(codeFromUrl);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const go = async (action) => {
    const nickname = profile.nickname.trim();
    if (!nickname) {
      setError('Enter a nickname first.');
      document.getElementById('nickname').focus();
      return;
    }
    try {
      localStorage.setItem('pin-india-profile', JSON.stringify({ ...profile, nickname }));
    } catch { /* storage blocked */ }
    setBusy(true);
    await action({ ...profile, nickname });
    setBusy(false);
  };

  const submit = (event) => {
    event.preventDefault();
    const target = invite ?? code;
    if (target.length === 6) go((p) => joinRoom(p, target));
  };

  return (
    <main className="mx-auto grid min-h-full max-w-5xl content-center items-center gap-x-12 gap-y-4 px-5 py-6 md:grid-cols-2">
      <div className="fixed top-2 right-2"><MuteButton /></div>
      <header className="flex items-center gap-4 md:block">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-5xl leading-[0.95] font-extrabold sm:text-6xl md:text-7xl">
            Pin <span className="text-saffron">India</span>
          </h1>
          <p className="mt-2 max-w-sm text-lg text-muted">
            You get a place name and a blank map. Drop your pin as close as you can.
          </p>
        </div>
        <IndiaArt className="w-32 shrink-0 sm:w-44 md:mt-4 md:w-full md:max-w-md" />
      </header>

      <form onSubmit={submit} className="grid gap-5 rounded-3xl bg-panel p-5 sm:p-7">
        <div>
          <label htmlFor="nickname" className="mb-1.5 block font-semibold">Nickname</label>
          <input
            id="nickname"
            className={field}
            maxLength={16}
            autoComplete="nickname"
            placeholder="What should we call you?"
            value={profile.nickname}
            aria-invalid={Boolean(error)}
            aria-describedby="nickname-error"
            onChange={(e) => {
              setError('');
              setProfile({ ...profile, nickname: e.target.value });
            }}
          />
          <p id="nickname-error" role="alert" className="text-alarm">{error}</p>
        </div>

        <fieldset>
          <legend className="mb-1.5 font-semibold">Pin colour</legend>
          <div className="flex justify-between">
            {COLORS.map(([value, name]) => (
              <label key={value} className="cursor-pointer">
                <input
                  type="radio" name="color" className="peer sr-only" aria-label={name}
                  checked={profile.color === value}
                  onChange={() => setProfile({ ...profile, color: value })}
                />
                <span
                  className="block size-8 rounded-full ring-offset-3 ring-offset-panel transition
                    peer-checked:scale-110 peer-checked:ring-3 peer-checked:ring-ink
                    peer-focus-visible:outline-3 peer-focus-visible:outline-teal"
                  style={{ background: value }}
                />
              </label>
            ))}
          </div>
        </fieldset>

        {invite ? (
          <div className="grid gap-3">
            <Button type="submit" disabled={busy}>Join room {invite}</Button>
            <button type="button" className="min-h-11 cursor-pointer text-muted underline"
              onClick={() => {
                window.history.replaceState(null, '', '/');
                setInvite(null);
              }}>
              Do something else
            </button>
          </div>
        ) : (
          <div className="grid gap-4">
            <Button onClick={() => go((p) => createRoom(p))} disabled={busy}>Create a room</Button>
            <div className="flex gap-3">
              <input
                aria-label="Room code"
                className={`${field} min-w-0 font-semibold tracking-[0.15em] uppercase placeholder:font-normal placeholder:tracking-normal placeholder:normal-case`}
                placeholder="Room code"
                maxLength={6}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                value={code}
                onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
              />
              <Button type="submit" tone="teal" disabled={busy || code.length !== 6}>Join</Button>
            </div>
            <Button tone="quiet" onClick={() => go((p) => createRoom(p, true))} disabled={busy}>
              Practise solo
            </Button>
          </div>
        )}
      </form>
    </main>
  );
}
