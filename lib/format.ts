export const points = (n: number) => n.toLocaleString("nb-NO");

export function distance(km: number | null): string {
  if (km === null) return "Ingen pin";
  if (km < 1) return "Perfekt!";
  return `${km < 10 ? km.toFixed(1).replace(".", ",") : points(Math.round(km))} km unna`;
}
