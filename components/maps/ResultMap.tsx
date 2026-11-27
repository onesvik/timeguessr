"use client";

import { useEffect, useMemo } from "react";
import L from "leaflet";
import { MapContainer, Marker, Polyline, TileLayer, useMap } from "react-leaflet";
import { answerPin, guessPin } from "./pins";

export interface MapGuess {
  id: string;
  name: string;
  lat: number;
  lng: number;
  color: string;
  me?: boolean;
}

interface Props {
  answer: { lat: number; lng: number } | null;
  guesses: MapGuess[];
  labels?: boolean;
}

function Fit({ points }: { points: [number, number][] }) {
  const map = useMap();
  const key = JSON.stringify(points);
  useEffect(() => {
    const pts = JSON.parse(key) as [number, number][];
    if (pts.length === 0) return;
    const bounds = L.latLngBounds(pts);
    // No animation: the map is torn down when the next round starts, and a running zoom then throws.
    if (pts.length === 1 || bounds.getNorthEast().distanceTo(bounds.getSouthWest()) < 500) {
      map.setView(bounds.getCenter(), 14, { animate: false });
    } else {
      map.fitBounds(bounds, { padding: [48, 48], maxZoom: 15, animate: false });
    }
  }, [map, key]);
  return null;
}

export default function ResultMap({ answer, guesses, labels = true }: Props) {
  const icons = useMemo(
    () => new Map(guesses.map((g) => [g.id, guessPin(g.color, labels ? g.name : undefined, g.me)])),
    [guesses, labels],
  );
  const answerIcon = useMemo(() => answerPin(), []);
  const points: [number, number][] = [
    ...(answer ? [[answer.lat, answer.lng] as [number, number]] : []),
    ...guesses.map((g) => [g.lat, g.lng] as [number, number]),
  ];

  return (
    <MapContainer center={[30, 10]} zoom={2} worldCopyJump className="h-full w-full">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <Fit points={points} />
      {answer &&
        guesses.map((g) => (
          <Polyline
            key={`line-${g.id}`}
            positions={[[g.lat, g.lng], [answer.lat, answer.lng]]}
            pathOptions={{ color: g.color, weight: 2, dashArray: "4 6", opacity: 0.8 }}
          />
        ))}
      {guesses.map((g) => (
        <Marker key={g.id} position={[g.lat, g.lng]} icon={icons.get(g.id)} zIndexOffset={g.me ? 500 : 0} />
      ))}
      {answer && <Marker position={[answer.lat, answer.lng]} icon={answerIcon} zIndexOffset={1000} />}
    </MapContainer>
  );
}
