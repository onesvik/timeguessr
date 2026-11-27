import fs from "fs";
import path from "path";
import { randomUUID } from "crypto";
import type { NextApiRequest, NextApiResponse } from "next";
import type { MediaItem } from "@/lib/protocol";
import { requireHost } from "@/server/auth";
import { PRESETS_DIR, resolvePublicUrl, slugify } from "@/server/media";

/** Saves the host's current media list as a reusable pack, copying files into the pack folder. */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") return res.status(405).end();
  if (!requireHost(req, res)) return;

  const { name, items } = req.body as { name?: unknown; items?: MediaItem[] };
  const title = typeof name === "string" ? name.trim().slice(0, 80) : "";
  const slug = slugify(title);
  if (!slug || !Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: "Pakken trenger et navn og minst ett bilde" });
  }

  const packDir = path.join(PRESETS_DIR, slug);
  await fs.promises.mkdir(packDir, { recursive: true });

  const saved = [];
  for (const item of items) {
    const src = typeof item.url === "string" ? resolvePublicUrl(item.url) : null;
    if (!src || !fs.existsSync(src)) continue;
    let filename = path.basename(src);
    if (path.dirname(src) !== packDir) {
      // Opaque names, so a filename like "anne-paris-2019.jpg" can't hint at the answer.
      filename = randomUUID() + path.extname(src).toLowerCase();
      await fs.promises.copyFile(src, path.join(packDir, filename));
    }
    saved.push({
      filename,
      label: typeof item.label === "string" ? item.label : filename,
      year: item.year ?? null,
      month: item.month ?? null,
      lat: item.lat ?? null,
      lng: item.lng ?? null,
    });
  }

  await fs.promises.writeFile(path.join(packDir, "metadata.json"), JSON.stringify({ name: title, items: saved }, null, 2));
  res.json({ ok: true, slug, count: saved.length });
}
