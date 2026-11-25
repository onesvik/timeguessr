export interface MediaItem {
  id: string;
  filename: string;
  url: string;
  type: "image" | "video";
  correctLat: number | null;
  correctLng: number | null;
  correctYear: number | null;
  correctMonth: number | null;
}

export interface Player {
  id: string; // socket id
  name: string;
  totalScore: number;
  roundScores: RoundScore[];
}

export interface RoundScore {
  roundIndex: number;
  locationScore: number;
  yearScore: number;
  monthScore: number;
  total: number;
  distanceKm: number;
  guessLat: number;
  guessLng: number;
  guessYear: number;
  guessMonth: number;
}

export interface Guess {
  playerId: string;
  lat: number;
  lng: number;
  year: number;
  month: number;
}

export type GameStatus = "lobby" | "round_active" | "round_results" | "finished";

export interface Room {
  code: string;
  adminSocketId: string;
  players: Map<string, Player>;
  media: MediaItem[];
  currentRound: number; // 0-indexed, -1 = not started
  status: GameStatus;
  guesses: Map<string, Guess>; // playerId → guess for current round
  timerSeconds: number;
  timerEndsAt: number | null;
}

const rooms = new Map<string, Room>();

export function createRoom(adminSocketId: string, timerSeconds: number): Room {
  const code = Math.random().toString(36).substring(2, 8).toUpperCase();
  const room: Room = {
    code,
    adminSocketId,
    players: new Map(),
    media: [],
    currentRound: -1,
    status: "lobby",
    guesses: new Map(),
    timerSeconds,
    timerEndsAt: null,
  };
  rooms.set(code, room);
  return room;
}

export function getRoom(code: string): Room | undefined {
  return rooms.get(code);
}

export function deleteRoom(code: string) {
  rooms.delete(code);
}

export function getRoomByAdmin(socketId: string): Room | undefined {
  for (const room of rooms.values()) {
    if (room.adminSocketId === socketId) return room;
  }
}

export function getRoomByPlayer(socketId: string): Room | undefined {
  for (const room of rooms.values()) {
    if (room.players.has(socketId)) return room;
  }
}
