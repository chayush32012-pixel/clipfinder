import { randomUUID } from 'node:crypto';
import { COLORS, DEFAULT_SETTINGS, LIMITS } from './config.js';
import { pickPlaces } from './places.js';
import { NO_PIN_DISTANCE_KM, rankPlayers, scoreGuess } from './scoring.js';

export class GameError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}

export function cleanNickname(value) {
  const name = String(value ?? '')
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  const short = [...name].slice(0, 16).join('').trim();
  if (!short) throw new GameError('BAD_NAME', 'Please enter a nickname.');
  return short;
}

export function cleanPin(value) {
  const { lat, lng } = value ?? {};
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -10 || lat > 55 || lng < 45 || lng > 120) return null;
  return { lat, lng };
}

/**
 * One game room and its state machine:
 *
 *   lobby -> countdown -> round <-> results -> final -> lobby (Play Again)
 *
 * The room owns the clock, the pins and the scores. `send(player, state)` pushes a
 * snapshot made for that one player; `viewFor` is the only place that decides
 * what a player may see, so the answer and other pins cannot leak early.
 */
export class Room {
  constructor({ code, solo, timing, send, onEmpty }) {
    this.code = code;
    this.solo = solo;
    this.timing = timing;
    this.send = send;
    this.onEmpty = onEmpty;
    this.players = new Map();
    this.hostId = null;
    this.settings = { ...DEFAULT_SETTINGS };
    this.phase = 'lobby';
    this.recent = new Set();
    this.phaseTimer = null;
    this.hostTimer = null;
    this.emptyTimer = null;
    this.resetGame();
  }

  resetGame() {
    this.queue = [];
    this.roundIndex = -1;
    this.startsAt = null;
    this.endsAt = null;
    this.reveal = null;
    this.podium = null;
    for (const p of this.players.values()) {
      Object.assign(p, {
        ready: false, score: 0, totalDistance: 0, best: null, pin: null, lockedAt: null,
      });
    }
  }

  // ---- players -----------------------------------------------------------

  addPlayer({ nickname, color }) {
    if (this.solo && this.players.size) {
      throw new GameError('SOLO', 'That is a solo practice game.');
    }
    if (this.phase !== 'lobby' && this.phase !== 'final') {
      throw new GameError('IN_PROGRESS', 'This game has already started. Try again when it ends.');
    }
    if (this.players.size >= LIMITS.maxPlayers) {
      throw new GameError('FULL', 'This room is full (8 players).');
    }
    const others = [...this.players.values()];
    const base = cleanNickname(nickname);
    let name = base;
    for (let n = 2; others.some((p) => p.nickname.toLowerCase() === name.toLowerCase()); n++) {
      name = `${base} ${n}`;
    }
    const free = COLORS.filter((c) => !others.some((p) => p.color === c));
    const player = {
      id: randomUUID(),
      token: randomUUID(),
      nickname: name,
      color: free.includes(color) ? color : free[0],
      connected: true,
      dropTimer: null,
      ready: false, score: 0, totalDistance: 0, best: null, pin: null, lockedAt: null,
    };
    this.players.set(player.id, player);
    this.hostId ??= player.id;
    this.onPresenceChange();
    return player;
  }

  reconnect(player) {
    player.connected = true;
    clearTimeout(player.dropTimer);
    this.onPresenceChange();
  }

  disconnect(player) {
    if (!this.players.has(player.id)) return;
    player.connected = false;
    clearTimeout(player.dropTimer);
    player.dropTimer = setTimeout(() => {
      // During a game the seat is kept, so the player can come back with their score.
      if (this.phase === 'lobby' || this.phase === 'final') this.removePlayer(player);
    }, this.timing.lobbyDisconnect);
    this.onPresenceChange();
  }

  removePlayer(player) {
    clearTimeout(player.dropTimer);
    if (!this.players.delete(player.id)) return;
    if (!this.players.size) {
      this.destroy();
      return;
    }
    if (this.hostId === player.id) this.passHost();
    this.onPresenceChange();
  }

  passHost() {
    const all = [...this.players.values()];
    const next = all.find((p) => p.connected && p.id !== this.hostId) ?? all[0];
    if (next) this.hostId = next.id;
  }

  onPresenceChange() {
    const anyone = [...this.players.values()].some((p) => p.connected);
    clearTimeout(this.emptyTimer);
    if (!anyone) this.emptyTimer = setTimeout(() => this.destroy(), this.timing.emptyRoom);

    const host = this.players.get(this.hostId);
    clearTimeout(this.hostTimer);
    if (host && !host.connected && anyone) {
      const wait = this.phase === 'lobby' ? this.timing.hostGraceLobby : this.timing.hostGraceGame;
      this.hostTimer = setTimeout(() => {
        this.passHost();
        this.broadcast();
      }, wait);
    }
    if (!this.endRoundIfAllLocked()) this.broadcast();
  }

  destroy() {
    clearTimeout(this.phaseTimer);
    clearTimeout(this.hostTimer);
    clearTimeout(this.emptyTimer);
    for (const p of this.players.values()) clearTimeout(p.dropTimer);
    this.players.clear();
    this.onEmpty(this);
  }

  // ---- lobby -------------------------------------------------------------

  requireHost(player) {
    if (player.id !== this.hostId) throw new GameError('NOT_HOST', 'Only the host can do that.');
  }

  setReady(player, ready) {
    if (this.phase !== 'lobby') return;
    player.ready = Boolean(ready);
    this.broadcast();
  }

  updateSettings(player, patch) {
    this.requireHost(player);
    if (this.phase !== 'lobby') return;
    const { rounds, seconds, difficulty } = patch ?? {};
    if (LIMITS.rounds.includes(rounds)) this.settings.rounds = rounds;
    if (LIMITS.seconds.includes(seconds)) this.settings.seconds = seconds;
    if (LIMITS.difficulties.includes(difficulty)) this.settings.difficulty = difficulty;
    this.broadcast();
  }

  start(player) {
    this.requireHost(player);
    if (this.phase !== 'lobby') return;
    if (!this.solo) {
      const here = [...this.players.values()].filter((p) => p.connected);
      if (here.length < LIMITS.minPlayers) {
        throw new GameError('NEED_PLAYERS', 'You need at least 2 players to start.');
      }
      if (here.some((p) => !p.ready && p.id !== this.hostId)) {
        throw new GameError('NOT_READY', 'Wait until everyone is ready.');
      }
    }
    this.resetGame();
    this.queue = pickPlaces(this.settings.rounds, this.settings.difficulty, this.recent);
    for (const place of this.queue) this.recent.add(place.name);
    this.phase = 'countdown';
    this.startsAt = Date.now() + this.timing.countdown;
    this.schedule(this.timing.countdown, () => this.startRound());
    this.broadcast();
  }

  playAgain(player) {
    this.requireHost(player);
    if (this.phase !== 'final') return;
    clearTimeout(this.phaseTimer);
    this.phase = 'lobby';
    this.resetGame();
    if (this.solo) this.start(player);
    else this.broadcast();
  }

  // ---- rounds ------------------------------------------------------------

  schedule(ms, fn) {
    clearTimeout(this.phaseTimer);
    this.phaseTimer = setTimeout(fn, ms);
  }

  get place() {
    return this.queue[this.roundIndex];
  }

  startRound() {
    this.roundIndex += 1;
    this.phase = 'round';
    this.reveal = null;
    for (const p of this.players.values()) {
      p.pin = null;
      p.lockedAt = null;
    }
    const length = this.settings.seconds * this.timing.second;
    this.startsAt = Date.now();
    this.endsAt = this.startsAt + length;
    this.schedule(length + this.timing.pinGrace, () => this.endRound());
    this.broadcast();
  }

  /** `round` guards against a late packet from the previous round. */
  placePin(player, round, rawPin) {
    if (this.phase !== 'round' || round !== this.roundIndex + 1 || player.lockedAt) return;
    const pin = cleanPin(rawPin);
    if (pin) player.pin = pin;
  }

  lock(player, round, rawPin) {
    this.placePin(player, round, rawPin);
    if (this.phase !== 'round' || round !== this.roundIndex + 1 || player.lockedAt) return;
    if (!player.pin) throw new GameError('NO_PIN', 'Drop a pin on the map first.');
    player.lockedAt = Date.now();
    if (!this.endRoundIfAllLocked()) this.broadcast();
  }

  endRoundIfAllLocked() {
    if (this.phase !== 'round') return false;
    const here = [...this.players.values()].filter((p) => p.connected);
    if (!here.length || here.some((p) => !p.lockedAt)) return false;
    this.endRound();
    return true;
  }

  endRound() {
    const { place } = this;
    const length = this.endsAt - this.startsAt;
    const guesses = [...this.players.values()].map((p) => {
      const timeLeft = p.lockedAt ? (this.endsAt - p.lockedAt) / length : 0;
      const result = scoreGuess(p.pin, place, timeLeft);
      p.score += result.points;
      p.totalDistance =
        Math.round((p.totalDistance + (result.distance ?? NO_PIN_DISTANCE_KM)) * 10) / 10;
      if (result.distance !== null && (!p.best || result.distance < p.best.distance)) {
        p.best = { place: place.name, distance: result.distance, points: result.points };
      }
      return { playerId: p.id, pin: p.pin, ...result };
    });
    this.reveal = { place, guesses };
    this.phase = 'results';
    this.startsAt = Date.now();
    this.endsAt = this.startsAt + this.timing.results;
    this.schedule(this.timing.results, () => this.advance());
    this.broadcast();
  }

  next(player, round) {
    this.requireHost(player);
    if (this.phase === 'results' && round === this.roundIndex + 1) this.advance();
  }

  advance() {
    if (this.roundIndex + 1 < this.queue.length) {
      this.startRound();
      return;
    }
    clearTimeout(this.phaseTimer);
    this.phase = 'final';
    this.endsAt = null;
    // A copy, so the podium stays correct if somebody leaves or joins afterwards.
    this.podium = this.standings();
    for (const p of this.players.values()) {
      if (!p.connected) this.disconnect(p); // start the seat timer again
    }
    this.broadcast();
  }

  // ---- views -------------------------------------------------------------

  standings() {
    return rankPlayers(
      [...this.players.values()].map((p) => ({
        id: p.id,
        nickname: p.nickname,
        color: p.color,
        score: p.score,
        totalDistance: p.totalDistance,
        best: p.best,
      })),
    );
  }

  viewFor(player) {
    const inGame = this.phase !== 'lobby';
    const view = {
      code: this.code,
      solo: this.solo,
      phase: this.phase,
      you: player.id,
      hostId: this.hostId,
      settings: this.settings,
      limits: LIMITS,
      serverNow: Date.now(),
      startsAt: this.startsAt,
      endsAt: this.endsAt,
      players: [...this.players.values()].map((p) => ({
        id: p.id,
        nickname: p.nickname,
        color: p.color,
        connected: p.connected,
        ready: p.ready,
        locked: this.phase === 'round' && Boolean(p.lockedAt),
      })),
      round: Math.max(1, this.roundIndex + 1),
      totalRounds: inGame ? this.queue.length : this.settings.rounds,
    };
    if (inGame) view.standings = this.podium ?? this.standings();
    if (this.phase === 'round') {
      view.placeName = this.place.name; // the name only: no state, no coordinates
      view.yourPin = player.pin;
    }
    if (this.phase === 'results') {
      view.placeName = this.place.name;
      view.reveal = this.reveal;
    }
    return view;
  }

  broadcast() {
    for (const p of this.players.values()) {
      if (p.connected) this.send(p, this.viewFor(p));
    }
  }
}
