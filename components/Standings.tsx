import type { FinalRow, RevealRow } from "@/lib/protocol";
import { points } from "@/lib/format";

const MEDALS = ["🥇", "🥈", "🥉"];

function Place({ i }: { i: number }) {
  return (
    <span className="text-xl w-8 shrink-0 text-center">
      {i < 3 ? MEDALS[i] : <span className="text-slate-500 font-mono text-sm">#{i + 1}</span>}
    </span>
  );
}

export function RoundStandings({ rows, meId, big = false }: { rows: RevealRow[]; meId?: string; big?: boolean }) {
  return (
    <ol className="flex flex-col gap-2">
      {rows.map((r, i) => {
        const me = r.playerId === meId;
        const delta = r.prevRank !== null ? r.prevRank - (i + 1) : null;
        return (
          <li
            key={r.playerId}
            className={`flex items-center gap-3 rounded-xl ${big ? "px-5 py-3" : "px-4 py-2.5"} ${
              me ? "bg-blue-900/70 border border-blue-500" : "bg-slate-800"
            } ${r.connected ? "" : "opacity-50"}`}
          >
            <Place i={i} />
            <span className={`font-bold flex-1 truncate ${big ? "text-2xl" : ""} ${me ? "text-blue-200" : "text-white"}`}>
              {r.name}
              {me && " (deg)"}
            </span>
            {delta !== null && delta !== 0 && (
              <span className={`text-xs font-bold shrink-0 ${delta > 0 ? "text-green-400" : "text-red-400"}`}>
                {delta > 0 ? `↑${delta}` : `↓${-delta}`}
              </span>
            )}
            <div className="text-right shrink-0">
              <div className={`font-black tabular-nums ${big ? "text-3xl" : "text-xl"} ${me ? "text-blue-200" : "text-yellow-400"}`}>
                {points(r.totalScore)}
              </div>
              <div className="text-slate-400 text-xs">+{points(r.score.total)}</div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

export function FinalStandings({ rows, meId }: { rows: FinalRow[]; meId?: string }) {
  const rounds = rows[0]?.rounds.length ?? 0;
  return (
    <div className="flex flex-col gap-6 w-full">
      {rows[0] && (
        <div className="bg-linear-to-br from-yellow-500/20 to-amber-600/20 border border-yellow-500/40 rounded-2xl p-6 text-center">
          <div className="text-5xl mb-2">🏆</div>
          <div className="text-white font-black text-3xl">{rows[0].name}</div>
          <div className="text-yellow-400 font-bold text-2xl mt-1">{points(rows[0].totalScore)} poeng</div>
        </div>
      )}

      <ol className="flex flex-col gap-2">
        {rows.map((p, i) => (
          <li
            key={p.playerId}
            className={`flex items-center gap-4 rounded-xl px-5 py-3 ${
              p.playerId === meId ? "bg-blue-900/70 border border-blue-500" : "bg-slate-800"
            } ${p.connected ? "" : "opacity-60"}`}
          >
            <Place i={i} />
            <span className="text-white font-bold text-lg flex-1 truncate">
              {p.name}
              {p.playerId === meId && " (deg)"}
            </span>
            <span className="text-yellow-400 font-black text-xl tabular-nums">{points(p.totalScore)}</span>
          </li>
        ))}
      </ol>

      {rounds > 0 && (
        <details className="bg-slate-800 rounded-xl p-4">
          <summary className="text-slate-300 font-semibold cursor-pointer">Runde for runde</summary>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="text-slate-400 border-b border-slate-700">
                  <th className="pb-2 pr-3">Spiller</th>
                  {Array.from({ length: rounds }, (_, i) => (
                    <th key={i} className="pb-2 px-2 text-center">R{i + 1}</th>
                  ))}
                  <th className="pb-2 pl-2 text-center">Totalt</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.playerId} className="border-b border-slate-700/50">
                    <td className="py-2 pr-3 text-white font-medium truncate max-w-32">{p.name}</td>
                    {p.rounds.map((r, i) => (
                      <td key={i} className="py-2 px-2 text-center text-slate-300 tabular-nums">{r === null ? "–" : points(r)}</td>
                    ))}
                    <td className="py-2 pl-2 text-center text-yellow-400 font-bold tabular-nums">{points(p.totalScore)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </div>
  );
}
