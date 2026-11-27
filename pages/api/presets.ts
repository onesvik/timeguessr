import fs from "fs";
import path from "path";
import type { NextApiRequest, NextApiResponse } from "next";
import { requireHost } from "@/server/auth";
import { PRESETS_DIR, SLUG_RE } from "@/server/media";

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") return res.status(405).end();
  if (!requireHost(req, res)) return;
  if (!fs.existsSync(PRESETS_DIR)) return res.json([]);

  const packs = fs
    .readdirSync(PRESETS_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory() && SLUG_RE.test(d.name))
    .flatMap((d) => {
      try {
        const meta = JSON.parse(fs.readFileSync(path.join(PRESETS_DIR, d.name, "metadata.json"), "utf-8"));
        return [{ slug: d.name, name: String(meta.name || d.name), count: meta.items?.length ?? 0 }];
      } catch {
        return [];
      }
    });

  res.json(packs);
}
