"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";

interface RankedPlayer {
  id: string;
  name: string;
  totalScore: number;
  roundScores: Array<{
    roundIndex: number;
    total: number;
    locationScore: number;
    yearScore: number;
    monthScore: number;
    distanceKm: number;
  }>;
}

const MEDALS = ["🥇", "🥈", "🥉"];

export default function ResultsPage() {
  const params = useParams<{ roomCode: string }>();
  const router = useRouter();
  const [rankings, setRankings] = useState<RankedPlayer[]>([]);

  useEffect(() => {
    const stored = sessionStorage.getItem("finalRankings");
    if (stored) {
      setRankings(JSON.parse(stored));
    }
  }, []);

  if (rankings.length === 0) {
    return (
      <main className="page-transition flex flex-col items-center justify-center min-h-screen gap-4">
        <p className="text-slate-400">Ingen resultater funnet.</p>
        <a href="/" className="text-blue-400 underline">Tilbake til start</a>
      </main>
    );
  }

  const winner = rankings[0];

  return (
    <main className="page-transition flex flex-col items-center min-h-screen px-4 py-10 gap-8 max-w-lg mx-auto">
      <div className="text-center">
        <h1 className="text-5xl font-black text-white mb-1">Sluttresultater</h1>
        <p className="text-slate-400 text-lg">Rom: <span className="font-mono text-yellow-400 font-bold">{params?.roomCode}</span></p>
      </div>

      {/* Winner spotlight */}
      <div className="bg-gradient-to-br from-yellow-500/20 to-amber-600/20 border border-yellow-500/40 rounded-2xl p-6 w-full text-center">
        <div className="text-5xl mb-2">🏆</div>
        <div className="text-white font-black text-3xl">{winner.name}</div>
        <div className="text-yellow-400 font-bold text-2xl mt-1">{winner.totalScore.toLocaleString()} pts</div>
      </div>

      {/* Full rankings */}
      <div className="w-full flex flex-col gap-3">
        {rankings.map((player, i) => (
          <div
            key={player.id}
            className={`flex items-center gap-4 rounded-xl px-5 py-4 ${
              i === 0 ? "bg-yellow-500/10 border border-yellow-500/30" :
              i === 1 ? "bg-slate-400/10 border border-slate-400/30" :
              i === 2 ? "bg-orange-700/10 border border-orange-700/30" :
              "bg-slate-800"
            }`}
          >
            <span className="text-2xl w-8 text-center">
              {i < 3 ? MEDALS[i] : <span className="text-slate-500 font-mono text-base">#{i + 1}</span>}
            </span>
            <span className="text-white font-bold text-lg flex-1 truncate">{player.name}</span>
            <span className="text-yellow-400 font-black text-xl tabular-nums">
              {player.totalScore.toLocaleString()}
            </span>
          </div>
        ))}
      </div>

      {/* Per-round breakdown (collapsible) */}
      <details className="w-full bg-slate-800 rounded-xl p-5">
        <summary className="text-slate-300 font-semibold cursor-pointer">Runde for runde</summary>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead>
              <tr className="text-slate-400 border-b border-slate-700">
                <th className="pb-2 pr-4">Spiller</th>
                {rankings[0]?.roundScores?.map((_, i) => (
                  <th key={i} className="pb-2 px-2 text-center">R{i + 1}</th>
                ))}
                <th className="pb-2 pl-2 text-center">Totalt</th>
              </tr>
            </thead>
            <tbody>
              {rankings.map((player) => (
                <tr key={player.id} className="border-b border-slate-700/50">
                  <td className="py-2 pr-4 text-white font-medium truncate max-w-[120px]">{player.name}</td>
                  {(player.roundScores || []).map((rs, i) => (
                    <td key={i} className="py-2 px-2 text-center text-slate-300">{rs.total}</td>
                  ))}
                  <td className="py-2 pl-2 text-center text-yellow-400 font-bold">{player.totalScore}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>

      <button
        onClick={() => router.push("/")}
        className="bg-blue-600 hover:bg-blue-500 text-white font-bold text-lg rounded-xl py-3 px-8 transition-colors"
      >
        Spill igjen
      </button>
    </main>
  );
}
