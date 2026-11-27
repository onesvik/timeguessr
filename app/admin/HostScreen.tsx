"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import type { Socket } from "socket.io-client";
import MediaManager, { missingAnswers } from "@/components/admin/MediaManager";
import Countdown from "@/components/Countdown";
import JoinCard from "@/components/JoinCard";
import { FinalStandings, RoundStandings } from "@/components/Standings";
import { playerColor } from "@/lib/colors";
import { MONTHS } from "@/lib/months";
import { TIMER_CHOICES, type MediaItem, type RoomState } from "@/lib/protocol";
import { HOST_KEY, load, PIN_KEY, remove, save, type HostSession } from "@/lib/storage";
import { useRoom, useTicker } from "@/lib/useRoom";

const ResultMap = dynamic(() => import("@/components/maps/ResultMap"), { ssr: false });

type Room = ReturnType<typeof useRoom>;

const button = "font-bold rounded-xl px-5 py-2.5 transition-colors disabled:opacity-40 disabled:cursor-not-allowed";

export default function HostScreen() {
  const [pinRequired, setPinRequired] = useState<boolean | null>(null);
  const [pin, setPin] = useState(() => load<string>(PIN_KEY) ?? "");
  const [session, setSession] = useState<HostSession | null>(null);
  const [resuming, setResuming] = useState(true);
  const [media, setMedia] = useState<MediaItem[]>([]);
  const mediaRef = useRef<MediaItem[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/host-info")
      .then((r) => r.json())
      .then((info: { pinRequired: boolean }) => setPinRequired(info.pinRequired))
      .catch(() => setPinRequired(false));
  }, []);

  // Refreshing or losing WiFi on the host screen picks the same room back up.
  const room = useRoom((socket: Socket) => {
    const saved = load<HostSession>(HOST_KEY);
    if (!saved) return setResuming(false);
    socket.emit("host:resume", saved, (res: { ok: true; media: MediaItem[] } | { ok: false; error: string }) => {
      setResuming(false);
      if (!res.ok) {
        remove(HOST_KEY);
        setSession(null);
        return;
      }
      setSession(saved);
      // Edits made while offline are newer than the server's copy; otherwise take the server's.
      if (mediaRef.current.length > 0) socket.emit("host:media", { media: mediaRef.current });
      else {
        mediaRef.current = res.media;
        setMedia(res.media);
      }
    });
  });

  function changeMedia(update: (prev: MediaItem[]) => MediaItem[]) {
    const next = update(mediaRef.current);
    mediaRef.current = next;
    setMedia(next);
    room.emit("host:media", { media: next });
  }

  async function create() {
    setError("");
    const res = await room.request("host:create", { pin });
    if (!res.ok) {
      setError(res.error);
      if (res.error === "Feil PIN") {
        setPin("");
        remove(PIN_KEY);
      }
      return;
    }
    const s: HostSession = { code: String(res.code), hostToken: String(res.hostToken) };
    save(HOST_KEY, s);
    setSession(s);
    mediaRef.current = [];
    setMedia([]);
  }

  function close() {
    if (!confirm("Stenge rommet? Alle spillerne blir kastet ut.")) return;
    room.emit("host:close");
    remove(HOST_KEY);
    setSession(null);
    mediaRef.current = [];
    setMedia([]);
  }

  const { state } = room;
  const live = session && state && state.code === session.code && state.host ? state : null;

  if (room.closed) {
    return (
      <Centered>
        <h1 className="text-3xl font-black text-white">Rommet er stengt</h1>
        <button onClick={() => { remove(HOST_KEY); location.reload(); }} className={`${button} bg-blue-600 hover:bg-blue-500 text-white`}>
          Lag et nytt rom
        </button>
      </Centered>
    );
  }

  if (pinRequired === null || resuming) return <Centered><p className="text-slate-400">Laster…</p></Centered>;

  if (!live) {
    if (pinRequired && !pin) return <PinGate error={error} onPin={(p) => { setPin(p); save(PIN_KEY, p); setError(""); }} />;
    return (
      <Centered>
        <h1 className="text-5xl font-black text-white">TurGuessr</h1>
        <p className="text-slate-400">Lag et rom. Spillerne blir med fra mobilen med QR-koden.</p>
        <button onClick={create} className={`${button} bg-blue-600 hover:bg-blue-500 text-white text-xl px-10 py-4`}>
          Opprett rom
        </button>
        {error && <p className="text-red-400">{error}</p>}
      </Centered>
    );
  }

  return (
    <>
      {!room.connected && (
        <div className="fixed top-0 inset-x-0 z-[3000] bg-amber-600 text-white text-sm font-semibold text-center py-1.5">
          Mistet forbindelsen til serveren – kobler til igjen…
        </div>
      )}
      {live.status === "lobby" ? (
        <Lobby state={live} room={room} media={media} onMedia={changeMedia} pin={pin} onClose={close} />
      ) : (
        <Show state={live} room={room} onClose={close} />
      )}
    </>
  );
}

function Centered({ children }: { children: React.ReactNode }) {
  return <main className="page-transition flex flex-col items-center justify-center min-h-dvh gap-6 px-4 text-center">{children}</main>;
}

function PinGate({ error, onPin }: { error: string; onPin: (pin: string) => void }) {
  const [value, setValue] = useState("");
  return (
    <Centered>
      <h1 className="text-3xl font-black text-white">Vert-PIN</h1>
      <form onSubmit={(e) => { e.preventDefault(); onPin(value); }} className="flex flex-col gap-3 w-full max-w-xs">
        <input
          type="password"
          inputMode="numeric"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoFocus
          className="bg-slate-700 border border-slate-600 rounded-lg px-4 py-3 text-white text-2xl text-center tracking-widest focus:outline-none focus:border-blue-500"
        />
        <button disabled={!value} className={`${button} bg-blue-600 hover:bg-blue-500 text-white`}>Fortsett</button>
        {error && <p className="text-red-400 text-sm">{error}</p>}
      </form>
    </Centered>
  );
}

function Lobby({ state, room, media, onMedia, pin, onClose }: {
  state: RoomState; room: Room; media: MediaItem[]; onMedia: (u: (prev: MediaItem[]) => MediaItem[]) => void; pin: string; onClose: () => void;
}) {
  const incomplete = media.filter((m) => missingAnswers(m).length > 0).length;
  const online = state.players.filter((p) => p.connected).length;

  function start() {
    if (incomplete > 0 && !confirm(`${incomplete} av ${media.length} runder mangler svar. Det gir 0 poeng for den delen. Starte likevel?`)) return;
    room.emit("host:start");
  }

  return (
    <main className="page-transition min-h-dvh px-4 py-6 max-w-6xl mx-auto w-full flex flex-col gap-6">
      <header className="flex items-center justify-between gap-4">
        <h1 className="text-3xl font-black text-white">TurGuessr <span className="text-slate-500 font-semibold text-lg">· vert</span></h1>
        <button onClick={onClose} className="text-slate-400 hover:text-red-400 text-sm underline">Steng rom</button>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] items-start">
        <section className="flex flex-col gap-4 lg:sticky lg:top-6">
          <JoinCard code={state.code} />

          <div className="bg-slate-800 rounded-2xl p-5 flex flex-col gap-3">
            <div className="text-slate-400 text-xs uppercase tracking-wide font-semibold">
              Spillere ({online}{online !== state.players.length ? ` av ${state.players.length}` : ""})
            </div>
            {state.players.length === 0 ? (
              <p className="text-slate-500 text-sm">Ingen enda. Be folk skanne QR-koden.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {state.players.map((p) => (
                  <span key={p.id} className={`flex items-center gap-2 bg-slate-700 text-white pl-3 pr-1.5 py-1 rounded-full text-sm font-semibold ${p.connected ? "" : "opacity-40"}`}>
                    <span className="w-2.5 h-2.5 rounded-full" style={{ background: playerColor(p.id) }} />
                    {p.name}
                    <button onClick={() => room.emit("host:kick", { playerId: p.id })} className="text-slate-400 hover:text-red-400 px-1" aria-label={`Fjern ${p.name}`}>
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="bg-slate-800 rounded-2xl p-5 flex flex-col gap-3">
            <div className="text-slate-400 text-xs uppercase tracking-wide font-semibold">Tid per runde</div>
            <div className="flex flex-wrap gap-2">
              {TIMER_CHOICES.map((s) => (
                <button
                  key={s}
                  onClick={() => room.emit("host:timer", { seconds: s })}
                  className={`px-4 py-2 rounded-lg font-bold text-sm transition-colors ${state.timerSeconds === s ? "bg-blue-600 text-white" : "bg-slate-700 text-slate-300 hover:bg-slate-600"}`}
                >
                  {s === 0 ? "Ingen" : `${s} s`}
                </button>
              ))}
            </div>
          </div>

          <button
            onClick={start}
            disabled={media.length === 0 || online === 0}
            className={`${button} bg-green-600 hover:bg-green-500 text-white text-xl py-4`}
          >
            {media.length === 0 ? "Legg til bilder først" : online === 0 ? "Venter på spillere…" : `Start spill (${media.length} runder)`}
          </button>
        </section>

        <section className="bg-slate-800 rounded-2xl p-5">
          <MediaManager media={media} onChange={onMedia} pin={pin} />
        </section>
      </div>
    </main>
  );
}

/** What runs on the TV during the game, with the host's controls. */
function Show({ state, room, onClose }: { state: RoomState; room: Room; onClose: () => void }) {
  useTicker(state.status === "round_active");
  const now = room.serverNow();
  const counting = state.status === "round_active" && state.startsAt !== null && now < state.startsAt;
  const secondsLeft = state.endsAt ? Math.max(0, Math.ceil((state.endsAt - now) / 1000)) : null;
  const online = state.players.filter((p) => p.connected);
  const answered = online.filter((p) => p.hasGuessed).length;
  const item = state.host?.media[state.round];

  return (
    <main className="h-dvh flex flex-col overflow-hidden">
      <header className="shrink-0 flex items-center justify-between gap-4 px-5 py-3 bg-slate-800 border-b border-slate-700">
        <div className="text-white font-black text-xl">
          {state.status === "finished" ? "Ferdig!" : `Runde ${state.round + 1} / ${state.totalRounds}`}
        </div>
        <div className="text-slate-400 text-sm hidden sm:block">
          Bli med: <span className="font-mono text-yellow-400 font-bold text-lg tracking-widest">{state.code}</span>
        </div>
        <div className="flex items-center gap-2">
          {state.status === "round_active" && !counting && (
            <button onClick={() => room.emit("host:end-round")} className={`${button} bg-amber-600 hover:bg-amber-500 text-white text-sm`}>
              Avslutt runde
            </button>
          )}
          {state.status === "round_results" && (
            <button onClick={() => room.emit("host:next")} className={`${button} ${state.reveal?.isLastRound ? "bg-purple-600 hover:bg-purple-500" : "bg-green-600 hover:bg-green-500"} text-white`}>
              {state.reveal?.isLastRound ? "Vis sluttresultat" : "Neste runde →"}
            </button>
          )}
          {state.status === "finished" && (
            <>
              <button onClick={() => room.emit("host:restart")} className={`${button} bg-green-600 hover:bg-green-500 text-white`}>
                Spill igjen
              </button>
              <button onClick={onClose} className={`${button} bg-slate-700 hover:bg-slate-600 text-white`}>Steng rom</button>
            </>
          )}
        </div>
      </header>

      {counting && state.startsAt && (
        <div className="flex-1">
          <Countdown round={state.round} secondsLeft={Math.ceil((state.startsAt - now) / 1000)} />
        </div>
      )}

      {state.status === "round_active" && !counting && (
        <div className="flex-1 min-h-0 grid lg:grid-cols-[1fr_320px]">
          <div className="relative bg-black min-h-0">
            {state.media?.type === "image" && <img src={state.media.url} alt="" className="absolute inset-0 w-full h-full object-contain" />}
            {state.media?.type === "video" && (
              <video src={state.media.url} className="absolute inset-0 w-full h-full object-contain" autoPlay loop muted playsInline controls />
            )}
          </div>
          <aside className="bg-slate-900 border-l border-slate-700 p-5 flex flex-col gap-5 overflow-y-auto">
            {secondsLeft !== null && (
              <div className={`text-7xl font-black tabular-nums text-center ${secondsLeft <= 10 ? "text-red-400" : "text-white"}`}>{secondsLeft}</div>
            )}
            <div className="text-center">
              <div className="text-4xl font-black text-white">{answered} / {online.length}</div>
              <div className="text-slate-400">har svart</div>
            </div>
            <ul className="flex flex-col gap-1.5">
              {state.players.map((p) => (
                <li key={p.id} className={`flex items-center gap-2 rounded-lg px-3 py-2 bg-slate-800 ${p.connected ? "" : "opacity-40"}`}>
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ background: playerColor(p.id) }} />
                  <span className="text-white font-semibold flex-1 truncate">{p.name}</span>
                  <span className={p.hasGuessed ? "text-green-400" : "text-slate-600"}>{p.hasGuessed ? "✓" : "…"}</span>
                </li>
              ))}
            </ul>
          </aside>
        </div>
      )}

      {state.status === "round_results" && state.reveal && (
        <div className="flex-1 min-h-0 grid lg:grid-cols-[1fr_420px]">
          <div className="min-h-[50dvh]">
            <ResultMap
              answer={state.reveal.correct.lat !== null && state.reveal.correct.lng !== null ? { lat: state.reveal.correct.lat, lng: state.reveal.correct.lng } : null}
              guesses={state.reveal.rows.flatMap((r) =>
                r.score.guess?.lat != null && r.score.guess.lng != null
                  ? [{ id: r.playerId, name: r.name, lat: r.score.guess.lat, lng: r.score.guess.lng, color: playerColor(r.playerId) }]
                  : [],
              )}
            />
          </div>
          <aside className="bg-slate-900 border-l border-slate-700 p-5 flex flex-col gap-4 overflow-y-auto">
            <div className="flex gap-3 items-center bg-slate-800 rounded-xl p-3">
              {state.media?.type === "image" && <img src={state.media.url} alt="" className="w-24 h-16 object-cover rounded-lg shrink-0" />}
              <div className="min-w-0">
                <div className="text-green-400 font-black text-2xl">
                  {state.reveal.correct.month ? `${MONTHS[state.reveal.correct.month - 1]} ` : ""}
                  {state.reveal.correct.year ?? ""}
                </div>
                {item && <div className="text-slate-400 text-sm truncate">{item.label}</div>}
              </div>
            </div>
            <RoundStandings rows={state.reveal.rows} big />
          </aside>
        </div>
      )}

      {state.status === "finished" && state.final && (
        <div className="flex-1 overflow-y-auto">
          <div className="max-w-2xl mx-auto px-4 py-8">
            <FinalStandings rows={state.final} />
          </div>
        </div>
      )}
    </main>
  );
}
