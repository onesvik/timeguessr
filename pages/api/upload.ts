import type { NextApiRequest, NextApiResponse } from "next";
import formidable from "formidable";
import fs from "fs";
import path from "path";
import { randomUUID } from "crypto";

export const config = {
  api: { bodyParser: false },
};

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") return res.status(405).end();

  // If ?preset=slug, save into public/presets/<slug>/ keeping original filename
  const presetSlug = typeof req.query.preset === "string" ? req.query.preset : null;

  const destDir = presetSlug
    ? path.join(process.cwd(), "public", "presets", presetSlug)
    : path.join(process.cwd(), "public", "uploads");

  if (!fs.existsSync(destDir)) fs.mkdirSync(destDir, { recursive: true });

  const form = formidable({
    uploadDir: destDir,
    keepExtensions: true,
    maxFileSize: 200 * 1024 * 1024,
    filename: () => randomUUID(),
  });

  form.parse(req, (err, _fields, files) => {
    if (err) return res.status(500).json({ error: err.message });

    const fileArray = Array.isArray(files.file) ? files.file : [files.file];
    const file = fileArray[0];
    if (!file) return res.status(400).json({ error: "No file uploaded" });

    const originalName = file.originalFilename || "upload";
    const ext = path.extname(originalName);

    let finalName: string;
    let finalPath: string;

    if (presetSlug) {
      // Keep original filename in preset folders (user controls naming)
      finalName = originalName;
      finalPath = path.join(destDir, finalName);
      // If a file with this name already exists, overwrite it
      if (fs.existsSync(finalPath)) fs.unlinkSync(finalPath);
    } else {
      finalName = `${randomUUID()}${ext}`;
      finalPath = path.join(destDir, finalName);
    }

    fs.renameSync(file.filepath, finalPath);

    const url = presetSlug
      ? `/presets/${presetSlug}/${finalName}`
      : `/uploads/${finalName}`;

    res.json({ id: finalName, filename: originalName, url });
  });
}
