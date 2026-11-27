"use client";

import { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import type { MediaItem } from "@/lib/protocol";
import { MONTHS } from "@/lib/months";

const PickMap = dynamic(() => import("@/components/maps/PickMap"), { ssr: false });

interface Pack {
  slug: string;
  name: string;
  count: number;
}

export function missingAnswers(m: MediaItem): string[] {
  const out = [];
  if (m.lat === null || m.lng === null) out.push("sted");
  if (m.year === null) out.push("år");
  if (m.month === null) out.push("måned");
  return out;
}

export default function MediaManager({
  media, onChange, pin,
}: { media: MediaItem[]; onChange: (update: (prev: MediaItem[]) => MediaItem[]) => void; pin: string }) {
  const [packs, setPacks] = useState<Pack[]>([]);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [notice, setNotice] = useState("");
  const [dragging, setDragging] = useState(false);
  const [openMap, setOpenMap] = useState<string | null>(null);
  const [packName, setPackName] = useState("");

  const headers = { "x-admin-pin": pin };

  const loadPacks = useCallback(() => {
    fetch("/api/presets", { headers: { "x-admin-pin": pin } })
      .then((r) => (r.ok ? r.json() : []))
      .then(setPacks)
      .catch(() => {});
  }, [pin]);

  useEffect(loadPacks, [loadPacks]);

  async function upload(files: File[]) {
    if (files.length === 0) return;
    setNotice("");
    setProgress({ done: 0, total: files.length });
    const added: MediaItem[] = [];
    const skipped: string[] = [];
    // One file per request: shows progress, and one bad file doesn't sink the batch.
    for (const [i, file] of files.entries()) {
      const body = new FormData();
      body.append("file", file);
      try {
        const res = await fetch("/api/upload", { method: "POST", body, headers });
        const data = (await res.json()) as { items?: MediaItem[]; skipped?: string[]; error?: string };
        if (!res.ok) throw new Error(data.error);
        added.push(...(data.items ?? []));
        skipped.push(...(data.skipped ?? []));
      } catch {
        skipped.push(file.name);
      }
      setProgress({ done: i + 1, total: files.length });
    }
    setProgress(null);
    onChange((prev) => [...prev, ...added]);

    const fromPhoto = added.filter((m) => m.lat !== null || m.year !== null).length;
    const parts = [];
    if (fromPhoto > 0) parts.push(`${fromPhoto} av ${added.length} hadde sted eller dato i bildet – sjekk at det stemmer.`);
    if (skipped.length > 0) parts.push(`Kunne ikke bruke: ${skipped.join(", ")}`);
    setNotice(parts.join(" "));
  }

  async function loadPack(slug: string) {
    const res = await fetch(`/api/preset/${slug}`, { headers });
    if (!res.ok) return setNotice("Fant ikke pakken");
    const data = (await res.json()) as { items: MediaItem[] };
    onChange((prev) => {
      const have = new Set(prev.map((m) => m.id));
      return [...prev, ...data.items.filter((m) => !have.has(m.id))];
    });
  }

  async function savePack() {
    const res = await fetch("/api/save-preset", {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ name: packName, items: media }),
    });
    const data = await res.json();
    setNotice(res.ok ? `Lagret «${packName.trim()}» med ${data.count} bilder.` : data.error);
    if (res.ok) {
      setPackName("");
      loadPacks();
    }
  }

  function update(id: string, patch: Partial<MediaItem>) {
    onChange((prev) => prev.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  }

  function move(index: number, by: number) {
    onChange((prev) => {
      const next = [...prev];
      const [item] = next.splice(index, 1);
      next.splice(index + by, 0, item);
      return next;
    });
  }

  function shuffle() {
    onChange((prev) => {
      const next = [...prev];
      for (let i = next.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [next[i], next[j]] = [next[j], next[i]];
      }
      return next;
    });
  }

  /** The nearest earlier pin, so the next photo from the same trip starts zoomed in there. */
  function hintFor(index: number) {
    for (let i = index - 1; i >= 0; i--) {
      const m = media[i];
      if (m.lat !== null && m.lng !== null) return { lat: m.lat, lng: m.lng };
    }
    return null;
  }

  const input = "bg-slate-700 border border-slate-600 rounded-lg px-3 py-1.5 text-white text-sm focus:outline-none focus:border-blue-500";

  return (
    <div className="flex flex-col gap-4">
      <label
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          upload(Array.from(e.dataTransfer.files));
        }}
        className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-colors flex flex-col items-center gap-1 ${
          dragging ? "border-blue-500 bg-blue-500/10" : "border-slate-600 hover:border-blue-500"
        }`}
      >
        <span className="text-3xl">📷</span>
        <span className="text-white font-semibold">Slipp bilder og videoer her</span>
        <span className="text-slate-400 text-sm">eller klikk for å velge. Sted og dato hentes fra bildet når det finnes.</span>
        <input
          type="file"
          multiple
          accept="image/*,video/*,.heic,.heif"
          className="hidden"
          onChange={(e) => {
            upload(Array.from(e.target.files ?? []));
            e.target.value = "";
          }}
        />
      </label>

      {progress && (
        <div className="flex flex-col gap-1">
          <div className="h-2 bg-slate-700 rounded-full overflow-hidden">
            <div className="h-full bg-blue-500 transition-all" style={{ width: `${(progress.done / progress.total) * 100}%` }} />
          </div>
          <p className="text-blue-300 text-sm text-center">Laster opp {progress.done} / {progress.total}…</p>
        </div>
      )}
      {notice && <p className="text-amber-300 text-sm">{notice}</p>}

      {packs.length > 0 && (
        <div className="flex flex-col gap-2">
          <div className="text-slate-400 text-xs uppercase tracking-wide font-semibold">Lagrede pakker</div>
          <div className="flex flex-wrap gap-2">
            {packs.map((p) => (
              <button
                key={p.slug}
                onClick={() => loadPack(p.slug)}
                className="bg-slate-700 hover:bg-slate-600 text-white rounded-xl px-4 py-2 text-left border border-slate-600 hover:border-blue-500 transition-colors"
              >
                <div className="font-bold text-sm">{p.name}</div>
                <div className="text-slate-400 text-xs">{p.count} bilder/videoer</div>
              </button>
            ))}
          </div>
        </div>
      )}

      {media.length > 0 && (
        <>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="text-white font-bold">{media.length} runder</div>
            <div className="flex gap-2">
              <button onClick={shuffle} className="bg-slate-700 hover:bg-slate-600 text-white text-sm font-semibold rounded-lg px-3 py-1.5">
                🔀 Stokk
              </button>
              <button onClick={() => onChange(() => [])} className="text-red-400 hover:text-red-300 text-sm px-2">
                Fjern alle
              </button>
            </div>
          </div>

          <ol className="flex flex-col gap-3">
            {media.map((item, idx) => {
              const missing = missingAnswers(item);
              const mapOpen = openMap === item.id;
              return (
                <li key={item.id} className={`bg-slate-700/60 rounded-xl overflow-hidden border ${missing.length ? "border-amber-500/50" : "border-transparent"}`}>
                  <div className="flex gap-3 p-3">
                    <div className="flex flex-col items-center gap-1 shrink-0">
                      <button onClick={() => move(idx, -1)} disabled={idx === 0} className="text-slate-400 hover:text-white disabled:opacity-20 leading-none" aria-label="Flytt opp">▲</button>
                      <span className="text-slate-400 font-mono text-xs">{idx + 1}</span>
                      <button onClick={() => move(idx, 1)} disabled={idx === media.length - 1} className="text-slate-400 hover:text-white disabled:opacity-20 leading-none" aria-label="Flytt ned">▼</button>
                    </div>

                    <div className="w-28 h-20 shrink-0 rounded-lg overflow-hidden bg-slate-800">
                      {item.type === "image" ? (
                        <img src={item.url} alt="" className="w-full h-full object-cover" loading="lazy" />
                      ) : (
                        <video src={item.url} className="w-full h-full object-cover" muted preload="metadata" />
                      )}
                    </div>

                    <div className="flex flex-col gap-2 flex-1 min-w-0">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-white text-sm font-semibold truncate">{item.label}</span>
                        <button
                          onClick={() => onChange((prev) => prev.filter((m) => m.id !== item.id))}
                          className="text-slate-400 hover:text-red-400 text-lg leading-none shrink-0"
                          aria-label="Fjern"
                        >
                          ×
                        </button>
                      </div>
                      <div className="flex gap-2 flex-wrap items-center">
                        <input
                          type="number"
                          placeholder="År"
                          value={item.year ?? ""}
                          onChange={(e) => update(item.id, { year: e.target.value ? Number(e.target.value) : null })}
                          className={`${input} w-24`}
                        />
                        <select
                          value={item.month ?? ""}
                          onChange={(e) => update(item.id, { month: e.target.value ? Number(e.target.value) : null })}
                          className={input}
                        >
                          <option value="">Måned</option>
                          {MONTHS.map((m, i) => (
                            <option key={m} value={i + 1}>{m}</option>
                          ))}
                        </select>
                        <button
                          onClick={() => setOpenMap(mapOpen ? null : item.id)}
                          className={`text-sm px-3 py-1.5 rounded-lg font-semibold transition-colors ${
                            mapOpen ? "bg-blue-800 text-blue-100" : item.lat !== null ? "bg-slate-600 text-green-300 hover:bg-slate-500" : "bg-blue-600 text-white hover:bg-blue-500"
                          }`}
                        >
                          {mapOpen ? "Skjul kart" : item.lat !== null ? "📍 Sted satt" : "📍 Sett sted"}
                        </button>
                      </div>
                      {missing.length > 0 && <div className="text-amber-300 text-xs">Mangler {missing.join(", ")}</div>}
                      {item.label.toLowerCase().endsWith(".mov") && (
                        <div className="text-amber-300 text-xs">.mov spilles ofte ikke av på Android – bruk .mp4 om du kan.</div>
                      )}
                    </div>
                  </div>

                  {mapOpen && (
                    <div className="px-3 pb-3">
                      <div className="h-72 rounded-lg overflow-hidden">
                        <PickMap
                          lat={item.lat}
                          lng={item.lng}
                          hint={hintFor(idx)}
                          color="#16a34a"
                          onPick={(lat, lng) => update(item.id, { lat, lng })}
                        />
                      </div>
                      <p className="text-slate-400 text-xs mt-2">Klikk på kartet der bildet er tatt.</p>
                    </div>
                  )}
                </li>
              );
            })}
          </ol>

          <form
            onSubmit={(e) => { e.preventDefault(); savePack(); }}
            className="flex gap-2 items-center bg-slate-700/40 rounded-xl p-3"
          >
            <input
              value={packName}
              onChange={(e) => setPackName(e.target.value)}
              placeholder="Navn på pakken, f.eks. 17. mai 2026"
              className={`${input} flex-1 min-w-0`}
            />
            <button disabled={!packName.trim()} className="bg-purple-600 hover:bg-purple-500 disabled:opacity-40 text-white text-sm font-bold rounded-lg px-4 py-1.5 shrink-0">
              Lagre som pakke
            </button>
          </form>
        </>
      )}
    </div>
  );
}
