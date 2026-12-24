import { randomInt } from 'node:crypto';
import { DEFAULT_TIMING, MAX_ROOMS } from './config.js';
import { GameError, Room } from './Room.js';

// No 0/O, 1/I/L: codes are easy to read out loud.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export class RoomManager {
  constructor({ timing = {}, send }) {
    this.timing = { ...DEFAULT_TIMING, ...timing };
    this.send = send;
    this.rooms = new Map();
  }

  create({ solo }) {
    if (this.rooms.size >= MAX_ROOMS) {
      throw new GameError('BUSY', 'The server is full. Please try again soon.');
    }
    let code;
    do {
      code = Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('');
    } while (this.rooms.has(code));
    const room = new Room({
      code,
      solo: Boolean(solo),
      timing: this.timing,
      send: this.send,
      onEmpty: (r) => this.rooms.delete(r.code),
    });
    this.rooms.set(code, room);
    return room;
  }

  get(code) {
    const room = this.rooms.get(String(code ?? '').trim().toUpperCase());
    if (!room) throw new GameError('NO_ROOM', 'No room with that code. Check it and try again.');
    return room;
  }

  destroyAll() {
    for (const room of [...this.rooms.values()]) room.destroy();
  }
}
