"use client";

import { MapContainer, TileLayer, Marker, useMapEvents, useMap } from "react-leaflet";
import { useEffect } from "react";
import L from "leaflet";

delete (L.Icon.Default.prototype as unknown as Record<string, unknown>)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png",
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
});

const correctIcon = new L.Icon({
  iconUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png",
  shadowUrl: "https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png",
  iconSize: [25, 41],
  iconAnchor: [12, 41],
  className: "hue-rotate-[120deg]",
});

function ClickHandler({ onPick, disabled }: { onPick: (lat: number, lng: number) => void; disabled: boolean }) {
  useMapEvents({ click(e) { if (!disabled) onPick(e.latlng.lat, e.latlng.lng); } });
  return null;
}

function FitBounds({ positions }: { positions: [number, number][] }) {
  const map = useMap();
  useEffect(() => {
    if (positions.length === 0) return;
    if (positions.length === 1) {
      map.setView(positions[0], 10);
    } else {
      const bounds = L.latLngBounds(positions);
      // If pins are very close, zoom in more
      if (bounds.getNorthEast().distanceTo(bounds.getSouthWest()) < 500) {
        map.setView(bounds.getCenter(), 14);
      } else {
        map.fitBounds(bounds, { padding: [40, 40] });
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}

interface Props {
  guessLat: number | null;
  guessLng: number | null;
  correctLat?: number | null;
  correctLng?: number | null;
  onPick: (lat: number, lng: number) => void;
  disabled?: boolean;
  autoFit?: boolean;
}

export default function GameMap({ guessLat, guessLng, correctLat, correctLng, onPick, disabled = false, autoFit = false }: Props) {
  const fitPositions: [number, number][] = [];
  if (autoFit) {
    if (guessLat != null && guessLng != null) fitPositions.push([guessLat, guessLng]);
    if (correctLat != null && correctLng != null) fitPositions.push([correctLat, correctLng]);
  }

  return (
    <MapContainer center={[20, 0]} zoom={2} style={{ height: "100%", width: "100%" }}>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <ClickHandler onPick={onPick} disabled={disabled} />
      {guessLat != null && guessLng != null && <Marker position={[guessLat, guessLng]} />}
      {correctLat != null && correctLng != null && <Marker position={[correctLat, correctLng]} icon={correctIcon} />}
      {autoFit && fitPositions.length > 0 && <FitBounds positions={fitPositions} />}
    </MapContainer>
  );
}
