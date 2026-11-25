"use client";

import { useEffect, useState, useRef, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import { io, Socket } from "socket.io-client";
import dynamic from "next/dynamic";

const GameMap = dynamic(() => import("@/components/GameMap"), { ssr: false });

const MONTHS = [
  "Jan","Feb","Mar","Apr","May","Jun",
  "Jul","Aug","Sep","Oct","Nov","Dec",
];

interface RoundResultsPayload {
  results: RoundResult[];
  correctLat: number | null;
  correctLng: number | null;
  correctYear: number | null;
  correctMonth: number | null;
  isLastRound: boolean;
}

interface RoundResult {
  playerId: string;
  name: string;
  totalScore: number;
  roundScore: {
    total: number;
    locationScore: number;
    yearScore: number;
    monthScore: number;
    distanceKm: number;
    guessLat: number | null;
    guessLng: number | null;
    guessYear: number | null;
    guessMonth: number | null;
  };
}

type GameStatus = "lobby" | "countdown" | "round_active" | "round_results" | "finished" | "disconnected";

export default function GamePage() {
  const params = useParams<{ roomCode: string }>();
  const router = useRouter();
  const roomCode = params?.roomCode ?? "";

  const [socket, setSocket] = useState<Socket | null>(null);
  const [playerName, setPlayerName] = useState("");
  const [status, setStatus] = useState<GameStatus>("lobby");

  // Round state
  const [mediaUrl, setMediaUrl] = useState("");
  const [mediaType, setMediaType] = useState<"image" | "video">("image");
  const [roundIndex, setRoundIndex] = useState(0);
  const [totalRounds, setTotalRounds] = useState(0);
  const [timerSeconds, setTimerSeconds] = useState(0);
  const [timeLeft, setTimeLeft] = useState(0);

  // Guess state
  const [guessLat, setGuessLat] = useState<number | null>(null);
  const [guessLng, setGuessLng] = useState<number | null>(null);
  const [guessYear, setGuessYear] = useState<number>(new Date().getFullYear());
  const [guessMonth, setGuessMonth] = useState<number>(1);
  const [submitted, setSubmitted] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);

  // Results state
  const [lobbyPlayers, setLobbyPlayers] = useState<{ id: string; name: string }[]>([]);
  const [roundResults, setRoundResults] = useState<RoundResult[]>([]);
  const [correctLat, setCorrectLat] = useState<number | null>(null);
  const [correctLng, setCorrectLng] = useState<number | null>(null);
  const [correctYear, setCorrectYear] = useState<number | null>(null);
  const [correctMonth, setCorrectMonth] = useState<number | null>(null);
  const [myResult, setMyResult] = useState<RoundResult | null>(null);
  const [isLastRound, setIsLastRound] = useState(false);

  const [resultsTab, setResultsTab] = useState<"personal" | "leaderboard">("personal");
  const [roundCountdown, setRoundCountdown] = useState(3);
  const roundCountdownRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const roundResultsRef = useRef<RoundResult[]>([]);
  const prevRankingsRef = useRef<Map<string, number>>(new Map());

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    const storedName = sessionStorage.getItem("playerName") || "";
    setPlayerName(storedName);

    const s = io();
    socketRef.current = s;
    setSocket(s);

    s.emit(
      "join-room",
      { code: roomCode, name: storedName || "Anonymous" },
      (res: {
        ok?: boolean; error?: string; rejoin?: boolean;
        status?: string; roundIndex?: number; totalRounds?: number;
        mediaUrl?: string; mediaType?: "image" | "video";
        timerSeconds?: number; timerEndsAt?: number | null;
        alreadySubmitted?: boolean; lastRoundResultsPayload?: unknown;
      }) => {
        if (res.error) {
          alert(res.error);
          router.push("/");
          return;
        }
        if (!res.rejoin) return;

        // Restore state after refresh
        if (res.roundIndex != null) setRoundIndex(res.roundIndex);
        if (res.totalRounds != null) setTotalRounds(res.totalRounds);
        if (res.mediaUrl) { setMediaUrl(res.mediaUrl); setMediaType(res.mediaType ?? "image"); }
        if (res.timerSeconds != null) setTimerSeconds(res.timerSeconds);
        if (res.alreadySubmitted) setSubmitted(true);

        if (res.status === "round_active") {
          setStatus("round_active");
          if (res.timerSeconds && res.timerSeconds > 0 && res.timerEndsAt) {
            const remaining = Math.max(0, Math.round((res.timerEndsAt - Date.now()) / 1000));
            setTimeLeft(remaining);
            if (remaining > 0) {
              timerRef.current = setInterval(() => {
                setTimeLeft((t) => { if (t <= 1) { clearTimer(); return 0; } return t - 1; });
              }, 1000);
            }
          }
        } else if (res.status === "round_results" && res.lastRoundResultsPayload) {
          handleRoundResults(res.lastRoundResultsPayload as RoundResultsPayload);
        } else {
          setStatus("lobby");
        }
      }
    );

    s.on("round-start", (data: { roundIndex: number; totalRounds: number; mediaUrl: string; mediaType: "image" | "video"; timerSeconds: number }) => {
      clearTimer();
      if (roundCountdownRef.current) { clearInterval(roundCountdownRef.current); roundCountdownRef.current = null; }

      setMediaUrl(data.mediaUrl);
      setMediaType(data.mediaType);
      setRoundIndex(data.roundIndex);
      setTotalRounds(data.totalRounds);
      setTimerSeconds(data.timerSeconds);
      setSubmitted(false);
      setGuessLat(null);
      setGuessLng(null);
      setGuessYear(new Date().getFullYear());
      setGuessMonth(1);
      setMapOpen(false);
      setMyResult(null);

      const START = 3;
      setRoundCountdown(START);
      setStatus("countdown");
      let c = START;
      roundCountdownRef.current = setInterval(() => {
        c -= 1;
        if (c <= 0) {
          clearInterval(roundCountdownRef.current!);
          roundCountdownRef.current = null;
          setStatus("round_active");
          if (data.timerSeconds > 0) {
            setTimeLeft(data.timerSeconds);
            timerRef.current = setInterval(() => {
              setTimeLeft((t) => { if (t <= 1) { clearTimer(); return 0; } return t - 1; });
            }, 1000);
          }
        } else {
          setRoundCountdown(c);
        }
      }, 1000);
    });

    function handleRoundResults(data: RoundResultsPayload) {
      clearTimer();
      const prev = new Map<string, number>();
      roundResultsRef.current.forEach((r, i) => prev.set(r.playerId, i + 1));
      prevRankingsRef.current = prev;
      roundResultsRef.current = data.results;
      setRoundResults(data.results);
      setCorrectLat(data.correctLat);
      setCorrectLng(data.correctLng);
      setCorrectYear(data.correctYear);
      setCorrectMonth(data.correctMonth);
      setIsLastRound(data.isLastRound);
      setStatus("round_results");
      setResultsTab("personal");
      const me = data.results.find((r) => r.playerId === socketRef.current?.id);
      setMyResult(me || null);
    }

    s.on("round-results", handleRoundResults);

    s.on("game-over", (data: { rankings: Array<{ id: string; name: string; totalScore: number }> }) => {
      clearTimer();
      sessionStorage.setItem("finalRankings", JSON.stringify(data.rankings));
      router.push(`/results/${roomCode}`);
    });

    s.on("player-joined", ({ players }: { players: { id: string; name: string }[] }) => {
      setLobbyPlayers(players);
    });

    s.on("all-guesses-in", () => {
      setTimeLeft((t) => (t > 3 ? 3 : t));
    });

    s.on("admin-disconnected", () => {
      clearTimer();
      setStatus("disconnected");
    });

    return () => {
      clearTimer();
      if (roundCountdownRef.current) clearInterval(roundCountdownRef.current);
      s.disconnect();
    };
  }, [roomCode, router, clearTimer]);

  function submitGuess() {
    if (!socket || submitted) return;
    setSubmitted(true);
    socket.emit("submit-guess", {
      lat: guessLat ?? 0,
      lng: guessLng ?? 0,
      year: guessYear,
      month: guessMonth,
    });
  }

  // Auto-submit on timer expiry
  useEffect(() => {
    if (timeLeft === 0 && status === "round_active" && timerSeconds > 0 && !submitted) {
      submitGuess();
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timeLeft]);

  if (status === "lobby") {
    return (
      <main className="page-transition flex flex-col items-center justify-center min-h-screen gap-6 px-4">
        <div className="text-center">
          <h1 className="text-4xl font-black text-white mb-2">Venter på admin...</h1>
          <p className="text-slate-400">Rom: <span className="font-mono text-yellow-400 font-bold text-xl">{roomCode}</span></p>
          {playerName && <p className="text-slate-400 mt-1">Du: <span className="text-white font-semibold">{playerName}</span></p>}
        </div>

        {lobbyPlayers.length > 0 && (
          <div className="w-full max-w-sm flex flex-col gap-2">
            <p className="text-slate-400 text-sm text-center uppercase tracking-wide font-semibold">
              {lobbyPlayers.length} spiller{lobbyPlayers.length !== 1 ? "e" : ""} med
            </p>
            <div className="flex flex-wrap gap-2 justify-center">
              {lobbyPlayers.map((p) => (
                <span
                  key={p.id}
                  className={`px-4 py-2 rounded-xl font-bold text-sm ${
                    p.name === playerName
                      ? "bg-blue-600 text-white"
                      : "bg-slate-700 text-slate-200"
                  }`}
                >
                  {p.name}
                </span>
              ))}
            </div>
          </div>
        )}

        <div className="flex gap-3 animate-pulse">
          <div className="w-3 h-3 rounded-full bg-blue-500"></div>
          <div className="w-3 h-3 rounded-full bg-blue-500"></div>
          <div className="w-3 h-3 rounded-full bg-blue-500"></div>
        </div>
      </main>
    );
  }

  if (status === "disconnected") {
    return (
      <main className="page-transition flex flex-col items-center justify-center min-h-screen gap-4 px-4">
        <h1 className="text-3xl font-black text-red-400">Admin koblet fra</h1>
        <p className="text-slate-400">Spillverten forlot økten.</p>
        <a href="/" className="bg-blue-600 text-white px-6 py-3 rounded-xl font-bold hover:bg-blue-500 transition-colors">Tilbake til start</a>
      </main>
    );
  }

  // ── Round countdown screen ─────────────────────────────────────────────────
  if (status === "countdown") {
    return (
      <main className="page-transition flex flex-col items-center justify-center h-dvh bg-slate-900 gap-4">
        <div className="text-slate-400 text-lg font-semibold uppercase tracking-widest">
          Runde {roundIndex + 1} starter om
        </div>
        <div
          key={roundCountdown}
          className="page-transition"
          style={{ fontSize: "10rem", lineHeight: 1 }}
        >
          {roundCountdown === 3 ? "3" : roundCountdown === 2 ? "✌️" : "🤫"}
        </div>
      </main>
    );
  }

  // ── Unified round results (map + tabs) ────────────────────────────────────
  if (status === "round_results") {
    const myRankResults = roundResults.findIndex((r) => r.playerId === socket?.id) + 1;
    return (
      <main className="page-transition flex flex-col h-dvh bg-slate-900 overflow-hidden">
        {/* Header with tab toggle */}
        <div className="shrink-0 bg-slate-800 border-b border-slate-700 px-4 py-3 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="text-slate-400 text-xs">Runde {roundIndex + 1} / {totalRounds}</div>
            {myResult && <div className="text-yellow-400 font-black text-lg leading-tight">+{myResult.roundScore.total} pts · #{myRankResults}</div>}
          </div>
          <div className="flex bg-slate-700 rounded-lg p-0.5 shrink-0">
            <button
              onClick={() => setResultsTab("personal")}
              className={`px-3 py-1.5 rounded-md text-sm font-bold transition-colors ${resultsTab === "personal" ? "bg-white text-slate-900" : "text-slate-400"}`}
            >
              Mitt resultat
            </button>
            <button
              onClick={() => setResultsTab("leaderboard")}
              className={`px-3 py-1.5 rounded-md text-sm font-bold transition-colors ${resultsTab === "leaderboard" ? "bg-white text-slate-900" : "text-slate-400"}`}
            >
              Leaderboard
            </button>
          </div>
        </div>

        {/* Map — shows both guess pin and correct pin */}
        <div className="shrink-0 h-52 border-b border-slate-700">
          <GameMap
            guessLat={myResult?.roundScore.guessLat ?? null}
            guessLng={myResult?.roundScore.guessLng ?? null}
            correctLat={correctLat}
            correctLng={correctLng}
            onPick={() => {}}
            disabled
            autoFit
          />
        </div>

        {/* Tab content */}
        <div
          className="flex-1 overflow-y-auto p-4 flex flex-col gap-3"
          style={resultsTab === "leaderboard" ? {
            backgroundImage: "url('/anne.jpeg')",
            backgroundSize: "cover",
            backgroundPosition: "center",
          } : undefined}
        >
          {resultsTab === "personal" ? (
            myResult ? (
              <>
                <div className="bg-slate-800 rounded-xl overflow-hidden">
                  <div className="flex items-center px-4 py-3 gap-4 border-b border-slate-700">
                    <span className="text-xl shrink-0">📍</span>
                    <div className="flex-1 min-w-0">
                      <div className="text-slate-400 text-xs uppercase tracking-wide mb-0.5">Sted</div>
                      <div className="text-white font-semibold">
                        {myResult.roundScore.guessLat == null ? "Ingen pin satt"
                          : myResult.roundScore.distanceKm < 1 ? "Perfekt!"
                          : `${myResult.roundScore.distanceKm} km unna`}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-yellow-400 font-black text-xl">{myResult.roundScore.locationScore}</div>
                      <div className="text-slate-500 text-xs">/ 5000</div>
                    </div>
                  </div>
                  <div className="flex items-center px-4 py-3 gap-4 border-b border-slate-700">
                    <span className="text-xl shrink-0">📅</span>
                    <div className="flex-1 min-w-0">
                      <div className="text-slate-400 text-xs uppercase tracking-wide mb-0.5">År</div>
                      <div className="flex gap-4">
                        <div>
                          <div className="text-slate-500 text-xs">Gjettet</div>
                          <div className={`font-black text-lg font-mono ${myResult.roundScore.guessYear === correctYear ? "text-green-400" : "text-white"}`}>{myResult.roundScore.guessYear ?? "—"}</div>
                        </div>
                        {correctYear != null && (
                          <div>
                            <div className="text-slate-500 text-xs">Riktig</div>
                            <div className="font-black text-lg font-mono text-green-400">{correctYear}</div>
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-yellow-400 font-black text-xl">{myResult.roundScore.yearScore}</div>
                      <div className="text-slate-500 text-xs">/ 2500</div>
                    </div>
                  </div>
                  <div className="flex items-center px-4 py-3 gap-4">
                    <span className="text-xl shrink-0">🗓️</span>
                    <div className="flex-1 min-w-0">
                      <div className="text-slate-400 text-xs uppercase tracking-wide mb-0.5">Måned</div>
                      <div className="flex gap-4">
                        <div>
                          <div className="text-slate-500 text-xs">Gjettet</div>
                          <div className={`font-black text-lg ${myResult.roundScore.guessMonth === correctMonth ? "text-green-400" : "text-white"}`}>{myResult.roundScore.guessMonth ? MONTHS[myResult.roundScore.guessMonth - 1] : "—"}</div>
                        </div>
                        {correctMonth != null && (
                          <div>
                            <div className="text-slate-500 text-xs">Riktig</div>
                            <div className="font-black text-lg text-green-400">{MONTHS[correctMonth - 1]}</div>
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-yellow-400 font-black text-xl">{myResult.roundScore.monthScore}</div>
                      <div className="text-slate-500 text-xs">/ 500</div>
                    </div>
                  </div>
                </div>
                <div className="bg-slate-700/40 rounded-xl px-4 py-3 flex items-center justify-end">
                  <div className="text-right">
                    <div className="text-slate-400 text-xs">Denne runden</div>
                    <div className="text-yellow-400 font-black text-2xl">{myResult.roundScore.total} <span className="text-slate-500 font-normal text-base">/ 8000</span></div>
                  </div>
                </div>
              </>
            ) : (
              <p className="text-slate-400 text-center mt-8">Ingen svar registrert.</p>
            )
          ) : (
            roundResults.map((r, i) => {
              const isMe = r.playerId === socket?.id;
              const prevRank = prevRankingsRef.current.get(r.playerId) ?? null;
              const delta = prevRank !== null ? prevRank - (i + 1) : null;
              return (
                <div key={r.playerId} className={`flex items-center gap-3 rounded-xl px-4 py-3 backdrop-blur-sm ${isMe ? "bg-blue-900/70 border border-blue-500" : "bg-black/50"}`}>
                  <span className="text-xl w-8 shrink-0 text-center">
                    {i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : <span className="text-slate-500 font-mono text-sm">#{i + 1}</span>}
                  </span>
                  <span className={`font-bold flex-1 truncate ${isMe ? "text-blue-200" : "text-white"}`}>{r.name}{isMe && " (deg)"}</span>
                  {delta !== null && (
                    <span className={`text-xs font-bold shrink-0 ${delta > 0 ? "text-green-400" : delta < 0 ? "text-red-400" : "text-slate-500"}`}>
                      {delta > 0 ? `↑${delta}` : delta < 0 ? `↓${Math.abs(delta)}` : "—"}
                    </span>
                  )}
                  <div className="text-right shrink-0">
                    <div className={`font-black text-xl ${isMe ? "text-blue-200" : "text-yellow-400"}`}>{r.totalScore}</div>
                    <div className="text-slate-500 text-xs">+{r.roundScore.total} denne runden</div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="shrink-0 px-4 py-3 text-center border-t border-slate-700">
          <p className="text-slate-500 text-sm animate-pulse">
            {isLastRound ? "Venter på at admin viser sluttresultater..." : "Venter på neste runde..."}
          </p>
        </div>
      </main>
    );
  }

  return (
    <main className="flex flex-col h-dvh overflow-hidden">
      {/* ── HUD header — above the photo, timer fill as background ── */}
      <div className="shrink-0 relative overflow-hidden">
        {/* Depleting timer fill — baby blue, behind content */}
        {timerSeconds > 0 && status === "round_active" && (
          <div
            className={`absolute inset-0 transition-all duration-1000 ${timeLeft <= 10 ? "bg-red-500" : "bg-sky-400"}`}
            style={{ width: `${(timeLeft / timerSeconds) * 100}%` }}
          />
        )}
        {/* Dark base so unfilled area is visible, content sits on top */}
        <div className="absolute inset-0 bg-slate-900" style={{ zIndex: -1 }} />
        <div className="relative flex items-center justify-between px-4 py-3">
          <span className="text-white font-bold text-sm drop-shadow">Runde {roundIndex + 1} / {totalRounds}</span>
          {timerSeconds > 0 && status === "round_active" && (
            <span className={`font-black text-xl tabular-nums drop-shadow ${timeLeft <= 10 ? "text-red-100" : "text-white"}`}>{timeLeft}s</span>
          )}
          {submitted && status === "round_active" && (
            <span className="text-green-300 font-bold text-sm drop-shadow">Svar sendt ✓</span>
          )}
        </div>
      </div>

      {/* ── Media (fills remaining space) ── */}
      <div key={`round-${roundIndex}`} className="page-transition relative flex-1 min-h-0 bg-black overflow-hidden">
        {mediaUrl && (
          mediaType === "image" ? (
            <img src={mediaUrl} alt="Guess this" className="absolute inset-0 w-full h-full object-contain" />
          ) : (
            <video src={mediaUrl} className="absolute inset-0 w-full h-full object-contain" autoPlay loop muted playsInline />
          )
        )}

        {/* Map overlay — sits on top of the image, anchored to bottom of media area */}
        {mapOpen && (
          <div className="absolute inset-x-0 bottom-0 h-56 z-20 border-t border-slate-600/80">
            <GameMap
              guessLat={guessLat}
              guessLng={guessLng}
              correctLat={null}
              correctLng={null}
              onPick={(lat, lng) => {
                if (status === "round_active" && !submitted) {
                  setGuessLat(lat);
                  setGuessLng(lng);
                }
              }}
              disabled={status !== "round_active" || submitted}
            />
          </div>
        )}
      </div>

      {/* ── Bottom panel (fixed height, never scrolls the page) ── */}
      <div className="shrink-0 bg-slate-900 border-t border-slate-700">
        {/* Map toggle row */}
        <div className="flex items-center justify-between px-4 py-2 border-b border-slate-700/60">
          <button
            onClick={() => setMapOpen((v) => !v)}
            className="flex items-center gap-2 text-white text-base font-black tracking-widest transition-colors"
          >
            <span>🗺️</span>
            <span>{mapOpen ? "SKJUL KART" : "VIS KART"}</span>
            {guessLat != null && status === "round_active" && (
              <span className="text-green-400 text-xs">📍</span>
            )}
          </button>
        </div>

        {/* Year + Month + Submit */}
        {status === "round_active" && (
          <div className="flex flex-col gap-2 px-4 py-3">
            <div className="flex gap-2">
              <div className="flex flex-col gap-1 flex-1">
                <label className="text-xs text-slate-400 font-semibold uppercase tracking-wide">År</label>
                <input
                  type="number"
                  value={guessYear}
                  onChange={(e) => setGuessYear(Number(e.target.value))}
                  disabled={submitted}
                  min={1800}
                  max={new Date().getFullYear()}
                  className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white text-base focus:outline-none focus:border-blue-500 disabled:opacity-50 w-full"
                />
              </div>
              <div className="flex flex-col gap-1 flex-1">
                <label className="text-xs text-slate-400 font-semibold uppercase tracking-wide">Måned</label>
                <select
                  value={guessMonth}
                  onChange={(e) => setGuessMonth(Number(e.target.value))}
                  disabled={submitted}
                  className="bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white text-base focus:outline-none focus:border-blue-500 disabled:opacity-50 w-full"
                >
                  {MONTHS.map((m, i) => (
                    <option key={i} value={i + 1}>{m}</option>
                  ))}
                </select>
              </div>
            </div>
            <button
              onClick={submitGuess}
              disabled={submitted}
              className="bg-blue-600 hover:bg-blue-500 disabled:bg-slate-700 disabled:text-slate-500 text-white font-black text-lg rounded-xl py-3 transition-colors"
            >
              {submitted ? "Svar sendt ✓" : "Send svar"}
            </button>
          </div>
        )}

      </div>
    </main>
  );
}
