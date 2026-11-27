/** The 3-2-1 before each round. */
export default function Countdown({ round, secondsLeft }: { round: number; secondsLeft: number }) {
  const face = secondsLeft >= 3 ? "3" : secondsLeft === 2 ? "✌️" : "🤫";
  return (
    <div className="flex flex-col items-center justify-center gap-4 h-full">
      <div className="text-slate-400 text-lg font-semibold uppercase tracking-widest">Runde {round + 1} starter om</div>
      <div key={face} className="page-transition text-[10rem] leading-none">{face}</div>
    </div>
  );
}
