import type { ActiveGameSnapshot, MatchDetail, UserPreferences } from "@/types/game";

const KEYS = {
  prefs: "dot-duel:prefs:v1",
  autosave: "dot-duel:autosave:v1",
  history: "dot-duel:history:v1",
  roomTokenPrefix: "dot-duel:room-token:",
} as const;

export const DEFAULT_PREFS: UserPreferences = {
  theme: "neon-dark",
  soundEnabled: true,
  hapticsEnabled: true,
  player1: { name: "Player 1", color: "#5EE0E9" },
  player2: { name: "Player 2", color: "#FF7D9D" },
  onlineName: "Player",
  onlineColor: "#5EE0E9",
  defaultBoardSize: 5,
  defaultAIDifficulty: "medium",
  defaultTurnTimer: 0,
};

function safeGet(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Quota or private-browsing error — fail gracefully
  }
}

function safeRemove(key: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore
  }
}

export function loadPreferences(): UserPreferences {
  const raw = safeGet(KEYS.prefs);
  if (!raw) return { ...DEFAULT_PREFS };
  try {
    const parsed = JSON.parse(raw) as Partial<UserPreferences>;
    return {
      ...DEFAULT_PREFS,
      ...parsed,
      player1: { ...DEFAULT_PREFS.player1, ...(parsed.player1 ?? {}) },
      player2: { ...DEFAULT_PREFS.player2, ...(parsed.player2 ?? {}) },
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function savePreferences(prefs: UserPreferences): void {
  safeSet(KEYS.prefs, JSON.stringify(prefs));
}

export function loadAutosave(): ActiveGameSnapshot | null {
  const raw = safeGet(KEYS.autosave);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as ActiveGameSnapshot;
    if (parsed?.version !== 1 || !Array.isArray(parsed.moves) || typeof parsed.size !== "number") {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveAutosave(snapshot: ActiveGameSnapshot): void {
  safeSet(KEYS.autosave, JSON.stringify(snapshot));
}

export function clearAutosave(): void {
  safeRemove(KEYS.autosave);
}

export function loadLocalHistory(): MatchDetail[] {
  const raw = safeGet(KEYS.history);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MatchDetail[]) : [];
  } catch {
    return [];
  }
}

export function appendLocalHistory(match: MatchDetail): void {
  const existing = loadLocalHistory().filter((m) => m.id !== match.id);
  const next = [{ ...match, source: "local" as const }, ...existing].slice(0, 100);
  safeSet(KEYS.history, JSON.stringify(next));
}

export function removeLocalHistoryItem(id: string): void {
  const next = loadLocalHistory().filter((m) => m.id !== id);
  safeSet(KEYS.history, JSON.stringify(next));
}

export function clearLocalHistory(): void {
  safeRemove(KEYS.history);
}

export function saveRoomToken(roomCode: string, token: string): void {
  safeSet(`${KEYS.roomTokenPrefix}${roomCode.toUpperCase()}`, token);
}

export function loadRoomToken(roomCode: string): string | null {
  return safeGet(`${KEYS.roomTokenPrefix}${roomCode.toUpperCase()}`);
}

export function clearRoomToken(roomCode: string): void {
  safeRemove(`${KEYS.roomTokenPrefix}${roomCode.toUpperCase()}`);
}
