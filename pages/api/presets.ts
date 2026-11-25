import type { NextApiRequest, NextApiResponse } from "next";
import fs from "fs";
import path from "path";

const presetsDir = path.join(process.cwd(), "public", "presets");

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") return res.status(405).end();

  if (!fs.existsSync(presetsDir)) return res.json([]);

  const packs = fs
    .readdirSync(presetsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => {
      const metaPath = path.join(presetsDir, d.name, "metadata.json");
      if (!fs.existsSync(metaPath)) return null;
      const meta = JSON.parse(fs.readFileSync(metaPath, "utf-8"));
      return { slug: d.name, name: meta.name || d.name, count: meta.items?.length ?? 0 };
    })
    .filter(Boolean);

  res.json(packs);
}
