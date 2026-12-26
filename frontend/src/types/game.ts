export type Orientation = "h" | "v";
export type PlayerId = 1 | 2;
export type GameMode = "local" | "ai" | "online";
export type AIDifficulty = "easy" | "medium" | "hard" | "expert";
export type ThemeId = "neon-dark" | "light" | "arcade" | "notebook";
export type GameStatus = "playing" | "finished";
export type WinnerId = null | 0 | 1 | 2; // null = playing, 0 = draw
export type TurnTimerOption = 0 | 15 | 30 | 60;

export interface PlayerConfig {
  name: string;
  color: string;
}

export interface MoveRecord {
  index: number;
  orientation: Orientation;
  row: number;
  col: number;
  player: PlayerId;
  completedBoxes: [number, number][];
  nextPlayer: PlayerId;
  timestamp: number;
  autoMove?: boolean;
}

export interface EdgeCoord {
  orientation: Orientation;
  row: number;
  col: number;
}

export interface BoardState {
  size: number;
  boxesPerSide: number;
  totalLines: number;
  totalBoxes: number;
  hLines: Uint8Array;
  vLines: Uint8Array;
  boxes: Uint8Array;
  boxEdgeCounts: Uint8Array;
  scores: { 1: number; 2: number };
  currentPlayer: PlayerId;
  status: GameStatus;
  winner: WinnerId;
  moves: MoveRecord[];
  lastMove: MoveRecord | null;
}

export interface BoardStats {
  capturedBoxes: number;
  mixedBoxes: number;
  remainingBoxes: number;
  totalMoves: number;
  remainingMoves: number;
  completionPct: number;
  p1Pct: number;
  p2Pct: number;
  p1BoardPct: number;
  p2BoardPct: number;
}

export interface MatchSummary {
  id: string;
  room_code?: string | null;
  mode: GameMode;
  ai_difficulty?: AIDifficulty | null;
  board_size: number;
  total_boxes: number;
  total_lines: number;
  player1_name: string;
  player2_name: string;
  player1_color: string;
  player2_color: string;
  player1_score: number;
  player2_score: number;
  winner: 0 | 1 | 2;
  winner_name?: string | null;
  total_moves: number;
  duration_seconds: number;
  created_at: string;
  source?: "local" | "server";
}

export interface MatchDetail extends MatchSummary {
  moves: MoveRecord[];
}

export interface LeaderboardEntry {
  rank: number;
  display_name: string;
  games_played: number;
  wins: number;
  losses: number;
  draws: number;
  win_rate: number;
  boxes_captured: number;
  online_wins: number;
  online_games: number;
  ai_wins: number;
  ai_games: number;
  best_streak: number;
  last_played_at: string;
}

export interface GlobalStats {
  total_matches: number;
  total_boxes_captured: number;
  total_players: number;
  by_mode: Record<string, number>;
  by_board_size: Record<string, number>;
}

export interface ActiveGameSnapshot {
  version: 1;
  mode: "local" | "ai";
  aiDifficulty: AIDifficulty;
  size: number;
  player1: PlayerConfig;
  player2: PlayerConfig;
  moves: MoveRecord[];
  elapsedSeconds: number;
  savedAt: number;
  humanSeat?: PlayerId;
}

export interface OnlinePlayer {
  seat: PlayerId;
  name: string;
  color: string;
  connected: boolean;
  rematch_ready: boolean;
}

export interface RoomInfo {
  room_code: string;
  board_size: number;
  turn_timer_seconds: TurnTimerOption;
  status: "waiting" | "playing" | "finished";
  seats_filled: number;
  players: OnlinePlayer[];
  can_join: boolean;
}

export interface RoomCreatedResponse {
  room_code: string;
  player_token: string;
  seat: PlayerId;
  board_size: number;
  turn_timer_seconds: TurnTimerOption;
  status: "waiting" | "playing" | "finished";
  players: OnlinePlayer[];
}

export interface RoomStatePayload {
  roomCode: string;
  roomStatus: "waiting" | "playing" | "finished";
  turnTimerSeconds: TurnTimerOption;
  turnDeadline: number | null;
  roundNumber: number;
  players: OnlinePlayer[];
  viewerSeat: PlayerId;
  serverTime: number;
  size: number;
  hLines: string;
  vLines: string;
  boxes: string;
  scores: [number, number];
  currentPlayer: PlayerId;
  status: GameStatus;
  winner: WinnerId;
  movesCount: number;
  totalLines: number;
  totalBoxes: number;
  lastMove: MoveRecord | null;
  startedAt: number;
  durationSeconds: number;
}

export interface UserPreferences {
  theme: ThemeId;
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  player1: PlayerConfig;
  player2: PlayerConfig;
  onlineName: string;
  onlineColor: string;
  defaultBoardSize: number;
  defaultAIDifficulty: AIDifficulty;
  defaultTurnTimer: TurnTimerOption;
}
