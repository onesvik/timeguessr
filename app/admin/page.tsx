"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { io, Socket } from "socket.io-client";
import dynamic from "next/dynamic";
import PresetMaker from "@/components/PresetMaker";

const AdminMap = dynamic(() => import("@/components/AdminMap"), { ssr: false });

interface MediaItem {
  id: string;
  filename: string;
  url: string;
  type: "image" | "video";
  correctLat: number | null;
  correctLng: number | null;
  correctYear: number | null;
  correctMonth: number | null;
}

interface Player {
  id: string;
  name: string;
  totalScore: number;
}

const MONTHS = [
  "January","February","March","April","May","June",
  "July","August","September","October","November","December",
];

export default function AdminPage() {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [timerSeconds, setTimerSeconds] = useState(60);
  const [players, setPlayers] = useState<Player[]>([]);
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [gameStarted, setGameStarted] = useState(false);
  const [currentRound, setCurrentRound] = useState(-1);
  const [totalRounds, setTotalRounds] = useState(0);
  const [status, setStatus] = useState<"lobby" | "round_active" | "round_results" | "finished">("lobby");
  const [guessCount, setGuessCount] = useState(0);
  const [allGuessesIn, setAllGuessesIn] = useState(false);
  const [roundTimeLeft, setRoundTimeLeft] = useState(0);
  const [roundTimerSecs, setRoundTimerSecs] = useState(0);
  const adminTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [selectedMediaId, setSelectedMediaId] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [roundResults, setRoundResults] = useState<unknown[] | null>(null);
  const [isLastRound, setIsLastRound] = useState(false);
  const [presets, setPresets] = useState<{ slug: string; name: string; count: number }[]>([]);
  const [loadingPreset, setLoadingPreset] = useState(false);
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => {
    fetch("/api/presets")
      .then((r) => r.json())
      .then(setPresets)
      .catch(() => {});
  }, []);

  useEffect(() => {
    const s = io();
    socketRef.current = s;
    setSocket(s);

    s.on("round-start", (data: { roundIndex: number; totalRounds: number; timerSeconds: number }) => {
      setStatus("round_active");
      setCurrentRound(data.roundIndex);
      setTotalRounds(data.totalRounds);
      setGuessCount(0);
      setAllGuessesIn(false);
      setRoundResults(null);
      setRoundTimerSecs(data.timerSeconds);
      if (data.timerSeconds > 0) {
        setRoundTimeLeft(data.timerSeconds);
        if (adminTimerRef.current) clearInterval(adminTimerRef.current);
        adminTimerRef.current = setInterval(() => {
          setRoundTimeLeft((t) => {
            if (t <= 1) { clearInterval(adminTimerRef.current!); adminTimerRef.current = null; return 0; }
            return t - 1;
          });
        }, 1000);
      }
    });

    s.on("player-joined", ({ players }: { players: Player[] }) => {
      setPlayers(players);
    });

    s.on("guess-received", ({ count, total }: { count: number; total: number }) => {
      setGuessCount(count);
    });

    s.on("all-guesses-in", () => {
      setAllGuessesIn(true);
      setRoundTimeLeft((t) => (t > 3 ? 3 : t));
    });

    s.on("round-results", (data: { results: unknown[]; isLastRound: boolean; roundIndex: number; totalRounds: number }) => {
      if (adminTimerRef.current) { clearInterval(adminTimerRef.current); adminTimerRef.current = null; }
      setStatus("round_results");
      setRoundResults(data.results);
      setIsLastRound(data.isLastRound);
      setCurrentRound(data.roundIndex);
      setTotalRounds(data.totalRounds);
    });

    s.on("game-over", () => {
      setStatus("finished");
    });

    return () => { if (adminTimerRef.current) clearInterval(adminTimerRef.current); s.disconnect(); };
  }, []);

  function createRoom() {
    if (!socket) return;
    socket.emit("create-room", { timerSeconds }, (res: { code: string }) => {
      setRoomCode(res.code);
    });
  }

  const syncMedia = useCallback((updated: MediaItem[]) => {
    if (!socketRef.current) return;
    socketRef.current.emit("update-media", { media: updated });
  }, []);

  async function handleUpload(files: FileList) {
    setUploading(true);
    const newItems: MediaItem[] = [];
    for (const file of Array.from(files)) {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/upload", { method: "POST", body: formData });
      const data = await res.json();
      newItems.push({
        id: data.id,
        filename: file.name,
        url: data.url,
        type: file.type.startsWith("video") ? "video" : "image",
        correctLat: null,
        correctLng: null,
        correctYear: null,
        correctMonth: null,
      });
    }
    setMedia((prev) => {
      const updated = [...prev, ...newItems];
      syncMedia(updated);
      return updated;
    });
    setUploading(false);
  }

  function updateMediaField(id: string, field: keyof MediaItem, value: unknown) {
    setMedia((prev) => {
      const updated = prev.map((m) => (m.id === id ? { ...m, [field]: value } : m));
      syncMedia(updated);
      return updated;
    });
  }

  function removeMedia(id: string) {
    setMedia((prev) => {
      const updated = prev.filter((m) => m.id !== id);
      syncMedia(updated);
      return updated;
    });
    if (selectedMediaId === id) setSelectedMediaId(null);
  }

  function startGame() {
    if (!socket || media.length === 0) return;
    socket.emit("start-game");
    setGameStarted(true);
    setStatus("round_active");
    setCurrentRound(0);
    setTotalRounds(media.length);
    setGuessCount(0);
    setAllGuessesIn(false);
  }

  async function loadPreset(slug: string) {
    setLoadingPreset(true);
    const res = await fetch(`/api/preset/${slug}`);
    const data = await res.json();
    setMedia((prev) => {
      const updated = [...prev, ...data.items];
      syncMedia(updated);
      return updated;
    });
    setLoadingPreset(false);
  }

  function endRound() {
    if (!socket) return;
    socket.emit("end-round");
  }

  function nextRound() {
    if (!socket) return;
    socket.emit("next-round");
    // State is updated via round-start / game-over listeners
  }

  const selectedMedia = media.find((m) => m.id === selectedMediaId);

  if (!roomCode) {
    return (
      <main className="flex flex-col items-center justify-center min-h-screen gap-8 px-4">
        <h1 className="text-4xl font-black text-white">Adminpanel</h1>
        <div className="bg-slate-800 rounded-2xl p-8 w-full max-w-sm flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <label className="text-sm font-semibold text-slate-300 uppercase tracking-wide">
              Tid per runde (sekunder, 0 = ingen timer)
            </label>
            <input
              type="number"
              min={0}
              max={300}
              value={timerSeconds}
              onChange={(e) => setTimerSeconds(Number(e.target.value))}
              className="bg-slate-700 border border-slate-600 rounded-lg px-4 py-3 text-white text-lg focus:outline-none focus:border-blue-500"
            />
          </div>
          <button
            onClick={createRoom}
            className="bg-blue-600 hover:bg-blue-500 text-white font-bold text-lg rounded-xl py-3 transition-colors"
          >
            Opprett rom
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen flex flex-col px-4 py-6 gap-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-3xl font-black text-white">Admin</h1>
          <div className="flex items-center gap-3 mt-1">
            <span className="text-slate-400 text-sm">Romkode:</span>
            <span className="text-3xl font-black font-mono text-yellow-400 tracking-widest">{roomCode}</span>
          </div>
        </div>
        <div className="bg-slate-800 rounded-xl px-4 py-3 text-center">
          <div className="text-slate-400 text-xs uppercase tracking-wide">Spillere</div>
          <div className="text-2xl font-bold text-white">{players.length}</div>
        </div>
      </div>

      {/* Player list */}
      {players.length > 0 && (
        <div className="bg-slate-800 rounded-xl p-4">
          <div className="text-slate-400 text-xs uppercase tracking-wide mb-2">Tilkoblede spillere</div>
          <div className="flex flex-wrap gap-2">
            {players.map((p) => (
              <span key={p.id} className="bg-slate-700 text-white px-3 py-1 rounded-full text-sm font-medium">
                {p.name}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Game controls during play */}
      {gameStarted && (
        <div className="bg-slate-800 rounded-xl p-6 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <div>
              <div className="text-white font-bold text-lg">
                Runde {currentRound + 1} / {totalRounds}
              </div>
              <div className="text-slate-400 text-sm">
                {status === "round_active" && `${guessCount} / ${players.length} svar mottatt`}
                {status === "round_results" && "Runden er over – viser resultater"}
                {status === "finished" && "Spillet er over!"}
              </div>
            </div>
            <div className="flex items-center gap-3">
              {status === "round_active" && roundTimerSecs > 0 && (
                <div className={`text-4xl font-black tabular-nums w-16 text-right ${roundTimeLeft <= 5 ? "text-red-400" : "text-white"}`}>
                  {roundTimeLeft}s
                </div>
              )}
              {status === "round_active" && (
                <button
                  onClick={endRound}
                  className="bg-amber-600 hover:bg-amber-500 text-white font-bold px-5 py-2 rounded-lg transition-colors text-sm"
                >
                  Avslutt runde
                </button>
              )}
              {status === "round_results" && !isLastRound && (
                <button
                  onClick={nextRound}
                  className="bg-green-600 hover:bg-green-500 text-white font-bold px-5 py-2 rounded-lg transition-colors"
                >
                  Neste runde →
                </button>
              )}
              {status === "round_results" && isLastRound && (
                <button
                  onClick={nextRound}
                  className="bg-purple-600 hover:bg-purple-500 text-white font-bold px-5 py-2 rounded-lg transition-colors"
                >
                  Vis sluttresultater
                </button>
              )}
            </div>
          </div>

          {/* Round results preview */}
          {roundResults && Array.isArray(roundResults) && (
            <div className="flex flex-col gap-2">
              {(roundResults as Array<{ name: string; totalScore: number; roundScore: { total: number; distanceKm: number; guessYear: number; guessMonth: number } }>).map((r, i) => (
                <div key={i} className="flex items-center gap-3 bg-slate-700 rounded-lg px-4 py-2">
                  <span className="text-slate-400 font-mono text-sm w-6">#{i + 1}</span>
                  <span className="text-white font-semibold flex-1">{r.name}</span>
                  <span className="text-yellow-400 font-bold">+{r.roundScore.total}</span>
                  <span className="text-slate-300 text-sm">{r.totalScore} total</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Upload section (pre-game only) */}
      {!gameStarted && (
        <>
          {/* Preset packs */}
          <div className="bg-slate-800 rounded-xl p-6 flex flex-col gap-3">
            <h2 className="text-white font-bold text-xl">Forhåndsinnstilte pakker</h2>
            {presets.length > 0 && (
              <div className="flex flex-wrap gap-3">
                {presets.map((p) => (
                  <button
                    key={p.slug}
                    onClick={() => loadPreset(p.slug)}
                    disabled={loadingPreset}
                    className="bg-slate-700 hover:bg-slate-600 disabled:opacity-50 text-white rounded-xl px-5 py-3 flex flex-col items-start gap-1 transition-colors border border-slate-600 hover:border-blue-500"
                  >
                    <span className="font-bold">{p.name}</span>
                    <span className="text-slate-400 text-xs">{p.count} bilder/videoer</span>
                  </button>
                ))}
              </div>
            )}
            {loadingPreset && <p className="text-blue-400 text-sm animate-pulse">Laster inn pakke...</p>}
            {presets.length === 0 && <p className="text-slate-500 text-sm">Ingen pakker enda.</p>}
          </div>

          <PresetMaker onSaved={() => fetch("/api/presets").then(r => r.json()).then(setPresets)} />

          <div className="bg-slate-800 rounded-xl p-6 flex flex-col gap-4">
            <h2 className="text-white font-bold text-xl">Last opp media</h2>
            <label className="border-2 border-dashed border-slate-600 hover:border-blue-500 rounded-xl p-8 text-center cursor-pointer transition-colors flex flex-col items-center gap-2">
              <span className="text-4xl">📷</span>
              <span className="text-white font-semibold">Slipp bilder og videoer her</span>
              <span className="text-slate-400 text-sm">eller klikk for å bla</span>
              <input
                type="file"
                multiple
                accept="image/*,video/*"
                className="hidden"
                onChange={(e) => e.target.files && handleUpload(e.target.files)}
              />
            </label>
            {uploading && <p className="text-blue-400 text-sm text-center animate-pulse">Laster opp...</p>}
          </div>

          {/* Media list */}
          {media.length > 0 && (
            <div className="bg-slate-800 rounded-xl p-6 flex flex-col gap-4">
              <h2 className="text-white font-bold text-xl">Bilder og videoer ({media.length})</h2>
              <div className="grid grid-cols-1 gap-4">
                {media.map((item, idx) => (
                  <div
                    key={item.id}
                    className={`bg-slate-700 rounded-xl overflow-hidden border-2 transition-colors ${
                      selectedMediaId === item.id ? "border-blue-500" : "border-transparent"
                    }`}
                  >
                    <div className="flex gap-4 p-4">
                      {/* Thumbnail */}
                      <div
                        className="w-24 h-16 shrink-0 rounded-lg overflow-hidden cursor-pointer bg-slate-600"
                        onClick={() => setSelectedMediaId(selectedMediaId === item.id ? null : item.id)}
                      >
                        {item.type === "image" ? (
                          <img src={item.url} alt="" className="w-full h-full object-cover" />
                        ) : (
                          <video src={item.url} className="w-full h-full object-cover" />
                        )}
                      </div>

                      {/* Meta inputs */}
                      <div className="flex flex-col gap-2 flex-1">
                        <div className="flex items-center justify-between">
                          <span className="text-white text-sm font-semibold truncate max-w-[200px]">
                            #{idx + 1} {item.filename}
                          </span>
                          <button
                            onClick={() => removeMedia(item.id)}
                            className="text-red-400 hover:text-red-300 text-sm ml-2"
                          >
                            Fjern
                          </button>
                        </div>

                        <div className="flex gap-2 flex-wrap">
                          <input
                            type="number"
                            placeholder="Year"
                            value={item.correctYear ?? ""}
                            onChange={(e) => updateMediaField(item.id, "correctYear", e.target.value ? Number(e.target.value) : null)}
                            className="bg-slate-600 border border-slate-500 rounded px-3 py-1 text-white text-sm w-24 focus:outline-none focus:border-blue-500"
                          />
                          <select
                            value={item.correctMonth ?? ""}
                            onChange={(e) => updateMediaField(item.id, "correctMonth", e.target.value ? Number(e.target.value) : null)}
                            className="bg-slate-600 border border-slate-500 rounded px-3 py-1 text-white text-sm focus:outline-none focus:border-blue-500"
                          >
                            <option value="">Måned</option>
                            {MONTHS.map((m, i) => (
                              <option key={i} value={i + 1}>{m}</option>
                            ))}
                          </select>
                        </div>

                        <button
                          onClick={() => setSelectedMediaId(selectedMediaId === item.id ? null : item.id)}
                          className={`text-xs px-3 py-1 rounded-lg font-semibold transition-colors w-fit ${
                            selectedMediaId === item.id
                              ? "bg-blue-700 text-blue-200"
                              : item.correctLat != null
                              ? "bg-slate-600 text-green-400 hover:bg-slate-500"
                              : "bg-blue-600 text-white hover:bg-blue-500"
                          }`}
                        >
                          {selectedMediaId === item.id
                            ? "▲ Skjul kart"
                            : item.correctLat != null
                            ? `📍 ${item.correctLat.toFixed(4)}, ${item.correctLng?.toFixed(4)}`
                            : "📍 Sett sted"}
                        </button>
                      </div>
                    </div>

                    {/* Inline map for selected item */}
                    {selectedMediaId === item.id && (
                      <div className="px-4 pb-4">
                        <div className="h-64 rounded-lg overflow-hidden">
                          <AdminMap
                            lat={item.correctLat}
                            lng={item.correctLng}
                            onPick={(lat, lng) => {
                              updateMediaField(item.id, "correctLat", lat);
                              updateMediaField(item.id, "correctLng", lng);
                            }}
                          />
                        </div>
                        <p className="text-slate-400 text-xs mt-2">Klikk hvor som helst på kartet for å sette riktig sted</p>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Start game */}
          <button
            onClick={startGame}
            disabled={media.length === 0 || players.length === 0}
            className="bg-green-600 hover:bg-green-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-black text-xl rounded-xl py-4 transition-colors"
          >
            {media.length === 0
              ? "Last opp bilder/videoer først"
              : players.length === 0
              ? "Venter på spillere..."
              : `Start spill (${media.length} runder)`}
          </button>
        </>
      )}
    </main>
  );
}
