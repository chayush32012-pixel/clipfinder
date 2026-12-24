import { readFileSync } from 'node:fs';
import { randomInt } from 'node:crypto';

export const PLACES = JSON.parse(
  readFileSync(new URL('../data/places.json', import.meta.url), 'utf8'),
);

function shuffle(list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Picks `count` different places. Places in `recent` (names already seen in this
 * room's earlier games) are only used if there are not enough fresh ones.
 */
export function pickPlaces(count, difficulty, recent = new Set()) {
  const pool = shuffle(
    PLACES.filter((p) => difficulty === 'mixed' || p.difficulty === difficulty),
  );
  const fresh = pool.filter((p) => !recent.has(p.name));
  const seen = pool.filter((p) => recent.has(p.name));
  return [...fresh, ...seen].slice(0, count);
}
