/** Browser versions of the two node:crypto functions the game server uses. */
export function randomInt(max) {
  return crypto.getRandomValues(new Uint32Array(1))[0] % max;
}
export function randomUUID() {
  return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
}
