"use client";

import { create } from "zustand";
import { chooseAIMove } from "@/lib/aiEngine";
import { isBackendConfigured, submitCompletedMatch } from "@/lib/api";
import {
  applyMove,
  buildBoardFromMoves,
  createEmptyBoard,
  undoLastMove,
} from "@/lib/gameEngine";
import { playSoundEffect, triggerHaptic } from "@/lib/sound";
import {
  DEFAULT_PREFS,
  appendLocalHistory,
  clearAutosave,
  loadAutosave,
  loadPreferences,
  saveAutosave,
  savePreferences,
} from "@/lib/storage";
import type {
  AIDifficulty,
  ActiveGameSnapshot,
  BoardState,
  MatchDetail,
  MoveRecord,
  Orientation,
  PlayerConfig,
  PlayerId,
  ThemeId,
  TurnTimerOption,
  UserPreferences,
} from "@/types/game";

function makeLocalMatchId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `local-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

interface GameStoreState {
  // Hydration & Preferences
  hydrated: boolean;
  prefs: UserPreferences;
  hydrate: () => void;
  setTheme: (theme: ThemeId) => void;
  toggleSound: () => void;
  toggleHaptics: () => void;
  updatePrefs: (patch: Partial<UserPreferences>) => void;

  // Autosave banner
  autosave: ActiveGameSnapshot | null;
  refreshAutosave: () => void;
  discardAutosave: () => void;

  // Active Local / AI Game
  hasActiveSession: boolean;
  mode: "local" | "ai";
  aiDifficulty: AIDifficulty;
  humanSeat: PlayerId;
  player1: PlayerConfig;
  player2: PlayerConfig;
  board: BoardState;
  isPaused: boolean;
  elapsedSeconds: number;
  aiThinking: boolean;
  lastSavedMatchId: string | null;

  // Actions
  startGame: (config: {
    mode: "local" | "ai";
    size: number;
    player1: PlayerConfig;
    player2: PlayerConfig;
    aiDifficulty?: AIDifficulty;
    humanSeat?: PlayerId;
  }) => void;
  resumeAutosavedGame: () => boolean;
  restartGame: () => void;
  changeBoardSize: (size: number) => void;
  playMove: (orientation: Orientation, row: number, col: number, isAI?: boolean) => MoveRecord | null;
  triggerAIMove: () => MoveRecord | null;
  undoMove: () => number;
  pauseGame: () => void;
  resumeGame: () => void;
  tickTimer: () => void;
  abandonGame: () => void;
}

function persistSnapshot(state: GameStoreState): void {
  if (!state.hasActiveSession || state.board.status === "finished" || state.board.moves.length === 0) {
    if (state.board.status === "finished") {
      clearAutosave();
    }
    return;
  }
  saveAutosave({
    version: 1,
    mode: state.mode,
    aiDifficulty: state.aiDifficulty,
    size: state.board.size,
    player1: state.player1,
    player2: state.player2,
    moves: state.board.moves,
    elapsedSeconds: state.elapsedSeconds,
    savedAt: Date.now(),
    humanSeat: state.humanSeat,
  });
}

function recordFinishedMatch(state: GameStoreState, finishedBoard: BoardState): string {
  const id = makeLocalMatchId();
  const winner: 0 | 1 | 2 =
    finishedBoard.winner === 1 ? 1 : finishedBoard.winner === 2 ? 2 : 0;
  const winnerName =
    winner === 1 ? state.player1.name : winner === 2 ? state.player2.name : null;

  const detail: MatchDetail = {
    id,
    mode: state.mode,
    ai_difficulty: state.mode === "ai" ? state.aiDifficulty : null,
    board_size: finishedBoard.size,
    total_boxes: finishedBoard.totalBoxes,
    total_lines: finishedBoard.totalLines,
    player1_name: state.player1.name,
    player2_name: state.player2.name,
    player1_color: state.player1.color,
    player2_color: state.player2.color,
    player1_score: finishedBoard.scores[1],
    player2_score: finishedBoard.scores[2],
    winner,
    winner_name: winnerName,
    total_moves: finishedBoard.moves.length,
    duration_seconds: state.elapsedSeconds,
    created_at: new Date().toISOString(),
    moves: finishedBoard.moves,
    source: "local",
  };

  appendLocalHistory(detail);
  clearAutosave();

  // Best-effort sync to PostgreSQL backend when configured (skips cleanly on offline Vercel previews)
  if (isBackendConfigured()) {
    submitCompletedMatch({
      mode: state.mode,
      ai_difficulty: state.mode === "ai" ? state.aiDifficulty : null,
      board_size: finishedBoard.size,
      player1_name: state.player1.name,
      player2_name: state.player2.name,
      player1_color: state.player1.color,
      player2_color: state.player2.color,
      player1_score: finishedBoard.scores[1],
      player2_score: finishedBoard.scores[2],
      duration_seconds: state.elapsedSeconds,
      moves: finishedBoard.moves,
    }).catch(() => {
      // Offline local mode stays seamless if API is unavailable
    });
  }

  return id;
}

export const useGameStore = create<GameStoreState>((set, get) => ({
  hydrated: false,
  prefs: DEFAULT_PREFS,
  autosave: null,

  hasActiveSession: false,
  mode: "local",
  aiDifficulty: "medium",
  humanSeat: 1,
  player1: DEFAULT_PREFS.player1,
  player2: DEFAULT_PREFS.player2,
  board: createEmptyBoard(5),
  isPaused: false,
  elapsedSeconds: 0,
  aiThinking: false,
  lastSavedMatchId: null,

  hydrate: () => {
    const prefs = loadPreferences();
    const autosave = loadAutosave();
    if (typeof document !== "undefined") {
      document.documentElement.setAttribute("data-theme", prefs.theme);
    }
    set({
      hydrated: true,
      prefs,
      autosave,
      player1: prefs.player1,
      player2: prefs.player2,
      aiDifficulty: prefs.defaultAIDifficulty,
    });
  },

  setTheme: (theme) => {
    const nextPrefs = { ...get().prefs, theme };
    savePreferences(nextPrefs);
    if (typeof document !== "undefined") {
      document.documentElement.setAttribute("data-theme", theme);
    }
    set({ prefs: nextPrefs });
  },

  toggleSound: () => {
    const nextPrefs = { ...get().prefs, soundEnabled: !get().prefs.soundEnabled };
    savePreferences(nextPrefs);
    set({ prefs: nextPrefs });
  },

  toggleHaptics: () => {
    const nextPrefs = { ...get().prefs, hapticsEnabled: !get().prefs.hapticsEnabled };
    savePreferences(nextPrefs);
    set({ prefs: nextPrefs });
  },

  updatePrefs: (patch) => {
    const nextPrefs = { ...get().prefs, ...patch };
    savePreferences(nextPrefs);
    set({ prefs: nextPrefs });
  },

  refreshAutosave: () => {
    set({ autosave: loadAutosave() });
  },

  discardAutosave: () => {
    clearAutosave();
    set({ autosave: null });
  },

  startGame: ({ mode, size, player1, player2, aiDifficulty, humanSeat }) => {
    const diff = aiDifficulty ?? get().prefs.defaultAIDifficulty;
    const seat: PlayerId = humanSeat ?? 1;
    const nextPrefs: UserPreferences = {
      ...get().prefs,
      defaultBoardSize: size,
      defaultAIDifficulty: diff,
      player1: mode === "local" ? player1 : get().prefs.player1,
      player2: mode === "local" ? player2 : get().prefs.player2,
    };
    savePreferences(nextPrefs);
    clearAutosave();

    set({
      prefs: nextPrefs,
      autosave: null,
      hasActiveSession: true,
      mode,
      aiDifficulty: diff,
      humanSeat: seat,
      player1,
      player2,
      board: createEmptyBoard(size),
      isPaused: false,
      elapsedSeconds: 0,
      aiThinking: false,
      lastSavedMatchId: null,
    });
  },

  resumeAutosavedGame: () => {
    const snap = get().autosave ?? loadAutosave();
    if (!snap) return false;
    try {
      const board = buildBoardFromMoves(snap.size, snap.moves);
      set({
        hasActiveSession: true,
        autosave: null,
        mode: snap.mode,
        aiDifficulty: snap.aiDifficulty,
        humanSeat: snap.humanSeat ?? 1,
        player1: snap.player1,
        player2: snap.player2,
        board,
        isPaused: false,
        elapsedSeconds: snap.elapsedSeconds,
        aiThinking: false,
        lastSavedMatchId: null,
      });
      return true;
    } catch {
      clearAutosave();
      set({ autosave: null });
      return false;
    }
  },

  restartGame: () => {
    const s = get();
    clearAutosave();
    set({
      board: createEmptyBoard(s.board.size),
      isPaused: false,
      elapsedSeconds: 0,
      aiThinking: false,
      lastSavedMatchId: null,
      autosave: null,
    });
  },

  changeBoardSize: (size) => {
    const s = get();
    const clamped = Math.max(3, Math.min(30, Math.round(size)));
    clearAutosave();
    const nextPrefs = { ...s.prefs, defaultBoardSize: clamped };
    savePreferences(nextPrefs);
    set({
      prefs: nextPrefs,
      board: createEmptyBoard(clamped),
      isPaused: false,
      elapsedSeconds: 0,
      aiThinking: false,
      lastSavedMatchId: null,
      autosave: null,
    });
  },

  playMove: (orientation, row, col, isAI = false) => {
    const s = get();
    if (!s.hasActiveSession || s.isPaused || s.board.status !== "playing") return null;
    if (!isAI && s.mode === "ai" && s.board.currentPlayer !== s.humanSeat) return null;

    const result = applyMove(s.board, orientation, row, col);
    if (!result) {
      playSoundEffect("error", s.prefs.soundEnabled);
      triggerHaptic("error", s.prefs.hapticsEnabled);
      return null;
    }

    const { state: nextBoard, move } = result;

    if (nextBoard.status === "finished") {
      if (nextBoard.winner === 0) {
        playSoundEffect("draw", s.prefs.soundEnabled);
      } else {
        playSoundEffect("win", s.prefs.soundEnabled);
        triggerHaptic("win", s.prefs.hapticsEnabled);
      }
      const matchId = recordFinishedMatch(s, nextBoard);
      set({
        board: nextBoard,
        aiThinking: false,
        lastSavedMatchId: matchId,
        autosave: null,
      });
    } else {
      if (move.completedBoxes.length >= 2) {
        playSoundEffect("double", s.prefs.soundEnabled, move.player);
        triggerHaptic("double", s.prefs.hapticsEnabled);
      } else if (move.completedBoxes.length === 1) {
        playSoundEffect("capture", s.prefs.soundEnabled, move.player);
        triggerHaptic("capture", s.prefs.hapticsEnabled);
      } else {
        playSoundEffect("line", s.prefs.soundEnabled, move.player);
        triggerHaptic("line", s.prefs.hapticsEnabled);
      }

      set({ board: nextBoard });
      persistSnapshot(get());
    }

    return move;
  },

  triggerAIMove: () => {
    const s = get();
    if (
      !s.hasActiveSession ||
      s.mode !== "ai" ||
      s.isPaused ||
      s.board.status !== "playing" ||
      s.board.currentPlayer === s.humanSeat
    ) {
      return null;
    }
    const edge = chooseAIMove(s.board, s.aiDifficulty);
    if (!edge) return null;
    return get().playMove(edge.orientation, edge.row, edge.col, true);
  },

  undoMove: () => {
    const s = get();
    if (s.board.moves.length === 0) return 0;

    let working = s.board;
    let count = 0;

    if (s.mode === "ai") {
      // Undo AI's trailing moves and the last human move so control cleanly returns to human
      while (working.moves.length > 0) {
        const res = undoLastMove(working);
        if (!res) break;
        working = res.state;
        count++;
        if (working.currentPlayer === s.humanSeat) break;
      }
    } else {
      const res = undoLastMove(working);
      if (res) {
        working = res.state;
        count = 1;
      }
    }

    if (count > 0) {
      playSoundEffect("undo", s.prefs.soundEnabled);
      set({
        board: working,
        aiThinking: false,
        lastSavedMatchId: null,
      });
      persistSnapshot(get());
    }
    return count;
  },

  pauseGame: () => {
    set({ isPaused: true, aiThinking: false });
  },

  resumeGame: () => {
    set({ isPaused: false });
  },

  tickTimer: () => {
    const s = get();
    if (!s.hasActiveSession || s.isPaused || s.board.status !== "playing") return;
    set({ elapsedSeconds: s.elapsedSeconds + 1 });
    if (s.elapsedSeconds % 5 === 0) {
      persistSnapshot(get());
    }
  },

  abandonGame: () => {
    clearAutosave();
    set({
      hasActiveSession: false,
      isPaused: false,
      aiThinking: false,
      autosave: null,
      lastSavedMatchId: null,
    });
  },
}));

export type { TurnTimerOption };
