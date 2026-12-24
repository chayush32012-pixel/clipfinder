export const COLORS = [
  '#ff9933', '#ff5d73', '#ffd23f', '#a78bfa',
  '#4cc9f0', '#f78fd0', '#b5e550', '#ffffff',
];

export const LIMITS = {
  maxPlayers: 8,
  minPlayers: 2,
  rounds: [5, 10, 15],
  seconds: [10, 20, 30, 45],
  difficulties: ['easy', 'medium', 'hard', 'mixed'],
};

export const DEFAULT_SETTINGS = { rounds: 10, seconds: 20, difficulty: 'mixed' };

/** Durations in milliseconds. Tests override these to run quickly. */
export const DEFAULT_TIMING = {
  second: 1000, // length of one "second" of the round timer
  countdown: 3500, // "get ready" before round 1
  results: 12000, // reveal screen before the next round starts by itself
  pinGrace: 300, // lets a pin dropped at the last moment arrive over the network
  hostGraceLobby: 60000, // the host may switch apps to share the link
  hostGraceGame: 15000,
  lobbyDisconnect: 180000, // a disconnected lobby player loses the seat after this
  emptyRoom: 180000, // a room with nobody connected is deleted after this
};

export const MAX_ROOMS = 5000;
