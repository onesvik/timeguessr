import fs from "fs";
import path from "path";
import sharp from "sharp";
import exifr from "exifr";
import heicConvert from "heic-convert";

export const PUBLIC_DIR = path.join(process.cwd(), "public");
export const UPLOADS_DIR = path.join(PUBLIC_DIR, "uploads");
export const PRESETS_DIR = path.join(PUBLIC_DIR, "presets");

const IMAGE_EXTS = new Set([".jpg", ".jpeg", ".png", ".gif", ".webp", ".avif", ".heic", ".heif"]);
const VIDEO_EXTS = new Set([".mp4", ".mov", ".webm", ".m4v"]);

export const CONTENT_TYPES: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
};

export function mediaKind(filename: string): "image" | "video" | null {
  const ext = path.extname(filename).toLowerCase();
  if (IMAGE_EXTS.has(ext)) return "image";
  if (VIDEO_EXTS.has(ext)) return "video";
  return null;
}

export const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/æ/g, "ae").replace(/ø/g, "o")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 60);
}

/** Maps a public URL like /uploads/x.jpg to a file path, or null if it points outside uploads/presets. */
export function resolvePublicUrl(url: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(url.split("?")[0]);
  } catch {
    return null;
  }
  if (!decoded.startsWith("/uploads/") && !decoded.startsWith("/presets/")) return null;
  const file = path.resolve(PUBLIC_DIR, "." + decoded);
  const inside = [UPLOADS_DIR, PRESETS_DIR].some((dir) => file.startsWith(dir + path.sep));
  return inside ? file : null;
}

export function publicUrl(file: string): string {
  return "/" + path.relative(PUBLIC_DIR, file).split(path.sep).map(encodeURIComponent).join("/");
}

export interface PhotoFacts {
  lat: number | null;
  lng: number | null;
  year: number | null;
  month: number | null;
}

/** Reads GPS and capture date from photo EXIF, so the host doesn't have to set them by hand. */
export async function readPhotoFacts(buf: Buffer): Promise<PhotoFacts> {
  const facts: PhotoFacts = { lat: null, lng: null, year: null, month: null };
  try {
    const exif = await exifr.parse(buf, { gps: true, exif: true, tiff: true });
    if (!exif) return facts;
    if (typeof exif.latitude === "number" && typeof exif.longitude === "number") {
      facts.lat = exif.latitude;
      facts.lng = exif.longitude;
    }
    const date: unknown = exif.DateTimeOriginal ?? exif.CreateDate ?? exif.DateTime;
    if (date instanceof Date && !isNaN(date.getTime())) {
      facts.year = date.getFullYear();
      facts.month = date.getMonth() + 1;
    }
  } catch {
    // No EXIF or an unreadable format: the host fills in the answers.
  }
  return facts;
}

/**
 * Re-encodes a photo so players can't read the answer from it: EXIF (GPS, date) is dropped,
 * HEIC becomes JPEG so every browser can show it, and large photos are scaled down for WiFi.
 */
export async function cleanImage(buf: Buffer, filename: string): Promise<{ buffer: Buffer; ext: string }> {
  let ext = path.extname(filename).toLowerCase();
  if (ext === ".gif") return { buffer: buf, ext };

  let input = buf;
  if (ext === ".heic" || ext === ".heif") {
    input = Buffer.from(await heicConvert({ buffer: buf, format: "JPEG", quality: 0.9 }));
    ext = ".jpg";
  }

  // sharp drops all metadata unless asked to keep it.
  const pipeline = sharp(input)
    .rotate()
    .resize({ width: 2560, height: 2560, fit: "inside", withoutEnlargement: true });

  if (ext === ".png") return { buffer: await pipeline.png().toBuffer(), ext };
  if (ext === ".webp") return { buffer: await pipeline.webp({ quality: 85 }).toBuffer(), ext };
  return { buffer: await pipeline.jpeg({ quality: 85, mozjpeg: true }).toBuffer(), ext: ".jpg" };
}

/** Older preset packs were saved before cleanImage existed; clean them when served, once. */
const cleanedCache = new Map<string, Promise<{ buffer: Buffer; ext: string }>>();

export function cleanedFile(file: string): Promise<{ buffer: Buffer; ext: string }> {
  const stat = fs.statSync(file);
  const key = `${file}:${stat.mtimeMs}`;
  let hit = cleanedCache.get(key);
  if (!hit) {
    hit = fs.promises.readFile(file).then((buf) => cleanImage(buf, file));
    hit.catch(() => cleanedCache.delete(key));
    cleanedCache.set(key, hit);
  }
  return hit;
}
