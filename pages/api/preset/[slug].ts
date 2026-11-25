import type { NextApiRequest, NextApiResponse } from "next";
import fs from "fs";
import path from "path";

const IMAGE_EXTS = new Set([".jpg", ".jpeg", ".png", ".gif", ".webp", ".avif"]);
const VIDEO_EXTS = new Set([".mp4", ".mov", ".webm", ".mkv"]);

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") return res.status(405).end();

  const slug = req.query.slug as string;
  const packDir = path.join(process.cwd(), "public", "presets", slug);
  const metaPath = path.join(packDir, "metadata.json");

  if (!fs.existsSync(metaPath)) return res.status(404).json({ error: "Pack not found" });

  const meta = JSON.parse(fs.readFileSync(metaPath, "utf-8"));

  const items = (meta.items as Array<{
    filename: string;
    year: number | null;
    month: number | null;
    lat: number | null;
    lng: number | null;
  }>)
    .filter((item) => fs.existsSync(path.join(packDir, item.filename)))
    .map((item) => {
      const ext = path.extname(item.filename).toLowerCase();
      const type = VIDEO_EXTS.has(ext) ? "video" : IMAGE_EXTS.has(ext) ? "image" : "image";
      return {
        id: `${slug}__${item.filename}`,
        filename: item.filename,
        url: `/presets/${slug}/${item.filename}`,
        type,
        correctLat: item.lat ?? null,
        correctLng: item.lng ?? null,
        correctYear: item.year ?? null,
        correctMonth: item.month ?? null,
      };
    });

  res.json({ name: meta.name || slug, items });
}
