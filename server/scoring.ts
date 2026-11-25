export function haversineKm(
  lat1: number, lng1: number,
  lat2: number, lng2: number
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function scoreLocation(
  guessLat: number, guessLng: number,
  correctLat: number, correctLng: number
): number {
  const km = haversineKm(guessLat, guessLng, correctLat, correctLng);
  return Math.round(5000 * Math.exp(-Math.pow(Math.max(0, km - 0.02) / 150, 0.2)));
}

export function scoreYear(guessYear: number, correctYear: number): number {
  const diff = Math.abs(guessYear - correctYear);
  return Math.round(2500 * Math.max(0, 1 - diff / 10));
}

export function scoreMonth(guessMonth: number, correctMonth: number): number {
  const diff = Math.abs(guessMonth - correctMonth);
  if (diff === 0) return 500;
  if (diff === 1) return 250;
  return 0;
}

export function scoreTotal(
  guessLat: number, guessLng: number,
  guessYear: number, guessMonth: number,
  correctLat: number, correctLng: number,
  correctYear: number, correctMonth: number
): { location: number; year: number; month: number; total: number; distanceKm: number } {
  const distanceKm = haversineKm(guessLat, guessLng, correctLat, correctLng);
  const location = scoreLocation(guessLat, guessLng, correctLat, correctLng);
  const year = scoreYear(guessYear, correctYear);
  const month = scoreMonth(guessMonth, correctMonth);
  return { location, year, month, total: location + year + month, distanceKm };
}
