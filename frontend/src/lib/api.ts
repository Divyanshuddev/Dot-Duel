import type {
  AIDifficulty,
  GameMode,
  GlobalStats,
  LeaderboardEntry,
  MatchDetail,
  MatchSummary,
  MoveRecord,
  RoomCreatedResponse,
  RoomInfo,
  TurnTimerOption,
} from "@/types/game";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const REQUEST_TIMEOUT_MS = 45_000; // Tolerates Render free-tier cold starts
const RETRYABLE_STATUSES = new Set([502, 503, 504]);

function isLocalHostname(hostname: string): boolean {
  return LOCAL_HOSTS.has(hostname) || hostname.endsWith(".local");
}

function normalizeHttpUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  const host = trimmed.split("/")[0].split(":")[0].toLowerCase();
  const scheme = isLocalHostname(host) ? "http://" : "https://";
  return `${scheme}${trimmed}`;
}

function normalizeWsUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (/^wss?:\/\//i.test(trimmed)) return trimmed;
  if (/^https:\/\//i.test(trimmed)) return "wss://" + trimmed.slice("https://".length);
  if (/^http:\/\//i.test(trimmed)) return "ws://" + trimmed.slice("http://".length);
  const host = trimmed.split("/")[0].split(":")[0].toLowerCase();
  const scheme = isLocalHostname(host) ? "ws://" : "wss://";
  return `${scheme}${trimmed}`;
}

/**
 * Returns false on a deployed non-local frontend (e.g., Vercel HTTPS) when
 * NEXT_PUBLIC_API_URL has not been configured yet.
 */
export function isBackendConfigured(): boolean {
  if (process.env.NEXT_PUBLIC_API_URL?.trim()) return true;
  if (typeof window === "undefined") return false;
  return isLocalHostname(window.location.hostname);
}

export function getApiBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL?.trim();
  if (configured) return normalizeHttpUrl(configured);
  if (typeof window !== "undefined" && isLocalHostname(window.location.hostname)) {
    return `http://${window.location.hostname}:8000`;
  }
  return "";
}

export function getWsBaseUrl(): string {
  const configured = process.env.NEXT_PUBLIC_WS_URL?.trim();
  if (configured) return normalizeWsUrl(configured);
  const httpBase = getApiBaseUrl();
  if (!httpBase) return "";
  return normalizeWsUrl(httpBase);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function apiRequest<T>(path: string, init?: RequestInit, allowRetry = true): Promise<T> {
  const base = getApiBaseUrl();
  if (!base) {
    throw new Error(
      "Backend API URL is not configured. Set NEXT_PUBLIC_API_URL in Vercel to your Render service URL.",
    );
  }

  const requestInit: RequestInit = {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  };

  let res: Response;
  try {
    res = await fetchWithTimeout(`${base}${path}`, requestInit, REQUEST_TIMEOUT_MS);
  } catch (err) {
    if (allowRetry) {
      await sleep(1500);
      return apiRequest<T>(path, init, false);
    }
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new Error("The backend server took too long to respond (it may still be waking up on Render).");
    }
    throw err;
  }

  // Render cold starts briefly return 502/503/504 before the service becomes ready
  if (allowRetry && RETRYABLE_STATUSES.has(res.status)) {
    await sleep(2000);
    return apiRequest<T>(path, init, false);
  }

  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      message = data?.detail?.message || data?.detail || message;
    } catch {
      // ignore parse failure
    }
    throw new Error(message);
  }
  return (await res.json()) as T;
}

export async function wakeBackend(): Promise<"ready" | "unconfigured" | "offline"> {
  const base = getApiBaseUrl();
  if (!base) return "unconfigured";
  try {
    const res = await fetchWithTimeout(
      `${base}/api/health`,
      { method: "GET", cache: "no-store" },
      REQUEST_TIMEOUT_MS,
    );
    return res.ok ? "ready" : "offline";
  } catch {
    return "offline";
  }
}

export async function createOnlineRoom(payload: {
  board_size: number;
  player_name: string;
  player_color: string;
  turn_timer_seconds: TurnTimerOption;
}): Promise<RoomCreatedResponse> {
  return apiRequest<RoomCreatedResponse>("/api/rooms", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchRoomInfo(code: string): Promise<RoomInfo> {
  return apiRequest<RoomInfo>(`/api/rooms/${encodeURIComponent(code.trim().toUpperCase())}`);
}

export async function joinOnlineRoom(
  code: string,
  payload: { player_name: string; player_color: string },
): Promise<RoomCreatedResponse> {
  return apiRequest<RoomCreatedResponse>(`/api/rooms/${encodeURIComponent(code.trim().toUpperCase())}/join`, {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function submitCompletedMatch(payload: {
  mode: GameMode;
  ai_difficulty?: AIDifficulty | null;
  board_size: number;
  player1_name: string;
  player2_name: string;
  player1_color: string;
  player2_color: string;
  player1_score: number;
  player2_score: number;
  duration_seconds: number;
  moves: MoveRecord[];
}): Promise<MatchSummary> {
  return apiRequest<MatchSummary>("/api/matches", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchServerMatches(params?: {
  mode?: string;
  board_size?: number;
  limit?: number;
}): Promise<MatchSummary[]> {
  const query = new URLSearchParams();
  if (params?.mode) query.set("mode", params.mode);
  if (params?.board_size) query.set("board_size", String(params.board_size));
  if (params?.limit) query.set("limit", String(params.limit));
  const qs = query.toString();
  return apiRequest<MatchSummary[]>(`/api/matches${qs ? `?${qs}` : ""}`);
}

export async function fetchServerMatchDetail(matchId: string): Promise<MatchDetail> {
  return apiRequest<MatchDetail>(`/api/matches/${encodeURIComponent(matchId)}`);
}

export async function fetchLeaderboard(mode?: string): Promise<LeaderboardEntry[]> {
  const qs = mode ? `?mode=${encodeURIComponent(mode)}` : "";
  return apiRequest<LeaderboardEntry[]>(`/api/leaderboard${qs}`);
}

export async function fetchGlobalStats(): Promise<GlobalStats> {
  return apiRequest<GlobalStats>("/api/stats");
}
