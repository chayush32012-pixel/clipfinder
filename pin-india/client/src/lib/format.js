export const formatPoints = (n) => Math.round(n).toLocaleString('en-IN');

export function formatKm(km) {
  if (km === null || km === undefined) return 'No pin';
  return km < 10 ? `${km.toFixed(1)} km` : `${formatPoints(km)} km`;
}
