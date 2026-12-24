import { Room } from '../server/src/Room.js';
import { attachGame } from '../server/src/sockets.js';

/** Runs the real game server code inside the browser of the room's host. */
export function startServer(onChange) {
  let connect;
  const manager = attachGame({ on: (_event, handler) => { connect = handler; } });
  return {
    manager,
    /** A stand-in for one Socket.IO connection. `deliver` gets what the server emits. */
    connection(deliver) {
      const handlers = {};
      let open = true;
      const close = () => {
        if (!open) return;
        open = false;
        handlers.disconnect?.();
        onChange();
      };
      connect({
        on: (event, fn) => { handlers[event] = fn; },
        emit: (event, data) => {
          if (!open) return;
          deliver(event, structuredClone(data));
          onChange();
        },
        disconnect: close,
      });
      return {
        close,
        call: (event, payload) => new Promise((resolve) => {
          if (!handlers[event]) resolve({ ok: false, code: 'ERROR', message: 'Unknown action.' });
          else handlers[event](payload, (reply) => resolve(structuredClone(reply)));
          onChange();
        }),
      };
    },
  };
}

const FIELDS = ['code', 'solo', 'hostId', 'settings', 'phase', 'queue', 'roundIndex',
  'startsAt', 'endsAt', 'reveal', 'podium'];

export function saveRoom(room) {
  return structuredClone({
    ...Object.fromEntries(FIELDS.map((f) => [f, room[f]])),
    recent: [...room.recent],
    players: [...room.players.values()].map(({ dropTimer, ...p }) => p),
    savedAt: Date.now(),
  });
}

/**
 * Continues a saved room in this browser. `shift` moves the saved times to this
 * device's clock and adds the pause, so nobody loses round time to the handover.
 */
export function restoreRoom(server, saved, shift) {
  const { manager } = server;
  const room = new Room({
    code: saved.code, solo: saved.solo, timing: manager.timing, send: manager.send,
    onEmpty: (r) => manager.rooms.delete(r.code),
  });
  for (const f of FIELDS) room[f] = saved[f];
  room.recent = new Set(saved.recent);
  if (room.startsAt) room.startsAt += shift;
  if (room.endsAt) room.endsAt += shift;
  for (const p of saved.players) {
    room.players.set(p.id, { ...p, lockedAt: p.lockedAt && p.lockedAt + shift, dropTimer: null });
  }
  manager.rooms.set(room.code, room);

  const wait = (time, extra = 0) => Math.max(0, time - Date.now()) + extra;
  if (room.phase === 'countdown') room.schedule(wait(room.startsAt), () => room.startRound());
  if (room.phase === 'round') room.schedule(wait(room.endsAt, manager.timing.pinGrace), () => room.endRound());
  if (room.phase === 'results') room.schedule(wait(room.endsAt), () => room.advance());
  return room;
}
