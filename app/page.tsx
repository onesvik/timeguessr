"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { io } from "socket.io-client";

export default function JoinPage() {
  const [roomCode, setRoomCode] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [joining, setJoining] = useState(false);
  const router = useRouter();

  function handleJoin(e: React.FormEvent) {
    e.preventDefault();
    if (!roomCode.trim() || !name.trim()) return;
    setJoining(true);
    setError("");

    const socket = io();
    socket.emit(
      "join-room",
      { code: roomCode.trim().toUpperCase(), name: name.trim() },
      (res: { ok?: boolean; roomCode?: string; error?: string }) => {
        if (res.error) {
          setError(res.error);
          setJoining(false);
          socket.disconnect();
          return;
        }
        sessionStorage.setItem("playerName", name.trim());
        sessionStorage.setItem("roomCode", res.roomCode!);
        socket.disconnect();
        router.push(`/game/${res.roomCode}`);
      }
    );
  }

  return (
    <main className="page-transition flex flex-col items-center justify-center min-h-screen px-4 gap-8">
      <div className="text-center">
        <h1 className="text-5xl font-black tracking-tight text-white mb-2">TurGuessr</h1>
        <p className="text-slate-400 text-lg">Gjett sted, år og måned🫲😜🫱</p>
      </div>

      <form
        onSubmit={handleJoin}
        className="w-full max-w-sm flex flex-col gap-4 bg-slate-800 rounded-2xl p-8 shadow-2xl"
      >
        <div className="flex flex-col gap-1">
          <label className="text-sm font-semibold text-slate-300 uppercase tracking-wide">
            Romkode
          </label>
          <input
            type="text"
            value={roomCode}
            onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
            placeholder="ABC123"
            maxLength={8}
            className="bg-slate-700 border border-slate-600 rounded-lg px-4 py-3 text-white text-xl font-mono tracking-widest text-center focus:outline-none focus:border-blue-500 uppercase"
            autoComplete="off"
          />
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-sm font-semibold text-slate-300 uppercase tracking-wide">
            Navn
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Skriv inn navnet ditt"
            maxLength={24}
            className="bg-slate-700 border border-slate-600 rounded-lg px-4 py-3 text-white text-lg focus:outline-none focus:border-blue-500"
          />
        </div>

        {error && (
          <p className="text-red-400 text-sm text-center">{error}</p>
        )}

        <button
          type="submit"
          disabled={joining || !roomCode.trim() || !name.trim()}
          className="bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold text-lg rounded-xl py-3 transition-colors mt-2"
        >
          {joining ? "Kobler til..." : "Bli med"}
        </button>
      </form>

      <a
        href="/admin"
        className="text-slate-500 hover:text-slate-300 text-sm underline transition-colors"
      >
        Admin: Opprett spill
      </a>
    </main>
  );
}
