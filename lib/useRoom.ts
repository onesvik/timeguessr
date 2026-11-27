"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";
import type { RoomState } from "./protocol";

type Reply = { ok: true; [k: string]: unknown } | { ok: false; error: string };

/**
 * One socket per page. `join` runs on every (re)connect, so a phone that slept or lost WiFi
 * is back in its room without the player doing anything.
 */
export function useRoom(join: (socket: Socket) => void) {
  const [state, setState] = useState<RoomState | null>(null);
  const [connected, setConnected] = useState(false);
  const [closed, setClosed] = useState(false);
  const [kicked, setKicked] = useState(false);
  const socketRef = useRef<Socket | null>(null);
  const offsetRef = useRef(0);
  const joinRef = useRef(join);

  useEffect(() => {
    joinRef.current = join;
  });

  useEffect(() => {
    const s = io();
    socketRef.current = s;
    s.on("connect", () => {
      setConnected(true);
      joinRef.current(s);
    });
    s.on("disconnect", () => setConnected(false));
    s.on("state", (next: RoomState) => {
      offsetRef.current = next.serverNow - Date.now();
      setState(next);
    });
    s.on("room-closed", () => setClosed(true));
    s.on("kicked", () => setKicked(true));

    // A woken phone may hold a socket that looks alive but is dead; check, and reconnect if so.
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      if (!s.connected) return void s.connect();
      s.timeout(3000).emit("sync", {}, (err: unknown) => {
        if (err) {
          s.disconnect();
          s.connect();
        }
      });
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      s.disconnect();
    };
  }, []);

  const emit = useCallback((event: string, payload: object = {}) => {
    socketRef.current?.emit(event, payload);
  }, []);

  const request = useCallback(
    (event: string, payload: object = {}) =>
      new Promise<Reply>((resolve) => {
        const s = socketRef.current;
        if (!s) return resolve({ ok: false, error: "Ikke tilkoblet" });
        s.timeout(8000).emit(event, payload, (err: unknown, res: Reply) =>
          resolve(err ? { ok: false, error: "Fikk ikke svar fra serveren" } : res),
        );
      }),
    [],
  );

  /** Server time in ms, so every phone counts down to the same moment. */
  const serverNow = useCallback(() => Date.now() + offsetRef.current, []);

  return { state, connected, closed, kicked, emit, request, serverNow };
}

/** Re-renders every `ms` while `active`, for countdowns. */
export function useTicker(active: boolean, ms = 250) {
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setTick((t) => t + 1), ms);
    return () => clearInterval(id);
  }, [active, ms]);
}
