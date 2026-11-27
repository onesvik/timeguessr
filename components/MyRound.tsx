import type { Reveal, RoundScore } from "@/lib/protocol";
import { MAX_LOCATION, MAX_MONTH, MAX_ROUND, MAX_YEAR } from "@/lib/scoring";
import { distance, points } from "@/lib/format";
import { MONTHS } from "@/lib/months";

function Row({ icon, title, guess, correct, score, max, hit }: {
  icon: string; title: string; guess: string; correct: string | null; score: number; max: number; hit: boolean;
}) {
  return (
    <div className="flex items-center px-4 py-3 gap-4 border-b border-slate-700 last:border-b-0">
      <span className="text-xl shrink-0">{icon}</span>
      <div className="flex-1 min-w-0">
        <div className="text-slate-400 text-xs uppercase tracking-wide mb-0.5">{title}</div>
        <div className="flex gap-4">
          <div>
            <div className="text-slate-500 text-xs">Gjettet</div>
            <div className={`font-black text-lg ${hit ? "text-green-400" : "text-white"}`}>{guess}</div>
          </div>
          {correct !== null && (
            <div>
              <div className="text-slate-500 text-xs">Riktig</div>
              <div className="font-black text-lg text-green-400">{correct}</div>
            </div>
          )}
        </div>
      </div>
      <div className="text-right shrink-0">
        <div className="text-yellow-400 font-black text-xl tabular-nums">{points(score)}</div>
        <div className="text-slate-500 text-xs">/ {points(max)}</div>
      </div>
    </div>
  );
}

/** One player's points for a round, part by part. */
export default function MyRound({ score, correct }: { score: RoundScore; correct: Reveal["correct"] }) {
  const g = score.guess;
  if (!g) return <p className="text-slate-400 text-center mt-8">Du svarte ikke denne runden.</p>;
  return (
    <div className="flex flex-col gap-3">
      <div className="bg-slate-800 rounded-xl overflow-hidden">
        <div className="flex items-center px-4 py-3 gap-4 border-b border-slate-700">
          <span className="text-xl shrink-0">📍</span>
          <div className="flex-1">
            <div className="text-slate-400 text-xs uppercase tracking-wide mb-0.5">Sted</div>
            <div className="text-white font-semibold">{distance(score.distanceKm)}</div>
          </div>
          <div className="text-right shrink-0">
            <div className="text-yellow-400 font-black text-xl tabular-nums">{points(score.location)}</div>
            <div className="text-slate-500 text-xs">/ {points(MAX_LOCATION)}</div>
          </div>
        </div>
        <Row icon="📅" title="År" guess={String(g.year)} correct={correct.year === null ? null : String(correct.year)}
          score={score.year} max={MAX_YEAR} hit={g.year === correct.year} />
        <Row icon="🗓️" title="Måned" guess={MONTHS[g.month - 1]} correct={correct.month === null ? null : MONTHS[correct.month - 1]}
          score={score.month} max={MAX_MONTH} hit={g.month === correct.month} />
      </div>
      <div className="bg-slate-700/40 rounded-xl px-4 py-3 text-right">
        <div className="text-slate-400 text-xs">Denne runden</div>
        <div className="text-yellow-400 font-black text-2xl tabular-nums">
          {points(score.total)} <span className="text-slate-500 font-normal text-base">/ {points(MAX_ROUND)}</span>
        </div>
      </div>
    </div>
  );
}
