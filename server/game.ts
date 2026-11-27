import crypto from "crypto";
import type { Server, Socket } from "socket.io";
import {
  COUNTDOWN_MS,
  NAME_MAX,
  type Ack,
  type FinalRow,
  type Guess,
  type MediaItem,
  type Reveal,
  type RoomState,
  type RoomStatus,
  type RoundScore,
} from "../lib/protocol";
import { haversineKm, scoreLocation, scoreMonth, scoreYear } from "../lib/scoring";
import { pinOk } from "./auth";
import { resolvePublicUrl } from "./media";

/** How long a room survives without its host before it is closed. */
const HOST_GRACE_MS = 15 * 60_000;
/** A player who leaves the lobby and doesn't come back is dropped after this. */
const LOBBY_GRACE_MS = 60_000;
/** Once everyone has answered, the round ends this soon. */
const ALL_IN_MS = 3000;
/** Slack for guesses sent in the last moment over slow WiFi. */
const LATE_GUESS_MS = 750;

interface Player {
  id: string;
  token: string;
  name: string;
  socketId: string | null;
  totalScore: number;
  rounds: (RoundScore | null)[];
  draft: Guess | null;
  dropTimer: NodeJS.Timeout | null;
}

interface Room {
  code: string;
  hostToken: string;
  hostSocketId: string | null;
  hostGoneTimer: NodeJS.Timeout | null;
  players: Map<string, Player>;
  media: MediaItem[];
  status: RoomStatus;
  round: number;
  guesses: Map<string, Guess>;
  timerSeconds: number;
  startsAt: number | null;
  endsAt: number | null;
  roundTimer: NodeJS.Timeout | null;
  reveal: Reveal | null;
}

type SocketData = { code?: string; role?: "host" | "player"; playerId?: string };

const rooms = new Map<string, Room>();

export function getRoom(code: string): Room | undefined {
  return rooms.get(code.toUpperCase());
}

// No 0/O or 1/I so the code is easy to read off a TV.
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function newCode(): string {
  for (;;) {
    let code = "";
    for (let i = 0; i < 4; i++) code += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
    if (!rooms.has(code)) return code;
  }
}

function isNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function cleanGuess(raw: unknown): Guess | null {
  if (!raw || typeof raw !== "object") return null;
  const g = raw as Record<string, unknown>;
  if (!isNum(g.year) || !isNum(g.month) || g.month < 1 || g.month > 12) return null;
  const hasPin = isNum(g.lat) && isNum(g.lng) && Math.abs(g.lat) <= 90;
  let lng = hasPin ? (g.lng as number) : null;
  // Leaflet lets the map wrap past the date line; fold the longitude back into -180..180.
  if (lng !== null && Math.abs(lng) > 180) lng = ((((lng + 180) % 360) + 360) % 360) - 180;
  return {
    lat: hasPin ? (g.lat as number) : null,
    lng,
    year: Math.round(g.year),
    month: Math.round(g.month),
  };
}

function cleanMedia(raw: unknown): MediaItem[] | null {
  if (!Array.isArray(raw)) return null;
  const out: MediaItem[] = [];
  for (const m of raw.slice(0, 200)) {
    if (!m || typeof m !== "object") return null;
    const r = m as Record<string, unknown>;
    if (typeof r.id !== "string" || typeof r.url !== "string" || !resolvePublicUrl(r.url)) return null;
    out.push({
      id: r.id,
      url: r.url,
      label: typeof r.label === "string" ? r.label.slice(0, 200) : "",
      type: r.type === "video" ? "video" : "image",
      lat: isNum(r.lat) ? r.lat : null,
      lng: isNum(r.lng) ? r.lng : null,
      year: isNum(r.year) ? Math.round(r.year) : null,
      month: isNum(r.month) && r.month >= 1 && r.month <= 12 ? Math.round(r.month) : null,
    });
  }
  return out;
}

function yearRange(media: MediaItem[]): [number, number] {
  const now = new Date().getFullYear();
  const years = media.map((m) => m.year).filter(isNum);
  if (years.length === 0) return [1990, now];
  const lo = Math.floor((Math.min(...years) - 10) / 10) * 10;
  return [lo, Math.max(now, ...years)];
}

function ranking(room: Room): Player[] {
  return [...room.players.values()].sort((a, b) => b.totalScore - a.totalScore);
}

function buildState(room: Room, data: SocketData): RoomState {
  const isHost = data.role === "host";
  const me = data.playerId ? room.players.get(data.playerId) : undefined;
  const inGame = room.status === "round_active" || room.status === "round_results";
  const item = inGame ? room.media[room.round] : undefined;

  let final: FinalRow[] | null = null;
  if (room.status === "finished") {
    final = ranking(room).map((p) => ({
      playerId: p.id,
      name: p.name,
      connected: p.socketId !== null,
      totalScore: p.totalScore,
      rounds: room.media.map((_, i) => p.rounds[i]?.total ?? null),
    }));
  }

  return {
    code: room.code,
    status: room.status,
    round: room.round,
    totalRounds: room.media.length,
    timerSeconds: room.timerSeconds,
    startsAt: room.startsAt,
    endsAt: room.endsAt,
    serverNow: Date.now(),
    // The id in the query keeps the browser from showing a cached photo after the host changes media.
    media: item ? { url: `/m/${room.code}/${room.round}?v=${encodeURIComponent(item.id)}`, type: item.type } : null,
    yearRange: yearRange(room.media),
    players: [...room.players.values()].map((p) => ({
      id: p.id,
      name: p.name,
      connected: p.socketId !== null,
      totalScore: p.totalScore,
      hasGuessed: room.status === "round_active" && room.guesses.has(p.id),
    })),
    you: me ? { id: me.id, name: me.name, guess: room.guesses.get(me.id) ?? null } : null,
    reveal: room.status === "round_results" ? room.reveal : null,
    final,
    host: isHost ? { media: room.media } : null,
  };
}

type Handler = (payload: Record<string, unknown>, reply: Ack<Record<string, unknown>>) => void;

function obj(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" ? (v as Record<string, unknown>) : {};
}

export function attachGame(io: Server) {
  function broadcast(room: Room) {
    const ids = io.sockets.adapter.rooms.get(room.code);
    if (!ids) return;
    for (const id of ids) {
      const s = io.sockets.sockets.get(id);
      if (s) s.emit("state", buildState(room, s.data as SocketData));
    }
  }

  function closeRoom(room: Room) {
    if (room.roundTimer) clearTimeout(room.roundTimer);
    if (room.hostGoneTimer) clearTimeout(room.hostGoneTimer);
    for (const p of room.players.values()) if (p.dropTimer) clearTimeout(p.dropTimer);
    io.to(room.code).emit("room-closed");
    io.in(room.code).socketsLeave(room.code);
    rooms.delete(room.code);
  }

  function scheduleEnd(room: Room, at: number) {
    if (room.roundTimer) clearTimeout(room.roundTimer);
    room.roundTimer = setTimeout(() => {
      if (room.status === "round_active") endRound(room);
    }, Math.max(0, at - Date.now()));
  }

  function startRound(room: Room, index: number) {
    room.round = index;
    room.status = "round_active";
    room.guesses.clear();
    for (const p of room.players.values()) p.draft = null;
    room.reveal = null;
    room.startsAt = Date.now() + COUNTDOWN_MS;
    room.endsAt = room.timerSeconds > 0 ? room.startsAt + room.timerSeconds * 1000 : null;
    if (room.roundTimer) clearTimeout(room.roundTimer);
    room.roundTimer = null;
    if (room.endsAt) scheduleEnd(room, room.endsAt + LATE_GUESS_MS);
    broadcast(room);
  }

  /** Ends the round early once every connected player has answered. */
  function checkAllIn(room: Room) {
    if (room.status !== "round_active" || room.guesses.size === 0) return;
    const online = [...room.players.values()].filter((p) => p.socketId !== null);
    if (!online.every((p) => room.guesses.has(p.id))) return;
    const soon = Math.max(Date.now(), room.startsAt ?? 0) + ALL_IN_MS;
    if (room.endsAt === null || soon < room.endsAt) {
      room.endsAt = soon;
      scheduleEnd(room, soon);
      broadcast(room);
    }
  }

  function endRound(room: Room) {
    if (room.roundTimer) clearTimeout(room.roundTimer);
    room.roundTimer = null;
    const item = room.media[room.round];
    const before = new Map(ranking(room).map((p, i) => [p.id, i + 1]));

    for (const p of room.players.values()) {
      // A pin placed but not sent still counts when time runs out.
      const guess = room.guesses.get(p.id) ?? p.draft;
      const score: RoundScore = { round: room.round, guess, distanceKm: null, location: 0, year: 0, month: 0, total: 0 };
      if (guess) {
        if (guess.lat !== null && guess.lng !== null && item.lat !== null && item.lng !== null) {
          const km = haversineKm(guess.lat, guess.lng, item.lat, item.lng);
          score.distanceKm = Math.round(km * 10) / 10;
          score.location = scoreLocation(km);
        }
        if (item.year !== null) score.year = scoreYear(guess.year, item.year);
        if (item.month !== null) score.month = scoreMonth(guess.month, item.month);
      }
      score.total = score.location + score.year + score.month;
      p.rounds[room.round] = score;
      p.totalScore += score.total;
    }

    room.reveal = {
      correct: { lat: item.lat, lng: item.lng, year: item.year, month: item.month },
      rows: ranking(room).map((p) => ({
        playerId: p.id,
        name: p.name,
        connected: p.socketId !== null,
        totalScore: p.totalScore,
        prevRank: room.round > 0 ? (before.get(p.id) ?? null) : null,
        score: p.rounds[room.round] as RoundScore,
      })),
      isLastRound: room.round + 1 >= room.media.length,
    };
    room.status = "round_results";
    broadcast(room);
  }

  function resetToLobby(room: Room) {
    if (room.roundTimer) clearTimeout(room.roundTimer);
    room.roundTimer = null;
    room.status = "lobby";
    room.round = -1;
    room.guesses.clear();
    room.reveal = null;
    room.startsAt = room.endsAt = null;
    for (const p of room.players.values()) {
      p.totalScore = 0;
      p.rounds = [];
      p.draft = null;
    }
  }

  function hostRoom(socket: Socket): Room | undefined {
    const data = socket.data as SocketData;
    if (data.role !== "host" || !data.code) return;
    const room = rooms.get(data.code);
    return room && room.hostSocketId === socket.id ? room : undefined;
  }

  function playerOf(socket: Socket): { room: Room; player: Player } | undefined {
    const data = socket.data as SocketData;
    if (data.role !== "player" || !data.code || !data.playerId) return;
    const room = rooms.get(data.code);
    const player = room?.players.get(data.playerId);
    return room && player && player.socketId === socket.id ? { room, player } : undefined;
  }

  function attachHost(socket: Socket, room: Room) {
    if (room.hostGoneTimer) clearTimeout(room.hostGoneTimer);
    room.hostGoneTimer = null;
    room.hostSocketId = socket.id;
    socket.data = { code: room.code, role: "host" } satisfies SocketData;
    socket.join(room.code);
    broadcast(room);
  }

  io.on("connection", (socket) => {
    // A bad payload from one phone must never take the server down for everyone.
    const on = (event: string, fn: Handler) =>
      socket.on(event, (payload: unknown, cb: unknown) => {
        const reply = typeof cb === "function" ? (cb as Ack<Record<string, unknown>>) : () => {};
        try {
          fn(obj(payload), reply);
        } catch (err) {
          console.error(`[${event}]`, err);
          reply({ ok: false, error: "Noe gikk galt" });
        }
      });

    // ── Host ────────────────────────────────────────────────────────────────
    on("host:create", ({ pin }, cb) => {
      if (!pinOk(pin)) return cb({ ok: false, error: "Feil PIN" });
      const room: Room = {
        code: newCode(),
        hostToken: crypto.randomUUID(),
        hostSocketId: null,
        hostGoneTimer: null,
        players: new Map(),
        media: [],
        status: "lobby",
        round: -1,
        guesses: new Map(),
        timerSeconds: 60,
        startsAt: null,
        endsAt: null,
        roundTimer: null,
        reveal: null,
      };
      rooms.set(room.code, room);
      cb({ ok: true, code: room.code, hostToken: room.hostToken });
      attachHost(socket, room);
    });

    on("host:resume", ({ code, hostToken }, cb) => {
      const room = typeof code === "string" ? getRoom(code) : undefined;
      if (!room || room.hostToken !== hostToken) return cb({ ok: false, error: "Rommet finnes ikke lenger" });
      cb({ ok: true, media: room.media });
      attachHost(socket, room);
    });

    on("host:media", ({ media }) => {
      const room = hostRoom(socket);
      const clean = cleanMedia(media);
      if (!room || !clean || room.status !== "lobby") return;
      room.media = clean;
      broadcast(room);
    });

    on("host:timer", ({ seconds }) => {
      const room = hostRoom(socket);
      if (!room || room.status !== "lobby" || !isNum(seconds)) return;
      room.timerSeconds = Math.max(0, Math.min(600, Math.round(seconds)));
      broadcast(room);
    });

    on("host:kick", ({ playerId }) => {
      const room = hostRoom(socket);
      const player = typeof playerId === "string" ? room?.players.get(playerId) : undefined;
      if (!room || !player) return;
      if (player.dropTimer) clearTimeout(player.dropTimer);
      room.players.delete(player.id);
      room.guesses.delete(player.id);
      if (player.socketId) {
        const s = io.sockets.sockets.get(player.socketId);
        s?.emit("kicked");
        s?.leave(room.code);
      }
      checkAllIn(room);
      broadcast(room);
    });

    on("host:start", () => {
      const room = hostRoom(socket);
      if (!room || room.status !== "lobby" || room.media.length === 0) return;
      startRound(room, 0);
    });

    on("host:end-round", () => {
      const room = hostRoom(socket);
      if (room?.status === "round_active") endRound(room);
    });

    on("host:next", () => {
      const room = hostRoom(socket);
      if (!room || room.status !== "round_results") return;
      if (room.round + 1 >= room.media.length) {
        room.status = "finished";
        broadcast(room);
      } else {
        startRound(room, room.round + 1);
      }
    });

    on("host:restart", () => {
      const room = hostRoom(socket);
      if (!room) return;
      resetToLobby(room);
      broadcast(room);
    });

    on("host:close", () => {
      const room = hostRoom(socket);
      if (room) closeRoom(room);
    });

    // ── Player ──────────────────────────────────────────────────────────────
    on("player:join", ({ code, token, name }, cb) => {
      const room = typeof code === "string" ? getRoom(code) : undefined;
      if (!room) return cb({ ok: false, error: "Fant ikke rommet. Sjekk koden." });

      let player = typeof token === "string" ? [...room.players.values()].find((p) => p.token === token) : undefined;

      if (!player) {
        const clean = typeof name === "string" ? name.trim().replace(/\s+/g, " ").slice(0, NAME_MAX) : "";
        if (!clean) return cb({ ok: false, error: "Skriv inn navnet ditt" });
        if (room.status === "finished") return cb({ ok: false, error: "Spillet er ferdig. Vent til verten starter et nytt." });
        const taken = [...room.players.values()].some((p) => p.name.toLowerCase() === clean.toLowerCase());
        if (taken) return cb({ ok: false, error: "Navnet er tatt – velg et annet" });
        player = {
          id: crypto.randomBytes(6).toString("hex"),
          token: crypto.randomUUID(),
          name: clean,
          socketId: null,
          totalScore: 0,
          rounds: [],
          draft: null,
          dropTimer: null,
        };
        room.players.set(player.id, player);
      }

      // The same player opening a second tab takes over from the first.
      if (player.socketId && player.socketId !== socket.id) {
        io.sockets.sockets.get(player.socketId)?.leave(room.code);
      }
      if (player.dropTimer) clearTimeout(player.dropTimer);
      player.dropTimer = null;
      player.socketId = socket.id;
      socket.data = { code: room.code, role: "player", playerId: player.id } satisfies SocketData;
      socket.join(room.code);
      cb({ ok: true, token: player.token, playerId: player.id, name: player.name, code: room.code });
      broadcast(room);
    });

    on("player:leave", () => {
      const found = playerOf(socket);
      if (!found) return;
      const { room, player } = found;
      if (player.dropTimer) clearTimeout(player.dropTimer);
      socket.leave(room.code);
      socket.data = {};
      if (room.status === "lobby") room.players.delete(player.id);
      else player.socketId = null;
      checkAllIn(room);
      broadcast(room);
    });

    on("player:draft", (raw) => {
      const found = playerOf(socket);
      if (!found || found.room.status !== "round_active" || found.room.guesses.has(found.player.id)) return;
      found.player.draft = cleanGuess(raw);
    });

    on("player:guess", (raw, reply) => {
      const found = playerOf(socket);
      const guess = cleanGuess(raw);
      if (!found || !guess) return reply({ ok: false, error: "Ugyldig svar" });
      const { room, player } = found;
      if (room.status !== "round_active") return reply({ ok: false, error: "Runden er over" });
      if (Date.now() < (room.startsAt ?? 0)) return reply({ ok: false, error: "Runden har ikke startet" });
      if (!room.guesses.has(player.id)) room.guesses.set(player.id, guess);
      reply({ ok: true });
      broadcast(room);
      checkAllIn(room);
    });

    // Clients ask for a fresh state when a phone wakes up; no answer means the socket is dead.
    on("sync", (_payload, cb) => {
      const data = socket.data as SocketData;
      const room = data.code ? rooms.get(data.code) : undefined;
      if (room) socket.emit("state", buildState(room, data));
      cb({ ok: true });
    });

    socket.on("disconnect", () => {
      const data = socket.data as SocketData;
      const room = data.code ? rooms.get(data.code) : undefined;
      if (!room) return;

      if (data.role === "host" && room.hostSocketId === socket.id) {
        room.hostSocketId = null;
        room.hostGoneTimer = setTimeout(() => closeRoom(room), HOST_GRACE_MS);
        return;
      }

      const player = data.playerId ? room.players.get(data.playerId) : undefined;
      if (!player || player.socketId !== socket.id) return;
      player.socketId = null;
      if (room.status === "lobby") {
        player.dropTimer = setTimeout(() => {
          if (player.socketId === null && room.status === "lobby") {
            room.players.delete(player.id);
            broadcast(room);
          }
        }, LOBBY_GRACE_MS);
      }
      checkAllIn(room);
      broadcast(room);
    });
  });
}
