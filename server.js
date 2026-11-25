const { createServer } = require("http");
const { parse } = require("url");
const next = require("next");
const { Server } = require("socket.io");
const os = require("os");

const dev = process.env.NODE_ENV !== "production";
const app = next({ dev });
const handle = app.getRequestHandler();

// We import TS files via ts-node/register if available, otherwise require compiled JS.
// For simplicity use plain JS objects for game state here.

/** @type {Map<string, import('./server/gameState').Room>} */
const rooms = new Map();

// Timers for cleaning up disconnected players who don't reconnect
const reconnectTimers = new Map(); // "roomCode:playerName" → timer

function haversineKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function scoreLocation(guessLat, guessLng, correctLat, correctLng) {
  const km = haversineKm(guessLat, guessLng, correctLat, correctLng);
  return Math.round(5000 * Math.exp(-Math.pow(Math.max(0, km - 0.02) / 150, 0.2)));
}

function scoreYear(guessYear, correctYear) {
  const diff = Math.abs(guessYear - correctYear);
  return Math.round(2500 * Math.max(0, 1 - diff / 10));
}

function scoreMonth(guessMonth, correctMonth) {
  const diff = Math.abs(guessMonth - correctMonth);
  if (diff === 0) return 500;
  if (diff === 1) return 250;
  return 0;
}

function createRoom(adminSocketId, timerSeconds) {
  const code = Math.random().toString(36).substring(2, 8).toUpperCase();
  const room = {
    code,
    adminSocketId,
    players: new Map(), // socketId → {id, name, totalScore, roundScores}
    disconnectedPlayers: new Map(), // name → {id, name, totalScore, roundScores}
    media: [], // [{id, filename, url, type, correctLat, correctLng, correctYear, correctMonth}]
    currentRound: -1,
    status: "lobby", // lobby | round_active | round_results | finished
    guesses: new Map(), // socketId → {lat, lng, year, month}
    timerSeconds: timerSeconds || 0,
    timerEndsAt: null,
    timerHandle: null,
    lastRoundResultsPayload: null, // cached for reconnecting players
  };
  rooms.set(code, room);
  return room;
}

function getRoomByAdmin(socketId) {
  for (const room of rooms.values()) {
    if (room.adminSocketId === socketId) return room;
  }
}

function getRoomByPlayer(socketId) {
  for (const room of rooms.values()) {
    if (room.players.has(socketId)) return room;
  }
}

function getRoomBySocket(socketId) {
  return getRoomByAdmin(socketId) || getRoomByPlayer(socketId);
}

function playersArray(room) {
  return Array.from(room.players.values());
}

function computeRoundResults(room) {
  const roundIndex = room.currentRound;
  const media = room.media[roundIndex];
  const results = [];

  for (const [socketId, player] of room.players) {
    const guess = room.guesses.get(socketId);
    let locScore = 0, yearScore = 0, monthScore = 0, distKm = 0;
    let guessLat = null, guessLng = null, guessYear = null, guessMonth = null;

    if (guess && media.correctLat != null && media.correctLng != null) {
      locScore = scoreLocation(guess.lat, guess.lng, media.correctLat, media.correctLng);
      distKm = haversineKm(guess.lat, guess.lng, media.correctLat, media.correctLng);
      guessLat = guess.lat;
      guessLng = guess.lng;
    }
    if (guess && media.correctYear != null) {
      yearScore = scoreYear(guess.year, media.correctYear);
      guessYear = guess.year;
    }
    if (guess && media.correctMonth != null) {
      monthScore = scoreMonth(guess.month, media.correctMonth);
      guessMonth = guess.month;
    }

    const roundTotal = locScore + yearScore + monthScore;
    const roundScore = {
      roundIndex,
      locationScore: locScore,
      yearScore,
      monthScore,
      total: roundTotal,
      distanceKm: Math.round(distKm),
      guessLat,
      guessLng,
      guessYear,
      guessMonth,
    };

    player.roundScores.push(roundScore);
    player.totalScore += roundTotal;

    results.push({
      playerId: socketId,
      name: player.name,
      totalScore: player.totalScore,
      roundScore,
    });
  }

  results.sort((a, b) => b.totalScore - a.totalScore);
  return results;
}

app.prepare().then(() => {
  const httpServer = createServer((req, res) => {
    const parsedUrl = parse(req.url, true);
    handle(req, res, parsedUrl);
  });

  const io = new Server(httpServer, {
    cors: { origin: "*" },
  });

  io.on("connection", (socket) => {
    // ── Admin: create room ──────────────────────────────────────────────────
    socket.on("create-room", ({ timerSeconds }, cb) => {
      const room = createRoom(socket.id, timerSeconds || 0);
      socket.join(room.code);
      cb({ code: room.code });
    });

    // ── Admin: update media list ────────────────────────────────────────────
    socket.on("update-media", ({ media }) => {
      const room = getRoomByAdmin(socket.id);
      if (!room) return;
      room.media = media;
    });

    // ── Player: join room ───────────────────────────────────────────────────
    socket.on("join-room", ({ code, name }, cb) => {
      const room = rooms.get(code.toUpperCase());
      if (!room) return cb({ error: "Room not found" });

      // Check for reconnecting player (game in progress, name matches)
      const savedPlayer = room.disconnectedPlayers.get(name);
      if (savedPlayer) {
        const key = `${room.code}:${name}`;
        if (reconnectTimers.has(key)) {
          clearTimeout(reconnectTimers.get(key));
          reconnectTimers.delete(key);
        }
        room.disconnectedPlayers.delete(name);

        // Migrate guess from old socket ID to new one
        const oldGuess = room.guesses.get(savedPlayer.id);
        if (oldGuess) {
          room.guesses.delete(savedPlayer.id);
          room.guesses.set(socket.id, oldGuess);
        }

        // Restore player with new socket ID
        room.players.set(socket.id, { ...savedPlayer, id: socket.id });
        socket.join(room.code);
        io.to(room.code).emit("player-joined", { players: playersArray(room) });

        const currentMedia = room.currentRound >= 0 ? room.media[room.currentRound] : null;
        return cb({
          ok: true,
          roomCode: room.code,
          rejoin: true,
          status: room.status,
          roundIndex: room.currentRound,
          totalRounds: room.media.length,
          mediaUrl: currentMedia?.url ?? null,
          mediaType: currentMedia?.type ?? null,
          timerSeconds: room.timerSeconds,
          timerEndsAt: room.timerEndsAt,
          alreadySubmitted: !!oldGuess,
          lastRoundResultsPayload: room.lastRoundResultsPayload,
        });
      }

      if (room.status !== "lobby") return cb({ error: "Game already started" });

      room.players.set(socket.id, {
        id: socket.id,
        name,
        totalScore: 0,
        roundScores: [],
      });

      socket.join(room.code);
      io.to(room.code).emit("player-joined", { players: playersArray(room) });
      cb({ ok: true, roomCode: room.code });
    });

    // ── Admin: start game ───────────────────────────────────────────────────
    socket.on("start-game", () => {
      const room = getRoomByAdmin(socket.id);
      if (!room || room.media.length === 0) return;
      room.currentRound = 0;
      room.status = "round_active";
      room.guesses.clear();
      startRound(io, room);
    });

    // ── Player: submit guess ────────────────────────────────────────────────
    socket.on("submit-guess", ({ lat, lng, year, month }) => {
      const room = getRoomByPlayer(socket.id);
      if (!room || room.status !== "round_active") return;
      if (room.guesses.has(socket.id)) return; // already submitted

      room.guesses.set(socket.id, { lat, lng, year, month });

      // Notify admin how many guesses received
      io.to(room.adminSocketId).emit("guess-received", {
        count: room.guesses.size,
        total: room.players.size,
        playerName: room.players.get(socket.id)?.name,
      });

      // Notify everyone if all players have guessed
      if (room.guesses.size >= room.players.size) {
        io.to(room.code).emit("all-guesses-in");

        // Clamp server timer to 3s (mirrors client-side clamp)
        const remainingMs = room.timerEndsAt ? room.timerEndsAt - Date.now() : Infinity;
        if (room.timerHandle && remainingMs > 3000) {
          clearTimeout(room.timerHandle);
          room.timerHandle = setTimeout(() => {
            if (room.status === "round_active") endRound(io, room);
          }, 3000);
        } else if (!room.timerHandle) {
          // No timer configured — auto-end after 3s when everyone submits
          room.timerHandle = setTimeout(() => {
            if (room.status === "round_active") endRound(io, room);
          }, 3000);
        }
      }
    });

    // ── Admin: force end round ──────────────────────────────────────────────
    socket.on("end-round", () => {
      const room = getRoomByAdmin(socket.id);
      if (!room || room.status !== "round_active") return;
      endRound(io, room);
    });

    // ── Admin: next round ───────────────────────────────────────────────────
    socket.on("next-round", () => {
      const room = getRoomByAdmin(socket.id);
      if (!room || room.status !== "round_results") return;

      if (room.currentRound + 1 >= room.media.length) {
        room.status = "finished";
        const finalRankings = playersArray(room).sort((a, b) => b.totalScore - a.totalScore);
        io.to(room.code).emit("game-over", { rankings: finalRankings });
      } else {
        room.currentRound += 1;
        room.status = "round_active";
        room.guesses.clear();
        startRound(io, room);
      }
    });

    // ── Disconnect ──────────────────────────────────────────────────────────
    socket.on("disconnect", () => {
      const room = getRoomByPlayer(socket.id);
      if (room) {
        const player = room.players.get(socket.id);
        room.players.delete(socket.id);
        io.to(room.code).emit("player-joined", { players: playersArray(room) });

        // During an active game, save player data for 60s so they can reconnect
        if (player && room.status !== "lobby" && room.status !== "finished") {
          const key = `${room.code}:${player.name}`;
          room.disconnectedPlayers.set(player.name, { ...player });
          if (reconnectTimers.has(key)) clearTimeout(reconnectTimers.get(key));
          reconnectTimers.set(key, setTimeout(() => {
            room.disconnectedPlayers.delete(player.name);
            reconnectTimers.delete(key);
          }, 60000));
        }
      }
      const adminRoom = getRoomByAdmin(socket.id);
      if (adminRoom) {
        io.to(adminRoom.code).emit("admin-disconnected");
        rooms.delete(adminRoom.code);
      }
    });
  });

  function startRound(io, room) {
    const media = room.media[room.currentRound];
    const payload = {
      roundIndex: room.currentRound,
      totalRounds: room.media.length,
      mediaUrl: media.url,
      mediaType: media.type,
      timerSeconds: room.timerSeconds,
    };
    io.to(room.code).emit("round-start", payload);

    if (room.timerSeconds > 0) {
      room.timerEndsAt = Date.now() + room.timerSeconds * 1000;
      if (room.timerHandle) clearTimeout(room.timerHandle);
      room.timerHandle = setTimeout(() => {
        if (room.status === "round_active") endRound(io, room);
      }, room.timerSeconds * 1000);
    }
  }

  function endRound(io, room) {
    if (room.timerHandle) {
      clearTimeout(room.timerHandle);
      room.timerHandle = null;
    }
    room.status = "round_results";
    const results = computeRoundResults(room);
    const media = room.media[room.currentRound];
    const payload = {
      results,
      correctLat: media.correctLat,
      correctLng: media.correctLng,
      correctYear: media.correctYear,
      correctMonth: media.correctMonth,
      roundIndex: room.currentRound,
      totalRounds: room.media.length,
      isLastRound: room.currentRound + 1 >= room.media.length,
    };
    room.lastRoundResultsPayload = payload;
    io.to(room.code).emit("round-results", payload);
  }

  const port = process.env.PORT || 3000;
  httpServer.listen(port, "0.0.0.0", () => {
    console.log(`> Ready on http://localhost:${port}`);
    const nets = os.networkInterfaces();
    const ips = Object.values(nets)
      .flat()
      .filter((n) => n.family === "IPv4" && !n.internal)
      .map((n) => n.address);
    if (ips.length > 0) {
      console.log(`> Players connect at:`);
      ips.forEach((ip) => console.log(`    http://${ip}:${port}`));
    } else {
      console.log(`> No network interface found — are you on WiFi?`);
    }
  });
});
