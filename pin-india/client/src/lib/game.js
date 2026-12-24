import { useSyncExternalStore } from 'react';
import { io } from 'socket.io-client';

/**
 * Client store. The server sends full snapshots, so there is no game logic here:
 * only the connection, the saved seat and the clock offset.
 */
const socket = io(import.meta.env.VITE_SERVER_URL || undefined, {
  transports: ['websocket', 'polling'],
  reconnectionDelayMax: 3000,
});

let store = {
  ready: false, // false until we know whether a saved seat can be restored
  online: false,
  room: null,
  pin: null, // { round, lat, lng }: shown at once, before the server has it
  toast: null,
};
let session = null;
let clockOffset = 0;
let toastTimer;
const listeners = new Set();

function set(patch) {
  store = { ...store, ...patch };
  listeners.forEach((l) => l());
}

export function useGame() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => store,
  );
}

export const serverNow = () => Date.now() + clockOffset;

export function toast(message) {
  clearTimeout(toastTimer);
  set({ toast: message });
  toastTimer = setTimeout(() => set({ toast: null }), 3500);
}

// ---- saved seat ----------------------------------------------------------
// sessionStorage survives a reload of this tab. localStorage lets a closed tab
// come back, but must not steal the seat of another open tab.
const key = (code) => `pin-india:${code}`;

function storage(kind, fn) {
  try {
    return fn(window[kind]);
  } catch {
    return null; // storage can be blocked in private mode
  }
}

function saveSession(next) {
  session = next;
  const text = JSON.stringify(next);
  storage('sessionStorage', (s) => s.setItem(key(next.code), text));
  storage('localStorage', (s) => {
    Object.keys(s).filter((k) => /^pin-india:[A-Z2-9]{6}$/.test(k)).forEach((k) => s.removeItem(k));
    s.setItem(key(next.code), text);
  });
}

function clearSession({ keepLocal = false } = {}) {
  const old = session;
  session = null;
  if (!old) return;
  storage('sessionStorage', (s) => s.removeItem(key(old.code)));
  if (!keepLocal) storage('localStorage', (s) => s.removeItem(key(old.code)));
}

export function codeFromUrl() {
  const match = window.location.pathname.match(/^\/r\/([A-Za-z0-9]{6})\/?$/);
  return match ? match[1].toUpperCase() : null;
}
const setUrl = (path) => window.history.replaceState(null, '', path);

// ---- talking to the server -----------------------------------------------

function applyRoom(room) {
  const pin = store.pin?.round === room.round && room.phase === 'round'
    ? store.pin
    : room.yourPin
      ? { round: room.round, ...room.yourPin }
      : null;
  set({ room, pin });
}

async function call(event, payload = {}, { quiet = false } = {}) {
  let res;
  try {
    res = await socket.timeout(8000).emitWithAck(event, payload);
  } catch {
    res = { ok: false, code: 'OFFLINE', message: 'No connection to the server. Please try again.' };
  }
  if (res.ok && res.session) saveSession(res.session);
  if (res.ok && res.state) applyRoom(res.state);
  if (!res.ok && !quiet) toast(res.message);
  return res;
}

async function syncClock() {
  let best = Infinity;
  for (let i = 0; i < 5 && socket.connected; i++) {
    const sent = Date.now();
    const res = await call('time', {}, { quiet: true });
    const trip = Date.now() - sent;
    // The quickest round trip gives the most accurate reading.
    if (res.ok && trip < best) {
      best = trip;
      clockOffset = res.now + trip / 2 - Date.now();
    }
  }
}
setInterval(syncClock, 60_000);

async function restoreSeat() {
  if (session) {
    const res = await call('room:rejoin', { ...session, takeOver: true }, { quiet: true });
    if (res.ok) {
      const { room, pin } = store;
      if (pin && room.phase === 'round') call('guess:pin', { round: room.round, pin }, { quiet: true });
    } else if (res.code !== 'OFFLINE') {
      clearSession();
      setUrl('/');
      set({ room: null, pin: null });
      toast('That game has ended or your seat has expired.');
    }
    return;
  }
  const code = codeFromUrl();
  if (!code || store.room) return;
  const read = (kind) => storage(kind, (s) => JSON.parse(s.getItem(key(code))));
  const own = read('sessionStorage');
  const saved = own ?? read('localStorage');
  if (saved) await call('room:rejoin', { ...saved, takeOver: Boolean(own) }, { quiet: true });
}

socket.on('connect', async () => {
  set({ online: true });
  syncClock();
  await restoreSeat();
  set({ ready: true });
});
socket.on('disconnect', () => set({ online: false }));
socket.on('connect_error', () => set({ online: false, ready: true }));
socket.on('state', (room) => session && applyRoom(room));
socket.on('replaced', () => {
  clearSession({ keepLocal: true });
  setUrl('/');
  set({ room: null, pin: null });
  toast('This game is now open in another tab.');
  setTimeout(() => socket.connect(), 500); // the server closes the old connection
});

// ---- actions -------------------------------------------------------------

async function enter(event, payload) {
  const res = await call(event, payload);
  if (res.ok) setUrl(`/r/${res.session.code}`);
  return res;
}
export const createRoom = (profile, solo = false) => enter('room:create', { ...profile, solo });
export const joinRoom = (profile, code) => enter('room:join', { ...profile, code });

export function leaveRoom() {
  if (socket.connected) call('room:leave', {}, { quiet: true });
  clearSession();
  setUrl('/');
  set({ room: null, pin: null });
}
export const setReady = (ready) => call('player:ready', { ready });
export const updateSettings = (patch) => call('room:settings', patch);
export const startGame = () => call('game:start');
export const nextRound = () => call('game:next', { round: store.room.round });
export const playAgain = () => call('game:again');

export function placePin({ lat, lng }) {
  const { round } = store.room;
  set({ pin: { round, lat, lng } });
  // While offline the pin is kept here and sent again after the seat is restored.
  if (socket.connected) call('guess:pin', { round, pin: { lat, lng } }, { quiet: true });
}
export function lockGuess() {
  const { room, pin } = store;
  if (!socket.connected) {
    toast('Reconnecting. Your pin is saved, try again in a moment.');
    return Promise.resolve({ ok: false });
  }
  return call('guess:lock', { round: room.round, pin });
}
