import assert from 'node:assert/strict';
import { test } from 'node:test';
import { basePoints, haversineKm, rankPlayers, scoreGuess, speedBonus } from '../src/scoring.js';

const delhi = { lat: 28.6139, lng: 77.209 };
const mumbai = { lat: 19.076, lng: 72.8777 };

test('haversine: Delhi to Mumbai is about 1148 km', () => {
  assert.ok(Math.abs(haversineKm(delhi, mumbai) - 1148) < 3);
  assert.equal(haversineKm(delhi, delhi), 0);
});

test('base points follow the formula', () => {
  assert.equal(basePoints(0), 5000);
  assert.equal(basePoints(10), 5000);
  assert.equal(basePoints(410), Math.round(5000 * Math.exp(-1)));
  assert.equal(basePoints(210), Math.round(5000 * Math.exp(-0.5)));
});

test('speed bonus scales with time left and stops after 200 km', () => {
  assert.equal(speedBonus(50, 1), 500);
  assert.equal(speedBonus(200, 0.5), 250);
  assert.equal(speedBonus(200.1, 1), 0);
  assert.equal(speedBonus(5, 0), 0);
  assert.equal(speedBonus(5, 7), 500);
});

test('no pin scores zero', () => {
  assert.deepEqual(scoreGuess(null, delhi, 1), { distance: null, base: 0, bonus: 0, points: 0 });
});

test('ties go to the lowest total distance', () => {
  const ranked = rankPlayers([
    { id: 'a', score: 900, totalDistance: 50 },
    { id: 'b', score: 900, totalDistance: 20 },
    { id: 'c', score: 1000, totalDistance: 900 },
    { id: 'd', score: 900, totalDistance: 50 },
  ]);
  assert.deepEqual(ranked.map((p) => [p.id, p.rank]), [['c', 1], ['b', 2], ['a', 3], ['d', 3]]);
});
