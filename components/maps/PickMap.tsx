"use client";

import { useEffect, useMemo } from "react";
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { guessPin } from "./pins";

interface Props {
  lat: number | null;
  lng: number | null;
  onPick: (lat: number, lng: number) => void;
  disabled?: boolean;
  /** Leaflet measures its box on mount; tell it when a hidden map becomes visible. */
  visible?: boolean;
  /** Where to look first when no pin is set, e.g. the host's last pin. */
  hint?: { lat: number; lng: number } | null;
  color?: string;
}

function Clicks({ onPick, disabled }: { onPick: Props["onPick"]; disabled: boolean }) {
  useMapEvents({
    click(e) {
      if (!disabled) onPick(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
}

function Resize({ visible }: { visible: boolean }) {
  const map = useMap();
  useEffect(() => {
    if (!visible) return;
    const t = setTimeout(() => map.invalidateSize({ animate: false }), 30);
    return () => clearTimeout(t);
  }, [map, visible]);
  return null;
}

export default function PickMap({ lat, lng, onPick, disabled = false, visible = true, hint = null, color = "#3b82f6" }: Props) {
  const icon = useMemo(() => guessPin(color, undefined, true), [color]);
  const start: [number, number] = lat !== null && lng !== null ? [lat, lng] : hint ? [hint.lat, hint.lng] : [30, 10];
  const zoom = lat !== null ? 12 : hint ? 9 : 2;

  return (
    <MapContainer center={start} zoom={zoom} worldCopyJump className="h-full w-full">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <Resize visible={visible} />
      <Clicks onPick={onPick} disabled={disabled} />
      {lat !== null && lng !== null && <Marker position={[lat, lng]} icon={icon} />}
    </MapContainer>
  );
}
