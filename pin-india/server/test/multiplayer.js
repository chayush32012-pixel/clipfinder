import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { io as connect } from 'socket.io-client';
import { createApp } from '../src/app.js';
import { PLACES } from '../src/places.js';
import { scoreGuess } from '../src/scoring.js';

const timing = {
  second: 40, countdown: 60, results: 400, pinGrace: 30,
  hostGraceLobby: 200, hostGraceGame: 200, lobbyDisconnect: 400, emptyRoom: 600,
};
let url;
let ctx;

before(async () => {
  ctx = createApp({ timing });
  await new Promise((resolve) => ctx.server.listen(0, resolve));
  url = `http://localhost:${ctx.server.address().port}`;
});
after(() => {
  ctx.manager.destroyAll();
  ctx.io.close();
});

class Client {
  constructor() {
    this.socket = connect(url, { forceNew: true, reconnection: false, transports: ['websocket'] });
    this.states = [];
    this.waiters = [];
    this.socket.on('state', (s) => this.push(s));
  }
  push(s) {
    this.state = s;
    this.states.push(s);
    this.waiters = this.waiters.filter((w) => !w(s));
  }
  async call(event, payload = {}) {
    const res = await this.socket.timeout(3000).emitWithAck(event, payload);
    if (res.session) this.session = res.session;
    if (res.state) this.push(res.state);
    return res;
  }
  until(check, label = check.toString()) {
    if (this.state && check(this.state)) return Promise.resolve(this.state);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`Timed out: ${label}; phase=${this.state?.phase}`)), 5000,
      );
      this.waiters.push((s) => {
        if (!check(s)) return false;
        clearTimeout(timer);
        resolve(s);
        return true;
      });
    });
  }
  close() {
    this.socket.disconnect();
  }
}

async function lobby(names = ['Asha', 'Ravi']) {
  const clients = names.map(() => new Client());
  const { session } = await clients[0].call('room:create', { nickname: names[0], color: '#ff9933' });
  for (let i = 1; i < clients.length; i++) {
    const res = await clients[i].call('room:join', { code: session.code, nickname: names[i] });
    assert.equal(res.ok, true);
    await clients[i].call('player:ready', { ready: true });
  }
  return clients;
}
const inRound = (n) => (s) => s.phase === 'round' && s.round === n;
const inResults = (n) => (s) => s.phase === 'results' && s.round === n;

test('two players join, play all 10 rounds and see matching scores', async () => {
  const [a, b] = await lobby();
  assert.match(a.session.code, /^[A-HJKMNP-Z2-9]{6}$/);
  assert.equal((await b.call('game:start')).code, 'NOT_HOST');
  assert.equal((await a.call('game:start')).ok, true);

  const names = new Set();
  const expected = new Map([[a.state.you, 0], [b.state.you, 0]]);
  for (let round = 1; round <= 10; round++) {
    const [sa, sb] = await Promise.all([a.until(inRound(round)), b.until(inRound(round))]);
    assert.equal(sa.placeName, sb.placeName);
    assert.equal(sa.endsAt, sb.endsAt);
    names.add(sa.placeName);
    const place = PLACES.find((p) => p.name === sa.placeName);
    const pinA = { lat: place.lat + 0.3 * round, lng: place.lng };
    const pinB = { lat: 21 + round / 10, lng: 78 };

    await a.call('guess:pin', { round, pin: { lat: 10, lng: 77 } });
    await a.call('guess:lock', { round, pin: pinA });
    assert.equal(a.state.phase, 'round', 'the round waits for the second player');
    const seenByB = await b.until((s) => s.players.some((p) => p.locked));
    assert.ok(!JSON.stringify(seenByB).includes(String(pinA.lat)), 'other pins stay hidden');
    await b.call('guess:lock', { round, pin: pinB });

    const [ra, rb] = await Promise.all([a.until(inResults(round)), b.until(inResults(round))]);
    assert.deepEqual(ra.reveal, rb.reveal);
    assert.deepEqual(ra.standings, rb.standings);
    assert.equal(ra.reveal.place.lat, place.lat);
    for (const [client, pin] of [[a, pinA], [b, pinB]]) {
      const guess = ra.reveal.guesses.find((g) => g.playerId === client.state.you);
      const check = scoreGuess(pin, place, 1);
      assert.deepEqual(guess.pin, pin);
      assert.equal(guess.base, check.base);
      assert.equal(guess.distance, check.distance);
      assert.ok(guess.bonus <= check.bonus);
      assert.equal(guess.points, guess.base + guess.bonus);
      expected.set(client.state.you, expected.get(client.state.you) + guess.points);
    }
    await a.call('game:next', { round });
  }
  assert.equal(names.size, 10, 'no place repeats');

  const [fa, fb] = await Promise.all(
    [a, b].map((c) => c.until((s) => s.phase === 'final')),
  );
  assert.deepEqual(fa.standings, fb.standings);
  for (const row of fa.standings) assert.equal(row.score, expected.get(row.id));
  assert.ok(fa.standings.every((p) => p.best));

  // Nothing sent before a reveal may contain the answer: check every field that was sent.
  const base = ['code', 'endsAt', 'hostId', 'limits', 'phase', 'players', 'round', 'serverNow',
    'settings', 'solo', 'startsAt', 'totalRounds', 'you'];
  const allowed = {
    lobby: base,
    countdown: [...base, 'standings'],
    round: [...base, 'placeName', 'standings', 'yourPin'],
    final: [...base, 'standings'],
  };
  for (const s of [...a.states, ...b.states].filter((x) => x.phase !== 'results')) {
    assert.deepEqual(Object.keys(s).sort(), [...allowed[s.phase]].sort());
    for (const p of s.players) {
      assert.deepEqual(Object.keys(p).sort(),
        ['color', 'connected', 'id', 'locked', 'nickname', 'ready']);
    }
    for (const p of s.standings ?? []) {
      assert.deepEqual(Object.keys(p).sort(),
        ['best', 'color', 'id', 'nickname', 'rank', 'score', 'totalDistance']);
      assert.notEqual(s.phase === 'round' && p.best?.place, s.placeName);
    }
  }

  assert.equal((await b.call('game:again')).code, 'NOT_HOST');
  await a.call('game:again');
  const again = await b.until((s) => s.phase === 'lobby');
  assert.ok(again.players.every((p) => !p.ready));
  a.close();
  b.close();
});

test('when time runs out the last pin counts, and no pin scores 0', async () => {
  const [a, b] = await lobby();
  await a.call('room:settings', { seconds: 10, rounds: 5 });
  await a.call('game:start');
  await a.until(inRound(1));
  await a.call('guess:pin', { round: 1, pin: { lat: 20, lng: 80 } });
  await a.call('guess:pin', { round: 1, pin: { lat: 22, lng: 78 } });
  assert.equal((await b.call('guess:lock', { round: 1 })).code, 'NO_PIN');
  const { reveal, standings } = await a.until(inResults(1));
  const ga = reveal.guesses.find((g) => g.playerId === a.state.you);
  const gb = reveal.guesses.find((g) => g.playerId === b.state.you);
  assert.deepEqual(ga.pin, { lat: 22, lng: 78 });
  assert.equal(ga.bonus, 0);
  assert.ok(ga.points > 0);
  assert.equal(gb.pin, null);
  assert.equal(gb.points, 0);
  assert.equal(standings.find((p) => p.id === b.state.you).totalDistance, 3000);
  await a.until(inRound(2)); // moves on without the host
  a.close();
  b.close();
});

test('a locked pin cannot be moved and bad pins are ignored', async () => {
  const [a, b] = await lobby();
  await a.call('game:start');
  await a.until(inRound(1));
  await a.call('guess:pin', { round: 1, pin: { lat: 'x', lng: null } });
  assert.equal((await a.call('guess:lock', { round: 1, pin: { lat: 999, lng: 0 } })).code, 'NO_PIN');
  await a.call('guess:lock', { round: 1, pin: { lat: 20, lng: 80 } });
  await a.call('guess:pin', { round: 1, pin: { lat: 10, lng: 70 } });
  await b.call('guess:lock', { round: 1, pin: { lat: 21, lng: 81 } });
  const { reveal } = await a.until(inResults(1));
  assert.deepEqual(reveal.guesses.find((g) => g.playerId === a.state.you).pin, { lat: 20, lng: 80 });
  a.close();
  b.close();
});

test('disconnect mid-round: play goes on, rejoin restores pin and score, new host is chosen', async () => {
  const [a, b] = await lobby();
  await a.call('game:start');
  await a.until(inRound(1));
  await a.call('guess:pin', { round: 1, pin: { lat: 19, lng: 77 } });
  a.close();
  await b.until((s) => s.players.some((p) => !p.connected));

  const back = new Client();
  const wrong = await back.call('room:rejoin', { ...a.session, token: 'nope' });
  assert.equal(wrong.code, 'NO_SEAT');
  const res = await back.call('room:rejoin', a.session);
  assert.equal(res.ok, true);
  assert.deepEqual(res.state.yourPin, { lat: 19, lng: 77 });
  assert.equal(res.state.hostId, res.state.you, 'a quick return keeps the host');

  const other = new Client();
  assert.equal((await other.call('room:rejoin', a.session)).code, 'IN_USE');
  assert.equal((await other.call('room:join', { code: a.session.code, nickname: 'Late' })).code, 'IN_PROGRESS');
  other.close();

  await b.call('guess:lock', { round: 1, pin: { lat: 20, lng: 78 } });
  assert.equal(b.state.phase, 'round');
  back.close(); // the only unlocked player leaves, so the round ends at once
  const done = await b.until(inResults(1));
  const mine = done.reveal.guesses.find((g) => g.playerId === a.session.playerId);
  assert.deepEqual(mine.pin, { lat: 19, lng: 77 });
  await b.until((s) => s.hostId === b.state.you);
  b.close();
});

test('host leaving on purpose passes the host role straight away', async () => {
  const [a, b, c] = await lobby(['A', 'B', 'B']);
  assert.deepEqual(c.state.players.map((p) => p.nickname), ['A', 'B', 'B 2']);
  assert.equal(new Set(c.state.players.map((p) => p.color)).size, 3);
  await a.call('room:leave');
  const s = await b.until((x) => x.players.length === 2);
  assert.equal(s.hostId, b.state.you);
  [a, b, c].forEach((x) => x.close());
});

test('lobby rules: ready check, 2 to 8 players, unknown rooms', async () => {
  const a = new Client();
  const { session } = await a.call('room:create', { nickname: 'Host' });
  assert.equal((await a.call('game:start')).code, 'NEED_PLAYERS');
  const guests = [];
  for (let i = 0; i < 7; i++) {
    const g = new Client();
    assert.equal((await g.call('room:join', { code: session.code.toLowerCase(), nickname: `P${i}` })).ok, true);
    guests.push(g);
  }
  assert.equal((await a.call('game:start')).code, 'NOT_READY');
  const ninth = new Client();
  assert.equal((await ninth.call('room:join', { code: session.code, nickname: 'Nine' })).code, 'FULL');
  assert.equal((await ninth.call('room:join', { code: 'ZZZZZZ', nickname: 'Nine' })).code, 'NO_ROOM');
  assert.equal((await ninth.call('room:create', { nickname: '  ' })).code, 'BAD_NAME');
  assert.equal((await guests[0].call('room:settings', { rounds: 5 })).code, 'NOT_HOST');
  await a.call('room:settings', { rounds: 5, seconds: 9999, difficulty: 'hard' });
  assert.deepEqual(a.state.settings, { rounds: 5, seconds: 20, difficulty: 'hard' });
  guests[0].close(); // seat is given up after the lobby grace period
  await a.until((s) => s.players.length === 7);
  [a, ninth, ...guests].forEach((x) => x.close());
});

test('solo practice starts alone, stays private and restarts', async () => {
  const a = new Client();
  const { session } = await a.call('room:create', { nickname: 'Solo', solo: true });
  const b = new Client();
  assert.equal((await b.call('room:join', { code: session.code, nickname: 'X' })).code, 'SOLO');
  await a.call('room:settings', { rounds: 5 });
  await a.call('game:start');
  const seen = new Set();
  for (let game = 0; game < 2; game++) {
    for (let round = 1; round <= 5; round++) {
      seen.add((await a.until(inRound(round))).placeName);
      await a.call('guess:lock', { round, pin: { lat: 20, lng: 78 } });
      await a.until(inResults(round));
      await a.call('game:next', { round });
    }
    await a.until((s) => s.phase === 'final');
    await a.call('game:again');
    assert.equal(a.state.phase, 'countdown');
  }
  assert.equal(seen.size, 10, 'Play Again brings new places');
  a.close();
  b.close();
});

test('empty rooms are deleted', async () => {
  for (let i = 0; i < 40 && ctx.manager.rooms.size; i++) await new Promise((r) => setTimeout(r, 100));
  assert.equal(ctx.manager.rooms.size, 0);
});
