import { restoreRoom, saveRoom, startServer } from './localServer.js';
import { openRelay } from './relay.js';

/**
 * Drop-in replacement for socket.io-client in the single-file build.
 *
 * The host's browser runs the game server. Guests talk to it through the relay.
 * One guest always holds a copy of the room. If the host disappears, that guest
 * takes over with a higher `epoch`, and an old host that comes back steps down.
 */
const BEAT = 2500;
const LOST = 9000;
const TAKEOVER = { lobby: 60_000, other: 12_000 };
const GIVE_UP = { lobby: 100_000, other: 45_000 };
const GUEST_EVENTS = new Set(['time', 'room:join', 'room:rejoin', 'room:leave', 'player:ready',
  'room:settings', 'game:start', 'game:next', 'game:again', 'guess:pin', 'guess:lock']);

const newId = () => Math.random().toString(36).slice(2, 12);
const handlers = {};
const fire = (event, data) => handlers[event]?.(data);
const fail = (code, message) => ({ ok: false, code, message });

let mode = 'idle'; // idle | solo | host | guest
let relay = null;
let code = null;
let epoch = 0;
let serverId = null; // which browser is the host right now
let ticker = null;
let lastTick = 0;

// Host side
let server = null;
let local = null; // the host's own connection
let guests = new Map(); // guest id -> connection
let snapshotTimer = null;

// Guest side
let guestId = null;
let playerId = null;
let pending = new Map(); // request id -> resolve
let lastBeat = 0;
let lastSeq = 0;
let copy = null; // { saved, at }: the room, in case this browser must take over

const phaseLimit = (limits, phase) => (phase === 'lobby' || phase === 'final' ? limits.lobby : limits.other);
let phase = 'lobby';

const storeKey = (c) => `pin-india-host:${c}`;
function store(fn) {
  try {
    return fn(sessionStorage);
  } catch {
    return null;
  }
}

function setOnline(online) {
  if (socket.connected === online) return;
  socket.connected = online;
  fire(online ? 'connect' : 'disconnect');
}
/** Makes the app ask for its seat again. */
function reseat() {
  socket.connected = false;
  fire('disconnect');
  setTimeout(() => {
    socket.connected = true;
    fire('connect');
  }, 50);
}

function stop() {
  clearInterval(ticker);
  clearTimeout(snapshotTimer);
  snapshotTimer = null;
  relay?.close();
  server?.manager.destroyAll();
  for (const resolve of pending.values()) resolve(fail('NO_ROOM', 'You left the room.'));
  relay = null;
  server = null;
  local = null;
  guests = new Map();
  pending = new Map();
  copy = null;
  code = null;
  mode = 'idle';
  epoch = 0;
  serverId = null;
}

// ---- host ----------------------------------------------------------------

const hostedRoom = () => server?.manager.rooms.get(code);

/** Keeps a copy in this tab (for a reload) and with one guest (for a handover). */
function snapshot() {
  const room = hostedRoom();
  if (!room) return;
  const saved = saveRoom(room);
  store((s) => s.setItem(storeKey(code), JSON.stringify({ saved, epoch, serverId })));
  if (mode !== 'host') return;
  const next = [...guests.entries()].find(([, g]) => g.playerId && room.players.has(g.playerId));
  if (next) relay.send(`g/${next[0]}`, { type: 'copy', from: serverId, saved, hostedBy: local.playerId });
}
function onServerChange() {
  if (snapshotTimer) return;
  snapshotTimer = setTimeout(() => {
    snapshotTimer = null;
    snapshot();
  }, 150);
}
window.addEventListener('pagehide', () => (mode === 'host' || mode === 'solo') && snapshot());

function openServer() {
  server = startServer(onServerChange);
  local = server.connection((event, data) => setTimeout(() => fire(event, data)));
}

function dropGuest(id) {
  const guest = guests.get(id);
  guests.delete(id);
  guest?.connection.close();
}

function addGuest(id) {
  const guest = { seen: Date.now(), seq: 0, state: null, replies: new Map(), playerId: null };
  const push = () => relay?.send(`g/${id}`, { type: 'state', from: serverId, seq: guest.seq, data: guest.state });
  guest.push = push;
  guest.connection = server.connection((event, data) => {
    if (event === 'state') {
      guest.seq += 1;
      guest.state = data;
      push();
    } else {
      relay?.send(`g/${id}`, { type: 'event', from: serverId, event });
    }
  });
  guests.set(id, guest);
  return guest;
}

async function onGuestMessage(message) {
  const { guest: id, type } = message;
  let guest = guests.get(id);
  if (type === 'ping') {
    if (!guest?.playerId) {
      relay.send(`g/${id}`, { type: 'reset', from: serverId });
      return;
    }
    guest.seen = Date.now();
    // A state got lost on the way: send the latest one again, with a fresh clock.
    if (message.seq < guest.seq) guest.push();
    return;
  }
  if (type !== 'call' || !GUEST_EVENTS.has(message.event)) return;
  guest ??= addGuest(id);
  guest.seen = Date.now();
  // A repeated request gets the first answer again; it does not run twice.
  if (!guest.replies.has(message.call)) {
    guest.replies.set(message.call, guest.connection.call(message.event, message.payload));
    if (guest.replies.size > 60) guest.replies.delete(guest.replies.keys().next().value);
  }
  const reply = await guest.replies.get(message.call);
  if (reply.session) guest.playerId = reply.session.playerId;
  if (reply.ok && message.event === 'room:leave') guest.playerId = null;
  relay?.send(`g/${id}`, { type: 'reply', from: serverId, call: message.call, reply });
}

const beat = (extra) => relay.send('beat', {
  type: 'beat', from: serverId, epoch, phase: hostedRoom()?.phase ?? 'lobby', ...extra,
});

function hostTick(gap) {
  const now = Date.now();
  // After this device slept, nobody could reach it, so do not blame the guests.
  if (gap > BEAT * 3 || !relay.online()) guests.forEach((g) => { g.seen = now; });
  for (const [id, guest] of guests) if (now - guest.seen > LOST) dropGuest(id);
  beat();
  onServerChange();
}

async function becomeHost(saved, shift) {
  serverId = newId();
  openServer();
  if (saved) {
    const room = restoreRoom(server, saved, shift);
    // Players keep their seats while they reconnect to this browser.
    setTimeout(() => {
      if (hostedRoom() !== room) return;
      const back = new Set([...guests.values()].map((g) => g.playerId));
      for (const p of [...room.players.values()]) {
        if (p.connected && p.id !== local.playerId && !back.has(p.id)) room.disconnect(p);
      }
    }, LOST);
  }
}

async function goLive() {
  mode = 'host';
  await relay.subscribe('host');
  startTicker(hostTick);
  beat();
}

/** Another browser took over while this one was away. */
function stepDown(message) {
  clearTimeout(snapshotTimer);
  snapshotTimer = null;
  server.manager.destroyAll();
  server = null;
  local = null;
  guests = new Map();
  store((s) => s.removeItem(storeKey(code)));
  followHost(message);
}

// ---- guest ---------------------------------------------------------------

function followHost({ from, epoch: newEpoch, phase: newPhase }) {
  mode = 'guest';
  epoch = newEpoch;
  serverId = from;
  phase = newPhase;
  lastBeat = Date.now();
  lastSeq = 0;
  copy = null;
  startTicker(guestTick);
  reseat();
}

function guestTick(gap) {
  const now = Date.now();
  // Silence only counts against the host while this device itself is awake and online.
  if (gap > BEAT * 3 || !relay.online()) lastBeat = Math.max(lastBeat, now - LOST);
  relay.send('host', { type: 'ping', guest: guestId, seq: lastSeq });
  const silent = now - lastBeat;
  if (silent > LOST || !relay.online()) setOnline(false);
  if (!relay.online()) return;
  if (copy && silent > phaseLimit(TAKEOVER, phase)) takeOver();
  else if (silent > phaseLimit(GIVE_UP, phase)) {
    stop();
    setOnline(true); // the app asks for its seat, hears NO_ROOM and goes home
  }
}

async function takeOver() {
  const { saved, at, hostedBy } = copy;
  copy = null;
  clearInterval(ticker);
  epoch += 1;
  const gone = saved.players.find((p) => p.id === hostedBy);
  if (gone) {
    gone.connected = false;
    if (saved.hostId === gone.id) saved.hostId = playerId;
  }
  const paused = Date.now() - Math.max(at, Math.min(lastBeat, Date.now()));
  await becomeHost(saved, at - saved.savedAt + paused);
  await goLive();
  reseat();
}

function onHostMessage(message) {
  if (message.from !== serverId) return;
  lastBeat = Date.now();
  if (message.type === 'reply') {
    pending.get(message.call)?.(message.reply);
  } else if (message.type === 'state') {
    if (message.seq < lastSeq) return;
    lastSeq = message.seq;
    fire('state', message.data);
  } else if (message.type === 'event') {
    fire(message.event);
    if (message.event === 'replaced') stop();
  } else if (message.type === 'copy') {
    copy = { saved: message.saved, at: Date.now(), hostedBy: message.hostedBy };
    phase = message.saved.phase;
  } else if (message.type === 'reset' && playerId && !pending.size) {
    lastSeq = 0;
    reseat();
  } else if (message.type === 'handover') {
    copy = { saved: message.saved, at: Date.now() };
    takeOver();
  }
}

function onBeat(message) {
  const newer = message.epoch > epoch || (message.epoch === epoch && message.from > serverId);
  if (mode === 'host') {
    if (message.from !== serverId && newer) stepDown(message);
    return;
  }
  if (message.from === serverId) {
    lastBeat = Date.now();
    phase = message.phase;
    setOnline(true);
  } else if (!serverId) {
    serverId = message.from; // first contact while joining
    epoch = message.epoch;
    lastBeat = Date.now();
  } else if (newer) {
    followHost(message);
  }
}

function onRelayMessage(name, message) {
  if (name === 'beat') onBeat(message);
  else if (name === 'host' && mode === 'host') onGuestMessage(message);
  else if (name === `g/${guestId}` && mode === 'guest') onHostMessage(message);
}

/** Sends a request to the host, repeating it in case a message gets lost. */
function ask(event, payload, wait = 8000) {
  const call = newId();
  const send = () => relay?.send('host', { type: 'call', guest: guestId, call, event, payload });
  return new Promise((resolve) => {
    const again = setInterval(send, 2000);
    const done = (reply) => {
      clearInterval(again);
      clearTimeout(timer);
      pending.delete(call);
      resolve(reply);
    };
    const timer = setTimeout(() => done(fail('OFFLINE', 'No answer from the host. Please try again.')), wait);
    pending.set(call, done);
    send();
  });
}

function startTicker(fn) {
  clearInterval(ticker);
  lastTick = Date.now();
  ticker = setInterval(() => {
    const gap = Date.now() - lastTick;
    lastTick = Date.now();
    fn(gap);
  }, BEAT);
}

async function connectTo(roomCode) {
  stop();
  code = roomCode;
  mode = 'guest';
  guestId = newId();
  const opened = await openRelay(roomCode, onRelayMessage);
  if (code !== roomCode) {
    opened.close();
    throw new Error('Cancelled.');
  }
  relay = opened;
  await Promise.all([relay.subscribe('beat'), relay.subscribe(`g/${guestId}`)]);
}

/** Waits for a sign of life from whoever hosts this room. */
async function findHost(ms) {
  const end = Date.now() + ms;
  while (!serverId && Date.now() < end) await new Promise((r) => setTimeout(r, 100));
  return Boolean(serverId);
}

// ---- the calls the app makes ---------------------------------------------

async function create(payload) {
  stop();
  await becomeHost();
  const reply = await local.call('room:create', payload);
  if (!reply.ok) {
    stop();
    return reply;
  }
  code = reply.session.code;
  local.playerId = playerId = reply.session.playerId;
  mode = 'solo';
  if (!payload.solo) {
    const { session } = reply;
    guestId = newId();
    relay = await openRelay(session.code, onRelayMessage);
    await Promise.all([relay.subscribe('beat'), relay.subscribe(`g/${guestId}`)]);
    await goLive();
  }
  return reply;
}

async function enter(event, payload) {
  const target = String(payload.code).toUpperCase();
  if (server && code === target) {
    const reply = await local.call(event, payload); // already hosting it
    if (reply.ok) local.playerId = playerId = reply.session.playerId;
    return reply;
  }
  const rejoin = event === 'room:rejoin';
  if (!(relay && mode === 'guest' && code === target)) {
    const own = rejoin && store((s) => JSON.parse(s.getItem(storeKey(target))));
    if (own?.saved?.solo) {
      stop();
      code = target;
      mode = 'solo';
      await becomeHost(own.saved, Date.now() - own.saved.savedAt);
      return enter(event, payload);
    }
    await connectTo(target);
    if (!(await findHost(own ? BEAT * 1.6 : BEAT * 3))) {
      if (!own) {
        stop();
        return fail('NO_ROOM', 'No room answered. Check the code, and ask the host to keep the game open.');
      }
      // This tab was the host and was reloaded: carry on where it stopped.
      epoch = own.epoch + 1;
      await becomeHost(own.saved, Date.now() - own.saved.savedAt);
      await goLive();
      return enter(event, payload);
    }
    lastBeat = Date.now();
    startTicker(guestTick);
  }
  lastSeq = 0;
  const reply = await ask(event, payload);
  if (reply.ok) playerId = reply.session.playerId;
  else if (reply.code !== 'OFFLINE') stop();
  return reply;
}

async function leave() {
  if (mode === 'host') {
    const room = hostedRoom();
    const heir = [...guests.entries()].find(([, g]) => g.playerId && room.players.get(g.playerId)?.connected);
    await local.call('room:leave', {});
    if (heir && hostedRoom()) {
      clearInterval(ticker);
      const saved = saveRoom(hostedRoom());
      await relay.send(`g/${heir[0]}`, { type: 'handover', from: serverId, saved });
    }
  } else if (mode === 'guest' && relay) {
    await ask('room:leave', {}, 1500);
  }
  if (code) store((s) => s.removeItem(storeKey(code)));
  playerId = null;
  const old = relay;
  relay = null; // give the last messages time to go out
  setTimeout(() => old?.close(), 800);
  stop();
  return { ok: true };
}

// Entering and leaving run one at a time, so a slow goodbye cannot close the next room.
const doors = {
  'room:create': (_event, payload) => create(payload),
  'room:join': enter,
  'room:rejoin': enter,
  'room:leave': leave,
};
let door = Promise.resolve();

async function handle(event, payload) {
  try {
    if (doors[event]) {
      const turn = door.then(() => doors[event](event, payload));
      door = turn.catch(() => {});
      return await turn;
    }
    if (local) return await local.call(event, payload);
    if (mode === 'guest' && relay) return await ask(event, payload);
    return event === 'time' ? { ok: true, now: Date.now() } : fail('NO_ROOM', 'You are not in a room.');
  } catch (error) {
    stop();
    return fail('RELAY', error.message);
  }
}

const socket = {
  connected: false,
  on: (event, fn) => { handlers[event] = fn; },
  connect() {},
  timeout: () => ({ emitWithAck: handle }),
};

export function io() {
  setTimeout(() => setOnline(true));
  return socket;
}

// A sleeping screen would freeze the room on the host's phone.
let wakeLock = null;
async function keepAwake() {
  if (mode === 'idle') wakeLock?.release();
  if (mode === 'idle' || wakeLock || document.visibilityState !== 'visible') return;
  try {
    wakeLock = await navigator.wakeLock.request('screen');
    wakeLock.addEventListener('release', () => { wakeLock = null; });
  } catch { /* not supported */ }
}
setInterval(keepAwake, 3000);
