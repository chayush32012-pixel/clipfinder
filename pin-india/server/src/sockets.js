import { cleanNickname, GameError } from './Room.js';
import { RoomManager } from './RoomManager.js';

const RATE_LIMIT = 40; // events per second, per socket

export function attachGame(io, { timing } = {}) {
  /** playerId -> socket */
  const sockets = new Map();
  const manager = new RoomManager({
    timing,
    send: (player, state) => sockets.get(player.id)?.emit('state', state),
  });

  io.on('connection', (socket) => {
    let room = null;
    let player = null;
    let windowStart = 0;
    let count = 0;

    const attach = (nextRoom, nextPlayer) => {
      room = nextRoom;
      player = nextPlayer;
      sockets.set(player.id, socket);
    };

    const leave = () => {
      if (!player) return;
      const [oldRoom, oldPlayer] = [room, player];
      room = null;
      player = null;
      sockets.delete(oldPlayer.id);
      oldRoom.removePlayer(oldPlayer);
    };

    const session = () => ({ code: room.code, playerId: player.id, token: player.token });

    /** Registers a handler with rate limiting and one error format for every reply. */
    const on = (event, handler) => {
      socket.on(event, (...args) => {
        const ack = typeof args.at(-1) === 'function' ? args.pop() : () => {};
        const now = Date.now();
        if (now - windowStart > 1000) {
          windowStart = now;
          count = 0;
        }
        if (++count > RATE_LIMIT) {
          ack({ ok: false, code: 'SLOW_DOWN', message: 'Too many actions. Slow down a little.' });
          return;
        }
        try {
          const payload = args[0] && typeof args[0] === 'object' ? args[0] : {};
          ack({ ok: true, ...handler(payload) });
        } catch (error) {
          if (error instanceof GameError) {
            ack({ ok: false, code: error.code, message: error.message });
          } else {
            console.error(event, error);
            ack({ ok: false, code: 'ERROR', message: 'Something went wrong. Please try again.' });
          }
        }
      });
    };

    const inRoom = (handler) => (payload) => {
      if (!player || !room.players.has(player.id)) {
        throw new GameError('NO_ROOM', 'You are not in this room any more.');
      }
      return handler(payload);
    };

    on('time', () => ({ now: Date.now() }));

    on('room:create', ({ nickname, color, solo }) => {
      cleanNickname(nickname); // fail before making a room
      leave();
      const created = manager.create({ solo });
      const host = created.addPlayer({ nickname, color });
      attach(created, host);
      return { session: session(), state: created.viewFor(host) };
    });

    on('room:join', ({ code, nickname, color }) => {
      const target = manager.get(code);
      if (target === room) return { session: session(), state: room.viewFor(player) };
      const joined = target.addPlayer({ nickname, color });
      leave();
      attach(target, joined);
      return { session: session(), state: target.viewFor(joined) };
    });

    on('room:rejoin', ({ code, playerId, token, takeOver }) => {
      const target = manager.get(code);
      const found = target.players.get(playerId);
      if (!found || found.token !== token) {
        throw new GameError('NO_SEAT', 'Your seat in this room has expired.');
      }
      const old = sockets.get(found.id);
      if (old && old !== socket) {
        if (!takeOver) throw new GameError('IN_USE', 'You are already playing in another tab.');
        old.emit('replaced');
        sockets.delete(found.id);
        old.disconnect(true);
      }
      if (player && player.id !== found.id) leave();
      attach(target, found);
      target.reconnect(found);
      return { session: session(), state: target.viewFor(found) };
    });

    on('room:leave', () => leave());
    on('player:ready', inRoom(({ ready }) => room.setReady(player, ready)));
    on('room:settings', inRoom((patch) => room.updateSettings(player, patch)));
    on('game:start', inRoom(() => room.start(player)));
    on('game:next', inRoom(({ round }) => room.next(player, round)));
    on('game:again', inRoom(() => room.playAgain(player)));
    on('guess:pin', inRoom(({ round, pin }) => room.placePin(player, round, pin)));
    on('guess:lock', inRoom(({ round, pin }) => room.lock(player, round, pin)));

    socket.on('disconnect', () => {
      // Ignore the old socket if the player has already come back on a new one.
      if (!player || sockets.get(player.id) !== socket) return;
      sockets.delete(player.id);
      room.disconnect(player);
    });
  });

  return manager;
}
