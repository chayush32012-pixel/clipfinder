import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { LIMITS } from '../src/config.js';
import { PLACES, pickPlaces } from '../src/places.js';
import { haversineKm } from '../src/scoring.js';

const { features } = JSON.parse(
  readFileSync(new URL('../../client/public/geo/india-states.json', import.meta.url), 'utf8'),
);
const polygons = (g) => (g.type === 'MultiPolygon' ? g.coordinates : [g.coordinates]);

function inside(rings, x, y) {
  let hit = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
    }
  }
  return hit;
}

test('at least 150 complete, unique places', () => {
  assert.ok(PLACES.length >= 150);
  assert.equal(new Set(PLACES.map((p) => p.name)).size, PLACES.length);
  for (const p of PLACES) {
    assert.ok(p.name && p.state && p.category && p.fact, p.name);
    assert.ok(Number.isFinite(p.lat) && Number.isFinite(p.lng), p.name);
    assert.ok(['easy', 'medium', 'hard'].includes(p.difficulty), p.name);
  }
});

test('all 36 states and union territories are covered', () => {
  const have = new Set(PLACES.map((p) => p.state));
  assert.equal(features.length, 36);
  for (const f of features) assert.ok(have.has(f.properties.name), f.properties.name);
});

test('every place lies in its own state on the map (8 km tolerance: the outline is simplified)', () => {
  for (const p of PLACES) {
    const state = features.find((f) => f.properties.name === p.state);
    assert.ok(state, `${p.name}: unknown state ${p.state}`);
    const polys = polygons(state.geometry);
    if (polys.some((rings) => inside(rings, p.lng, p.lat))) continue;
    const nearest = Math.min(
      ...polys.flat(2).map(([lng, lat]) => haversineKm(p, { lat, lng })),
    );
    assert.ok(nearest < 8, `${p.name} is ${nearest.toFixed(1)} km outside ${p.state}`);
  }
});

test('picks never repeat, respect difficulty and avoid recent places', () => {
  const most = Math.max(...LIMITS.rounds);
  for (const difficulty of LIMITS.difficulties) {
    const first = pickPlaces(most, difficulty);
    const names = new Set(first.map((p) => p.name));
    assert.equal(names.size, most);
    if (difficulty !== 'mixed') assert.ok(first.every((p) => p.difficulty === difficulty));
    assert.ok(pickPlaces(most, difficulty, names).every((p) => !names.has(p.name)));
  }
});
