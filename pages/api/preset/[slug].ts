import fs from "fs";
import path from "path";
import type { NextApiRequest, NextApiResponse } from "next";
import type { MediaItem } from "@/lib/protocol";
import { requireHost } from "@/server/auth";
import { mediaKind, PRESETS_DIR, publicUrl, SLUG_RE } from "@/server/media";

interface PackItem {
  filename: string;
  label?: string;
  year: number | null;
  month: number | null;
  lat: number | null;
  lng: number | null;
}

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") return res.status(405).end();
  if (!requireHost(req, res)) return;

  const slug = String(req.query.slug);
  if (!SLUG_RE.test(slug)) return res.status(400).json({ error: "Ugyldig pakke" });
  const packDir = path.join(PRESETS_DIR, slug);
  const metaPath = path.join(packDir, "metadata.json");
  if (!fs.existsSync(metaPath)) return res.status(404).json({ error: "Fant ikke pakken" });

  const meta = JSON.parse(fs.readFileSync(metaPath, "utf-8")) as { name?: string; items?: PackItem[] };
  const items: MediaItem[] = (meta.items ?? []).flatMap((item) => {
    const file = path.join(packDir, path.basename(item.filename));
    const kind = mediaKind(file);
    if (!kind || !fs.existsSync(file)) return [];
    return [{
      id: `${slug}/${item.filename}`,
      url: publicUrl(file),
      label: item.label ?? item.filename,
      type: kind,
      lat: item.lat ?? null,
      lng: item.lng ?? null,
      year: item.year ?? null,
      month: item.month ?? null,
    }];
  });

  res.json({ name: meta.name || slug, items });
}
