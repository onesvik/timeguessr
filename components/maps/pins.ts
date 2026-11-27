import L from "leaflet";

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Pins are drawn in CSS (globals.css), so the map needs no image files from a CDN. */
export function guessPin(color: string, label?: string, me = false) {
  return L.divIcon({
    className: "tg-pin-wrap",
    iconSize: [0, 0],
    html:
      `<span class="tg-pin${me ? " tg-pin--me" : ""}" style="background:${color}"></span>` +
      (label ? `<span class="tg-pin-label">${escapeHtml(label)}</span>` : ""),
  });
}

export function answerPin(label = "Riktig") {
  return L.divIcon({
    className: "tg-pin-wrap",
    iconSize: [0, 0],
    html: `<span class="tg-answer"></span><span class="tg-pin-label tg-pin-label--answer">${escapeHtml(label)}</span>`,
  });
}
