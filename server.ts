import fs from "fs";
import os from "os";
import path from "path";
import { createServer, type IncomingMessage, type ServerResponse } from "http";
import next from "next";
import QRCode from "qrcode";
import { Server } from "socket.io";
import { attachGame, getRoom } from "./server/game";
import { CONTENT_TYPES, cleanedFile, mediaKind, resolvePublicUrl } from "./server/media";

const dev = process.env.NODE_ENV !== "production";
const port = Number(process.env.PORT) || 3000;
const app = next({ dev });
const handle = app.getRequestHandler();

function lanAddresses(): string[] {
  return Object.values(os.networkInterfaces())
    .flat()
    .filter((n) => n && n.family === "IPv4" && !n.internal)
    .map((n) => n!.address);
}

/** Streams a file with Range support; iPhones won't play video without it. */
function sendFile(req: IncomingMessage, res: ServerResponse, file: string) {
  const { size } = fs.statSync(file);
  const type = CONTENT_TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream";
  res.setHeader("Content-Type", type);
  res.setHeader("Accept-Ranges", "bytes");
  res.setHeader("Cache-Control", "private, max-age=3600");

  const match = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
  if (match && (match[1] || match[2])) {
    const start = match[1] ? Number(match[1]) : size - Number(match[2]);
    const end = match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
    if (start < 0 || start > end || start >= size) {
      res.writeHead(416, { "Content-Range": `bytes */${size}` });
      return res.end();
    }
    res.writeHead(206, { "Content-Range": `bytes ${start}-${end}/${size}`, "Content-Length": end - start + 1 });
    if (req.method === "HEAD") return res.end();
    return fs.createReadStream(file, { start, end }).pipe(res);
  }

  res.writeHead(200, { "Content-Length": size });
  if (req.method === "HEAD") return res.end();
  fs.createReadStream(file).pipe(res);
}

function notFound(res: ServerResponse) {
  res.writeHead(404);
  res.end();
}

/**
 * /m/<room>/<round>: the photo or video for a round, under a URL that gives nothing away.
 * Only rounds that have started can be fetched, so nobody peeks ahead.
 */
async function sendRoundMedia(req: IncomingMessage, res: ServerResponse, code: string, index: number) {
  const room = getRoom(code);
  const item = room?.media[index];
  if (!room || !item || room.status === "lobby" || index > room.round) return notFound(res);
  const file = resolvePublicUrl(item.url);
  if (!file || !fs.existsSync(file)) return notFound(res);

  if (mediaKind(file) === "video" || path.extname(file).toLowerCase() === ".gif") return sendFile(req, res, file);

  const { buffer, ext } = await cleanedFile(file);
  res.writeHead(200, {
    "Content-Type": CONTENT_TYPES[ext] ?? "image/jpeg",
    "Content-Length": buffer.length,
    "Cache-Control": "private, max-age=3600",
  });
  res.end(req.method === "HEAD" ? undefined : buffer);
}

app.prepare().then(() => {
  const httpServer = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    const roundMedia = /^\/m\/([A-Z0-9]+)\/(\d+)$/.exec(url.pathname);

    if (roundMedia) {
      sendRoundMedia(req, res, roundMedia[1], Number(roundMedia[2])).catch((err) => {
        console.error("[media]", err);
        if (!res.headersSent) res.writeHead(500);
        res.end();
      });
      return;
    }

    // Next only serves files that were in public/ at build time; uploads arrive later.
    if (url.pathname.startsWith("/uploads/") || url.pathname.startsWith("/presets/")) {
      const file = resolvePublicUrl(url.pathname);
      if (!file || !fs.existsSync(file) || !fs.statSync(file).isFile()) return notFound(res);
      return sendFile(req, res, file);
    }

    handle(req, res);
  });

  // Short pings so a phone that went to sleep is noticed, and re-joins, within seconds.
  const io = new Server(httpServer, { pingInterval: 10_000, pingTimeout: 8_000 });
  attachGame(io);

  httpServer.listen(port, "0.0.0.0", async () => {
    console.log(`> Host: http://localhost:${port}/admin`);
    const ips = lanAddresses();
    if (ips.length === 0) {
      console.log("> No network found. Players need to be on the same WiFi as this machine.");
      return;
    }
    console.log("> Players join at:");
    ips.forEach((ip) => console.log(`    http://${ip}:${port}`));
    console.log(await QRCode.toString(`http://${ips[0]}:${port}`, { type: "terminal", small: true }));
  });
});
