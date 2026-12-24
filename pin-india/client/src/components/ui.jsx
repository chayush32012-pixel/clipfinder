import { useEffect, useRef, useState } from 'react';
import { formatPoints } from '../lib/format.js';
import { serverNow } from '../lib/game.js';
import { toggleMuted, useMuted } from '../lib/sound.js';

const TONES = {
  saffron: 'bg-saffron text-navy shadow-[0_4px_0_var(--color-saffron-deep)]',
  teal: 'bg-teal text-navy shadow-[0_4px_0_var(--color-teal-deep)]',
  quiet: 'bg-raised text-ink shadow-[0_4px_0_var(--color-line)]',
};

export function Button({ tone = 'saffron', className = '', ...props }) {
  return (
    <button
      type="button"
      className={`min-h-12 rounded-2xl px-5 pt-2.5 pb-2 font-display text-lg leading-tight font-bold
        transition enabled:cursor-pointer enabled:hover:brightness-110 enabled:active:translate-y-1
        enabled:active:shadow-none disabled:opacity-45 ${TONES[tone]} ${className}`}
      {...props}
    />
  );
}

export function Avatar({ player, size = 36 }) {
  return (
    <span
      aria-hidden="true"
      className="grid shrink-0 place-items-center rounded-full pt-0.5 font-display font-bold text-navy"
      style={{
        background: player.color,
        width: size,
        height: size,
        fontSize: size * 0.5,
        opacity: player.connected === false ? 0.4 : 1,
      }}
    >
      {[...player.nickname][0].toUpperCase()}
    </span>
  );
}

export function MuteButton() {
  const muted = useMuted();
  return (
    <button
      type="button"
      onClick={toggleMuted}
      aria-label={muted ? 'Turn sound on' : 'Turn sound off'}
      className="grid size-11 shrink-0 cursor-pointer place-items-center rounded-xl text-muted hover:text-ink"
    >
      <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 9.5v5h3.5L12 19V5L7.5 9.5z" fill="currentColor" />
        {muted ? <path d="m16 9.5 5 5m0-5-5 5" /> : <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11" />}
      </svg>
    </button>
  );
}

/** Leaves on the second tap, so a slip of the thumb does not end the game. */
export function LeaveButton({ onLeave }) {
  const [asking, setAsking] = useState(false);
  useEffect(() => {
    if (!asking) return undefined;
    const timer = setTimeout(() => setAsking(false), 3000);
    return () => clearTimeout(timer);
  }, [asking]);
  return (
    <button
      type="button"
      onClick={() => (asking ? onLeave() : setAsking(true))}
      className={`h-11 shrink-0 cursor-pointer rounded-xl px-3 text-sm font-semibold
        ${asking ? 'bg-alarm text-navy' : 'text-muted hover:text-ink'}`}
    >
      {asking ? 'Tap to leave' : 'Leave'}
    </button>
  );
}

export function CountUp({ from = 0, to, ms = 1100, className }) {
  const [value, setValue] = useState(from);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setValue(to);
      return undefined;
    }
    let frame;
    const start = performance.now();
    const step = (now) => {
      const t = Math.min(1, Math.max(0, (now - start) / ms));
      setValue(from + (to - from) * (1 - (1 - t) ** 3));
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [from, to, ms]);
  return <span className={`tabular-nums ${className ?? ''}`}>{formatPoints(value)}</span>;
}

/** Milliseconds until a server time, updated often enough for a smooth timer. */
export function useTimeLeft(endsAt) {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!endsAt) return undefined;
    const timer = setInterval(() => tick((n) => n + 1), 100);
    return () => clearInterval(timer);
  }, [endsAt]);
  return endsAt ? Math.max(0, endsAt - serverNow()) : 0;
}

export function Timer({ endsAt, seconds, onTick }) {
  const left = useTimeLeft(endsAt);
  const shown = Math.min(seconds, Math.ceil(left / 1000));
  const warning = shown <= 5;
  const last = useRef(null);
  useEffect(() => {
    if (warning && shown > 0 && last.current !== shown) onTick?.();
    last.current = shown;
  }, [shown, warning, onTick]);

  const circle = 2 * Math.PI * 20;
  const part = Math.min(1, left / (seconds * 1000));
  return (
    <div
      role="timer"
      aria-label={`${shown} seconds left`}
      className={`relative grid size-14 shrink-0 place-items-center ${
        warning && shown > 0 ? 'animate-alarm text-alarm' : 'text-teal'}`}
    >
      <svg viewBox="0 0 48 48" className="absolute inset-0 -rotate-90" aria-hidden="true">
        <circle cx="24" cy="24" r="20" fill="none" stroke="var(--color-raised)" strokeWidth="5" />
        <circle cx="24" cy="24" r="20" fill="none" stroke="currentColor" strokeWidth="5"
          strokeLinecap="round" strokeDasharray={circle} strokeDashoffset={circle * (1 - part)} />
      </svg>
      <span className="pt-1 font-display text-xl font-extrabold tabular-nums">{shown}</span>
    </div>
  );
}
