import type { NextApiRequest, NextApiResponse } from "next";
import fs from "fs";
import path from "path";

interface Item {
  filename: string;
  year: number | null;
  month: number | null;
  lat: number | null;
  lng: number | null;
}

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") return res.status(405).end();

  const { slug, name, items } = req.body as { slug: string; name: string; items: Item[] };

  if (!slug || !name || !Array.isArray(items)) {
    return res.status(400).json({ error: "Missing slug, name, or items" });
  }

  const packDir = path.join(process.cwd(), "public", "presets", slug);
  if (!fs.existsSync(packDir)) {
    return res.status(400).json({ error: "Preset folder not found — upload files first" });
  }

  const metadata = { name, items };
  fs.writeFileSync(path.join(packDir, "metadata.json"), JSON.stringify(metadata, null, 2));

  res.json({ ok: true });
}
