import fs from "fs";
import os from "os";
import path from "path";
import { randomUUID } from "crypto";
import formidable from "formidable";
import type { NextApiRequest, NextApiResponse } from "next";
import type { MediaItem } from "@/lib/protocol";
import { requireHost } from "@/server/auth";
import { cleanImage, mediaKind, publicUrl, readPhotoFacts, UPLOADS_DIR } from "@/server/media";

export const config = { api: { bodyParser: false } };

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") return res.status(405).end();
  if (!requireHost(req, res)) return;

  const form = formidable({ uploadDir: os.tmpdir(), maxFileSize: 300 * 1024 * 1024, multiples: true });
  let files: formidable.File[];
  try {
    const [, parsed] = await form.parse(req);
    files = parsed.file ?? [];
  } catch (err) {
    return res.status(400).json({ error: err instanceof Error ? err.message : "Opplasting feilet" });
  }

  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  const items: MediaItem[] = [];
  const skipped: string[] = [];

  for (const file of files) {
    const label = file.originalFilename || "upload";
    const kind = mediaKind(label);
    try {
      if (kind === "image") {
        const original = await fs.promises.readFile(file.filepath);
        const facts = await readPhotoFacts(original);
        const { buffer, ext } = await cleanImage(original, label);
        const dest = path.join(UPLOADS_DIR, randomUUID() + ext);
        await fs.promises.writeFile(dest, buffer);
        items.push({ id: randomUUID(), url: publicUrl(dest), label, type: "image", ...facts });
      } else if (kind === "video") {
        const dest = path.join(UPLOADS_DIR, randomUUID() + path.extname(label).toLowerCase());
        await fs.promises.copyFile(file.filepath, dest);
        items.push({ id: randomUUID(), url: publicUrl(dest), label, type: "video", lat: null, lng: null, year: null, month: null });
      } else {
        skipped.push(label);
      }
    } catch (err) {
      console.error("[upload]", err);
      skipped.push(label);
    } finally {
      fs.promises.unlink(file.filepath).catch(() => {});
    }
  }

  res.json({ items, skipped });
}
