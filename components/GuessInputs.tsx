"use client";

import { MONTHS_SHORT } from "@/lib/months";

export function YearPicker({
  value, onChange, range, disabled,
}: { value: number; onChange: (y: number) => void; range: [number, number]; disabled?: boolean }) {
  const [lo, hi] = range;
  const set = (y: number) => onChange(Math.min(hi, Math.max(lo, y)));
  const btn = "w-11 h-11 rounded-xl bg-slate-800 border border-slate-600 text-white text-2xl font-bold active:bg-slate-700 disabled:opacity-40";
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center gap-2">
        <button type="button" className={btn} onClick={() => set(value - 1)} disabled={disabled || value <= lo} aria-label="Ett år tidligere">−</button>
        <div className="flex-1 text-center text-3xl font-black font-mono text-white tabular-nums">{value}</div>
        <button type="button" className={btn} onClick={() => set(value + 1)} disabled={disabled || value >= hi} aria-label="Ett år senere">+</button>
      </div>
      <input
        type="range"
        min={lo}
        max={hi}
        value={value}
        onChange={(e) => set(Number(e.target.value))}
        disabled={disabled}
        aria-label="År"
        className="w-full accent-blue-500"
      />
    </div>
  );
}

export function MonthPicker({
  value, onChange, disabled,
}: { value: number; onChange: (m: number) => void; disabled?: boolean }) {
  return (
    <div className="grid grid-cols-6 gap-1" role="radiogroup" aria-label="Måned">
      {MONTHS_SHORT.map((m, i) => (
        <button
          key={m}
          type="button"
          role="radio"
          aria-checked={value === i + 1}
          disabled={disabled}
          onClick={() => onChange(i + 1)}
          className={`py-1.5 rounded-lg text-sm font-bold capitalize transition-colors disabled:opacity-50 ${
            value === i + 1 ? "bg-blue-600 text-white" : "bg-slate-800 text-slate-300 active:bg-slate-700"
          }`}
        >
          {m}
        </button>
      ))}
    </div>
  );
}
