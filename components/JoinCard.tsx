"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";

/** Room code and a QR code that opens the join page with the code filled in. */
export default function JoinCard({ code, compact = false }: { code: string; compact?: boolean }) {
  const [local] = useState(() => ["localhost", "127.0.0.1", "::1", "[::1]"].includes(location.hostname));
  const [origin, setOrigin] = useState<string | null>(() => (local ? null : location.origin));
  const [svg, setSvg] = useState("");

  useEffect(() => {
    if (!local) return;
    // The host is on localhost, which phones can't reach; use this machine's network address.
    fetch("/api/host-info")
      .then((r) => r.json())
      .then(({ ips }: { ips: string[] }) => setOrigin(ips[0] ? `http://${ips[0]}:${location.port || 80}` : location.origin))
      .catch(() => setOrigin(location.origin));
  }, [local]);

  const joinUrl = origin ? `${origin}/?code=${code}` : null;

  useEffect(() => {
    if (!joinUrl) return;
    QRCode.toString(joinUrl, { type: "svg", margin: 1, color: { dark: "#0f172a", light: "#ffffff" } }).then(setSvg);
  }, [joinUrl]);

  return (
    <div className={`bg-slate-800 rounded-2xl flex items-center gap-5 ${compact ? "p-3" : "p-5 flex-col sm:flex-row"}`}>
      <div
        className={`bg-white rounded-xl p-2 shrink-0 ${compact ? "w-24 h-24" : "w-44 h-44"}`}
        dangerouslySetInnerHTML={{ __html: svg }}
      />
      <div className="flex flex-col gap-1 min-w-0 text-center sm:text-left">
        <div className="text-slate-400 text-xs uppercase tracking-wide font-semibold">Skann eller gå til</div>
        <div className="text-white font-semibold break-all">{origin ? origin.replace(/^https?:\/\//, "") : "…"}</div>
        <div className="text-slate-400 text-xs uppercase tracking-wide font-semibold mt-2">Romkode</div>
        <div className={`font-black font-mono text-yellow-400 tracking-[0.2em] ${compact ? "text-3xl" : "text-5xl"}`}>{code}</div>
      </div>
    </div>
  );
}
