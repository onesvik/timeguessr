// localStorage can throw (private mode, blocked storage); the game should still work without it.

export function load<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

export function remove(key: string) {
  try {
    localStorage.removeItem(key);
  } catch {}
}

export const playerKey = (code: string) => `turguessr:player:${code.toUpperCase()}`;
export const HOST_KEY = "turguessr:host";
export const PIN_KEY = "turguessr:pin";

export interface PlayerSession {
  token: string;
  name: string;
}

export interface HostSession {
  code: string;
  hostToken: string;
}
