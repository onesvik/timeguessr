"use client";

import { useState } from "react";
import dynamic from "next/dynamic";

const AdminMap = dynamic(() => import("@/components/AdminMap"), { ssr: false });

const MONTHS = [
  "January","February","March","April","May","June",
  "July","August","September","October","November","December",
];

interface PresetItem {
  filename: string;
  url: string;
  type: "image" | "video";
  year: number | null;
  month: number | null;
  lat: number | null;
  lng: number | null;
}

const IMAGE_EXTS = new Set(["jpg","jpeg","png","gif","webp","avif"]);
const VIDEO_EXTS = new Set(["mp4","mov","webm","mkv"]);

function slugify(name: string) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

export default function PresetMaker({ onSaved }: { onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [presetName, setPresetName] = useState("");
  const [items, setItems] = useState<PresetItem[]>([]);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const slug = slugify(presetName || "my-preset");

  async function handleUpload(files: FileList) {
    if (!presetName.trim()) {
      alert("Skriv inn et pakkenavn først");
      return;
    }
    setUploading(true);
    for (const file of Array.from(files)) {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(`/api/upload?preset=${encodeURIComponent(slug)}`, {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
      const type = VIDEO_EXTS.has(ext) ? "video" : IMAGE_EXTS.has(ext) ? "image" : "image";
      setItems((prev) => {
        if (prev.some((i) => i.filename === file.name)) return prev; // skip duplicate
        return [...prev, {
          filename: file.name,
          url: data.url,
          type,
          year: null,
          month: null,
          lat: null,
          lng: null,
        }];
      });
    }
    setUploading(false);
  }

  function updateItem(filename: string, patch: Partial<PresetItem>) {
    setItems((prev) => prev.map((i) => i.filename === filename ? { ...i, ...patch } : i));
  }

  function removeItem(filename: string) {
    setItems((prev) => prev.filter((i) => i.filename !== filename));
    if (selectedId === filename) setSelectedId(null);
  }

  async function savePreset() {
    if (!presetName.trim() || items.length === 0) return;
    setSaving(true);
    setSavedMsg("");
    const res = await fetch("/api/save-preset", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        slug,
        name: presetName.trim(),
        items: items.map(({ filename, year, month, lat, lng }) => ({ filename, year, month, lat, lng })),
      }),
    });
    setSaving(false);
    if (res.ok) {
      setSavedMsg(`Lagret som "${presetName}"!`);
      onSaved(); // refresh preset list
    } else {
      const err = await res.json();
      setSavedMsg(`Feil: ${err.error}`);
    }
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="w-full border-2 border-dashed border-slate-600 hover:border-purple-500 text-slate-400 hover:text-purple-400 rounded-xl py-4 font-semibold transition-colors"
      >
        + Lag ny pakke
      </button>
    );
  }

  return (
    <div className="bg-slate-800 rounded-xl p-6 flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <h2 className="text-white font-bold text-xl">Lag pakke</h2>
        <button onClick={() => setOpen(false)} className="text-slate-400 hover:text-white text-sm">
          Lukk ✕
        </button>
      </div>

      {/* Preset name */}
      <div className="flex flex-col gap-1">
        <label className="text-xs text-slate-400 font-semibold uppercase tracking-wide">Pakkenavn</label>
        <input
          type="text"
          value={presetName}
          onChange={(e) => setPresetName(e.target.value)}
          placeholder="f.eks. 17. mai 2025"
          className="bg-slate-700 border border-slate-600 rounded-lg px-4 py-2 text-white focus:outline-none focus:border-purple-500"
        />
        {presetName && (
          <span className="text-slate-500 text-xs">Lagret som mappe: <code className="text-slate-400">{slug}</code></span>
        )}
      </div>

      {/* Upload */}
      <label className="border-2 border-dashed border-slate-600 hover:border-purple-500 rounded-xl p-6 text-center cursor-pointer transition-colors flex flex-col items-center gap-2">
        <span className="text-3xl">📁</span>
        <span className="text-white font-semibold text-sm">Slipp bilder og videoer her</span>
        <span className="text-slate-400 text-xs">eller klikk for å bla</span>
        <input
          type="file"
          multiple
          accept="image/*,video/*"
          className="hidden"
          onChange={(e) => e.target.files && handleUpload(e.target.files)}
        />
      </label>
      {uploading && <p className="text-purple-400 text-sm animate-pulse text-center">Laster opp...</p>}

      {/* Items */}
      {items.length > 0 && (
        <div className="flex flex-col gap-4">
          {items.map((item, idx) => (
            <div
              key={item.filename}
              className={`bg-slate-700 rounded-xl overflow-hidden border-2 transition-colors ${
                selectedId === item.filename ? "border-purple-500" : "border-transparent"
              }`}
            >
              <div className="flex gap-4 p-4">
                {/* Thumbnail */}
                <div
                  className="w-20 h-14 shrink-0 rounded-lg overflow-hidden cursor-pointer bg-slate-600"
                  onClick={() => setSelectedId(selectedId === item.filename ? null : item.filename)}
                >
                  {item.type === "image" ? (
                    <img src={item.url} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <video src={item.url} className="w-full h-full object-cover" />
                  )}
                </div>

                <div className="flex flex-col gap-2 flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-white text-sm font-semibold truncate">
                      #{idx + 1} {item.filename}
                    </span>
                    <button onClick={() => removeItem(item.filename)} className="text-red-400 hover:text-red-300 text-xs shrink-0">
                      Fjern
                    </button>
                  </div>

                  <div className="flex gap-2 flex-wrap">
                    <input
                      type="number"
                      placeholder="Year"
                      value={item.year ?? ""}
                      onChange={(e) => updateItem(item.filename, { year: e.target.value ? Number(e.target.value) : null })}
                      className="bg-slate-600 border border-slate-500 rounded px-3 py-1 text-white text-sm w-24 focus:outline-none focus:border-purple-500"
                    />
                    <select
                      value={item.month ?? ""}
                      onChange={(e) => updateItem(item.filename, { month: e.target.value ? Number(e.target.value) : null })}
                      className="bg-slate-600 border border-slate-500 rounded px-3 py-1 text-white text-sm focus:outline-none focus:border-purple-500"
                    >
                      <option value="">Måned</option>
                      {MONTHS.map((m, i) => (
                        <option key={i} value={i + 1}>{m}</option>
                      ))}
                    </select>
                  </div>

                  <button
                    onClick={() => setSelectedId(selectedId === item.filename ? null : item.filename)}
                    className={`text-xs px-3 py-1 rounded-lg font-semibold transition-colors w-fit ${
                      selectedId === item.filename
                        ? "bg-purple-700 text-purple-200"
                        : item.lat != null
                        ? "bg-slate-600 text-green-400 hover:bg-slate-500"
                        : "bg-purple-600 text-white hover:bg-purple-500"
                    }`}
                  >
                    {selectedId === item.filename
                      ? "▲ Skjul kart"
                      : item.lat != null
                      ? `📍 ${item.lat.toFixed(4)}, ${item.lng?.toFixed(4)}`
                      : "📍 Sett sted"}
                  </button>
                </div>
              </div>

              {/* Inline map */}
              {selectedId === item.filename && (
                <div className="px-4 pb-4 flex flex-col gap-2">
                  <div className="h-64 rounded-lg overflow-hidden">
                    <AdminMap
                      lat={item.lat}
                      lng={item.lng}
                      onPick={(lat, lng) => updateItem(item.filename, { lat, lng })}
                    />
                  </div>
                  <p className="text-slate-400 text-xs">Klikk på kartet for å sette riktig sted</p>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Save */}
      {items.length > 0 && (
        <div className="flex flex-col gap-2">
          <button
            onClick={savePreset}
            disabled={saving || !presetName.trim()}
            className="bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white font-bold rounded-xl py-3 transition-colors"
          >
            {saving ? "Lagrer..." : `Lagre pakke "${presetName || "…"}"`}
          </button>
          {savedMsg && (
            <p className={`text-sm text-center ${savedMsg.startsWith("Error") ? "text-red-400" : "text-green-400"}`}>
              {savedMsg}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
