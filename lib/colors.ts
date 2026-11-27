const PALETTE = [
  "#f97316", "#22d3ee", "#a78bfa", "#f43f5e", "#facc15",
  "#34d399", "#60a5fa", "#e879f9", "#fb923c", "#4ade80",
];

/** Same colour for a player on every screen, from their id. */
export function playerColor(id: string): string {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
