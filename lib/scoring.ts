export const MAX_LOCATION = 5000;
export const MAX_YEAR = 2500;
export const MAX_MONTH = 500;
export const MAX_ROUND = MAX_LOCATION + MAX_YEAR + MAX_MONTH;

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function scoreLocation(km: number): number {
  return Math.round(MAX_LOCATION * Math.exp(-Math.pow(Math.max(0, km - 0.02) / 150, 0.2)));
}

export function scoreYear(guess: number, correct: number): number {
  const diff = Math.abs(guess - correct);
  return Math.round(MAX_YEAR * Math.max(0, 1 - diff / 10));
}

export function scoreMonth(guess: number, correct: number): number {
  // December and January are one month apart.
  const raw = Math.abs(guess - correct) % 12;
  const diff = Math.min(raw, 12 - raw);
  if (diff === 0) return MAX_MONTH;
  if (diff === 1) return MAX_MONTH / 2;
  return 0;
}
