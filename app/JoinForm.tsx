"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { io } from "socket.io-client";
import { NAME_MAX } from "@/lib/protocol";
import { load, playerKey, save, type PlayerSession } from "@/lib/storage";

type JoinReply = { ok: true; token: string; name: string; code: string } | { ok: false; error: string };

// The QR code on the host screen links here with ?code=ABCD.
function codeFromUrl() {
  return new URLSearchParams(location.search).get("code")?.toUpperCase() ?? "";
}

export default function JoinForm() {
  const router = useRouter();
  const [code, setCode] = useState(codeFromUrl);
  const [saved] = useState(() => (code ? load<PlayerSession>(playerKey(code)) : null));
  const [name, setName] = useState(saved?.name ?? "");
  const [error, setError] = useState("");
  const [joining, setJoining] = useState(false);

  function join(roomCode: string, playerName: string, token?: string) {
    setJoining(true);
    setError("");
    const socket = io();
    socket.timeout(8000).emit("player:join", { code: roomCode, name: playerName, token }, (err: unknown, res: JoinReply) => {
      socket.disconnect();
      if (err || !res.ok) {
        setError(err ? "Fikk ikke kontakt med spillet. Er du på samme WiFi?" : (res as { error: string }).error);
        setJoining(false);
        return;
      }
      save(playerKey(res.code), { token: res.token, name: res.name } satisfies PlayerSession);
      router.push(`/game/${res.code}`);
    });
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const roomCode = code.trim().toUpperCase();
    const playerName = name.trim();
    if (!roomCode || !playerName) return;
    // Same name as last time in this room: come back as that player instead of a new one.
    const session = load<PlayerSession>(playerKey(roomCode));
    join(roomCode, playerName, session && session.name.toLowerCase() === playerName.toLowerCase() ? session.token : undefined);
  }

  return (
    <main className="page-transition flex flex-col items-center justify-center min-h-dvh px-4 py-8 gap-8">
      <div className="text-center">
        <h1 className="text-5xl font-black tracking-tight text-white mb-2">TurGuessr</h1>
        <p className="text-slate-400 text-lg">Gjett sted, år og måned 🫲😜🫱</p>
      </div>

      <form onSubmit={onSubmit} className="w-full max-w-sm flex flex-col gap-4 bg-slate-800 rounded-2xl p-6 shadow-2xl">
        {saved && code && (
          <button
            type="button"
            onClick={() => join(code, saved.name, saved.token)}
            disabled={joining}
            className="bg-green-600 hover:bg-green-500 disabled:opacity-50 text-white font-bold text-lg rounded-xl py-3 transition-colors"
          >
            Fortsett som {saved.name}
          </button>
        )}

        <label className="flex flex-col gap-1">
          <span className="text-sm font-semibold text-slate-300 uppercase tracking-wide">Romkode</span>
          <input
            type="text"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
            placeholder="ABCD"
            maxLength={6}
            autoComplete="off"
            autoCapitalize="characters"
            className="bg-slate-700 border border-slate-600 rounded-lg px-4 py-3 text-white text-2xl font-mono tracking-[0.3em] text-center focus:outline-none focus:border-blue-500"
          />
        </label>

        <label className="flex flex-col gap-1">
          <span className="text-sm font-semibold text-slate-300 uppercase tracking-wide">Navn</span>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Skriv inn navnet ditt"
            maxLength={NAME_MAX}
            autoComplete="nickname"
            className="bg-slate-700 border border-slate-600 rounded-lg px-4 py-3 text-white text-lg focus:outline-none focus:border-blue-500"
          />
        </label>

        {error && <p role="alert" className="text-red-400 text-sm text-center">{error}</p>}

        <button
          type="submit"
          disabled={joining || !code.trim() || !name.trim()}
          className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold text-lg rounded-xl py-3 transition-colors"
        >
          {joining ? "Kobler til…" : "Bli med"}
        </button>
      </form>

      <a href="/admin" className="text-slate-500 hover:text-slate-300 text-sm underline transition-colors">
        Vert: start et spill
      </a>
    </main>
  );
}
