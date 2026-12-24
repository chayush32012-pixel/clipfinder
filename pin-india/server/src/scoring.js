const EARTH_RADIUS_KM = 6371;
const toRad = (deg) => (deg * Math.PI) / 180;

export const MAX_BASE = 5000;
export const MAX_BONUS = 500;
export const BONUS_RADIUS_KM = 200;

/** Distance added to the tie-breaker total when a player drops no pin. */
export const NO_PIN_DISTANCE_KM = 3000;

export function haversineKm(a, b) {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function basePoints(distanceKm) {
  if (distanceKm <= 10) return MAX_BASE;
  return Math.round(MAX_BASE * Math.exp(-(distanceKm - 10) / 400));
}

/** timeLeftFraction: 1 = locked instantly, 0 = timer ran out. */
export function speedBonus(distanceKm, timeLeftFraction) {
  if (distanceKm > BONUS_RADIUS_KM) return 0;
  const fraction = Math.min(1, Math.max(0, timeLeftFraction));
  return Math.round(MAX_BONUS * fraction);
}

export function scoreGuess(pin, place, timeLeftFraction) {
  if (!pin) return { distance: null, base: 0, bonus: 0, points: 0 };
  const distance = haversineKm(pin, place);
  const base = basePoints(distance);
  const bonus = speedBonus(distance, timeLeftFraction);
  return { distance: Math.round(distance * 10) / 10, base, bonus, points: base + bonus };
}

/** Highest score first; ties go to the lowest total distance. Equal on both = same rank. */
export function rankPlayers(players) {
  const sorted = [...players].sort(
    (a, b) => b.score - a.score || a.totalDistance - b.totalDistance,
  );
  let rank = 0;
  return sorted.map((player, i) => {
    const prev = sorted[i - 1];
    if (!prev || prev.score !== player.score || prev.totalDistance !== player.totalDistance) {
      rank = i + 1;
    }
    return { ...player, rank };
  });
}
