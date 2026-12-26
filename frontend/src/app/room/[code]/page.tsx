"use client";

import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Check,
  Copy,
  Link2,
  Loader2,
  RefreshCw,
  Trophy,
  Wifi,
  WifiOff,
} from "lucide-react";
import { BoardCanvas, type BoardCanvasHandle } from "@/components/BoardCanvas";
import { ConfirmModal } from "@/components/ConfirmModal";
import { GameSidebar } from "@/components/GameSidebar";
import { Header } from "@/components/Header";
import { PlayerScorecards } from "@/components/PlayerScorecards";
import { ReplayModal } from "@/components/ReplayModal";
import { VictoryModal } from "@/components/VictoryModal";
import {
  fetchRoomInfo,
  fetchServerMatchDetail,
  getWsBaseUrl,
  joinOnlineRoom,
} from "@/lib/api";
import { PLAYER_COLORS } from "@/lib/constants";
import {
  applyMoveInPlace,
  cloneBoard,
  createEmptyBoard,
  decodeCompactBoard,
  getBoardStats,
} from "@/lib/gameEngine";
import { playSoundEffect, triggerHaptic } from "@/lib/sound";
import {
  clearRoomToken,
  loadRoomToken,
  saveRoomToken,
} from "@/lib/storage";
import { useGameStore } from "@/store/useGameStore";
import type {
  BoardState,
  EdgeCoord,
  MoveRecord,
  OnlinePlayer,
  PlayerId,
  RoomInfo,
  RoomStatePayload,
} from "@/types/game";

type ConnectionState = "connecting" | "connected" | "reconnecting" | "disconnected";

export default function OnlineRoomPage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code: rawCode } = use(params);
  const roomCode = rawCode.trim().toUpperCase();
  const router = useRouter();
  const boardRef = useRef<BoardCanvasHandle | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const reconnectAttemptRef = useRef<number>(0);
  const pingIntervalRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const serverClockOffsetRef = useRef<number>(0); // serverTime - clientNow (sec)
  const unmountedRef = useRef<boolean>(false);

  const hydrated = useGameStore((s) => s.hydrated);
  const prefs = useGameStore((s) => s.prefs);
  const toggleSound = useGameStore((s) => s.toggleSound);
  const toggleHaptics = useGameStore((s) => s.toggleHaptics);
  const setTheme = useGameStore((s) => s.setTheme);
  const updatePrefs = useGameStore((s) => s.updatePrefs);

  const [token, setToken] = useState<string | null>(null);
  const [roomInfo, setRoomInfo] = useState<RoomInfo | null>(null);
  const [pageError, setPageError] = useState<string | null>(null);
  const [loadingRoom, setLoadingRoom] = useState(true);

  // Join form for invited players
  const [joinName, setJoinName] = useState("Player 2");
  const [joinColor, setJoinColor] = useState("#FF7D9D");
  const [joining, setJoining] = useState(false);

  // Authoritative online game state
  const [connState, setConnState] = useState<ConnectionState>("disconnected");
  const [roomStatus, setRoomStatus] = useState<"waiting" | "playing" | "finished">("waiting");
  const [viewerSeat, setViewerSeat] = useState<PlayerId>(1);
  const [players, setPlayers] = useState<OnlinePlayer[]>([]);
  const [board, setBoard] = useState<BoardState>(() => createEmptyBoard(5));
  const [movesCount, setMovesCount] = useState<number>(0);
  const [startedAtSec, setStartedAtSec] = useState<number>(0);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);
  const [turnDeadlineSec, setTurnDeadlineSec] = useState<number | null>(null);
  const [turnSecondsLeft, setTurnSecondsLeft] = useState<number | null>(null);
  const [turnTimerSetting, setTurnTimerSetting] = useState<number>(0);
  const [matchId, setMatchId] = useState<string | null>(null);
  const [replayMoves, setReplayMoves] = useState<MoveRecord[]>([]);
  const [replayOpen, setReplayOpen] = useState(false);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showResults, setShowResults] = useState(true);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [copiedType, setCopiedType] = useState<"code" | "link" | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  // Refs so WS message handler stays fresh without tearing down sockets
  const soundEnabledRef = useRef(prefs.soundEnabled);
  soundEnabledRef.current = prefs.soundEnabled;
  const hapticsEnabledRef = useRef(prefs.hapticsEnabled);
  hapticsEnabledRef.current = prefs.hapticsEnabled;

  useEffect(() => {
    if (!hydrated) return;
    setJoinName(prefs.onlineName || "Player 2");
    setJoinColor(prefs.onlineColor === "#5EE0E9" ? "#FF7D9D" : prefs.onlineColor);

    const saved = loadRoomToken(roomCode);
    if (saved) {
      setToken(saved);
      setLoadingRoom(false);
      return;
    }

    // No saved token -> fetch room metadata to show Join form or error
    fetchRoomInfo(roomCode)
      .then((info) => {
        setRoomInfo(info);
        if (!info.can_join) {
          setPageError("This room is already full and currently in progress.");
        }
      })
      .catch((err) => {
        setPageError(err instanceof Error ? err.message : "Room not found.");
      })
      .finally(() => {
        setLoadingRoom(false);
      });
  }, [hydrated, roomCode, prefs.onlineName, prefs.onlineColor]);

  // Apply authoritative room snapshot
  const applyRoomSnapshot = useCallback((state: RoomStatePayload, reason?: string) => {
    if (typeof state.serverTime === "number") {
      serverClockOffsetRef.current = state.serverTime - Date.now() / 1000;
    }
    const decoded = decodeCompactBoard(
      state.size,
      state.hLines,
      state.vLines,
      state.boxes,
      state.scores,
      state.currentPlayer,
      state.status,
      state.winner,
      state.lastMove,
      state.movesCount,
    );
    setBoard(decoded);
    setMovesCount(state.movesCount);
    setPlayers(state.players);
    setRoomStatus(state.roomStatus);
    setViewerSeat(state.viewerSeat);
    setTurnTimerSetting(state.turnTimerSeconds);
    setTurnDeadlineSec(state.turnDeadline);
    setStartedAtSec(state.startedAt);
    setElapsedSeconds(state.durationSeconds);

    if (reason === "rematch_started") {
      setMatchId(null);
      setReplayMoves([]);
      setShowResults(true);
      showToast("Rematch started! Starting player alternated.");
    } else if (state.movesCount === 0) {
      setReplayMoves([]);
      setMatchId(null);
    }
  }, [showToast]);

  // Manage WebSocket lifecycle with automatic reconnection + heartbeat ping
  useEffect(() => {
    if (!token) return;
    unmountedRef.current = false;

    const connect = () => {
      if (unmountedRef.current) return;
      const wsBase = getWsBaseUrl();
      if (!wsBase) {
        setConnState("disconnected");
        setPageError(
          "Backend WebSocket URL is not configured. Set NEXT_PUBLIC_API_URL in Vercel to your Render service URL.",
        );
        return;
      }
      setConnState(reconnectAttemptRef.current > 0 ? "reconnecting" : "connecting");

      const url = `${wsBase}/ws/rooms/${encodeURIComponent(roomCode)}?token=${encodeURIComponent(token)}`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        if (unmountedRef.current) {
          ws.close();
          return;
        }
        reconnectAttemptRef.current = 0;
        setConnState("connected");
        setPageError(null);
        if (pingIntervalRef.current) window.clearInterval(pingIntervalRef.current);
        pingIntervalRef.current = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: "ping" }));
          }
        }, 20000);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data);
          if (msg.type === "pong") {
            if (typeof msg.serverTime === "number") {
              serverClockOffsetRef.current = msg.serverTime - Date.now() / 1000;
            }
            return;
          }

          if (msg.type === "room_state") {
            applyRoomSnapshot(msg.state as RoomStatePayload, msg.reason);
            return;
          }

          if (msg.type === "player_joined") {
            setPlayers(msg.players);
            setRoomStatus(msg.roomStatus);
            setTurnDeadlineSec(msg.turnDeadline ?? null);
            if (typeof msg.serverTime === "number") {
              serverClockOffsetRef.current = msg.serverTime - Date.now() / 1000;
            }
            setStartedAtSec(Date.now() / 1000);
            playSoundEffect("capture", soundEnabledRef.current, 1);
            showToast("Opponent joined! Match started.");
            return;
          }

          if (msg.type === "presence") {
            setPlayers(msg.players);
            return;
          }

          if (msg.type === "rematch_state") {
            setPlayers(msg.players);
            return;
          }

          if (msg.type === "move_applied") {
            const move = msg.move as MoveRecord;
            if (typeof msg.serverTime === "number") {
              serverClockOffsetRef.current = msg.serverTime - Date.now() / 1000;
            }
            setBoard((prev) => {
              const next = cloneBoard(prev);
              applyMoveInPlace(next, move.orientation, move.row, move.col, {
                player: move.player,
                timestamp: move.timestamp,
                autoMove: move.autoMove,
              });
              next.scores = { 1: msg.scores[0], 2: msg.scores[1] };
              next.currentPlayer = msg.currentPlayer;
              next.status = msg.status;
              next.winner = msg.winner;
              next.lastMove = move;
              return next;
            });
            setReplayMoves((prev) => [...prev, move]);
            setMovesCount(msg.movesCount);
            setRoomStatus(msg.roomStatus);
            setTurnDeadlineSec(msg.turnDeadline ?? null);
            if (msg.matchId) setMatchId(msg.matchId);

            if (msg.timedOut) {
              showToast(`Turn timer expired — automatic valid move played.`);
            }
            if (msg.status === "finished") {
              setShowResults(true);
              if (msg.winner === 0) {
                playSoundEffect("draw", soundEnabledRef.current);
              } else {
                playSoundEffect("win", soundEnabledRef.current);
                triggerHaptic("win", hapticsEnabledRef.current);
              }
            } else if (move.completedBoxes.length >= 2) {
              playSoundEffect("double", soundEnabledRef.current, move.player);
              triggerHaptic("double", hapticsEnabledRef.current);
              showToast("Double capture! +2 boxes & extra turn.");
            } else if (move.completedBoxes.length === 1) {
              playSoundEffect("capture", soundEnabledRef.current, move.player);
              triggerHaptic("capture", hapticsEnabledRef.current);
            } else {
              playSoundEffect("line", soundEnabledRef.current, move.player);
              triggerHaptic("line", hapticsEnabledRef.current);
            }
            return;
          }

          if (msg.type === "error") {
            if (msg.code === "unauthorized" || msg.code === "room_not_found") {
              clearRoomToken(roomCode);
              setToken(null);
              setPageError(msg.message || "Room session expired.");
            } else {
              playSoundEffect("error", soundEnabledRef.current);
              triggerHaptic("error", hapticsEnabledRef.current);
              showToast(msg.message || "Invalid action.");
            }
          }
        } catch {
          // ignore malformed messages
        }
      };

      ws.onclose = (ev) => {
        if (pingIntervalRef.current) {
          window.clearInterval(pingIntervalRef.current);
          pingIntervalRef.current = null;
        }
        if (unmountedRef.current) return;
        // 4403/4404 are terminal auth/not-found errors
        if (ev.code === 4403 || ev.code === 4404 || ev.code === 4000) {
          setConnState("disconnected");
          return;
        }
        setConnState("reconnecting");
        const delay = Math.min(8000, 800 * Math.pow(1.6, reconnectAttemptRef.current));
        reconnectAttemptRef.current += 1;
        reconnectTimerRef.current = window.setTimeout(connect, delay);
      };

      ws.onerror = () => {
        // onclose handles reconnect
      };
    };

    connect();

    return () => {
      unmountedRef.current = true;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      if (pingIntervalRef.current) window.clearInterval(pingIntervalRef.current);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [token, roomCode, applyRoomSnapshot, showToast]);

  // Match elapsed timer & server-synced turn countdown
  useEffect(() => {
    const id = window.setInterval(() => {
      const serverNow = Date.now() / 1000 + serverClockOffsetRef.current;
      if (roomStatus === "playing" && startedAtSec > 0) {
        setElapsedSeconds(Math.max(0, Math.floor(serverNow - startedAtSec)));
      }
      if (roomStatus === "playing" && turnDeadlineSec) {
        const left = Math.max(0, Math.ceil(turnDeadlineSec - serverNow));
        setTurnSecondsLeft((prev) => {
          if (left > 0 && left <= 5 && prev !== left && board.currentPlayer === viewerSeat) {
            playSoundEffect("tick", soundEnabledRef.current);
          }
          return left;
        });
      } else {
        setTurnSecondsLeft(null);
      }
    }, 300);
    return () => window.clearInterval(id);
  }, [roomStatus, startedAtSec, turnDeadlineSec, board.currentPlayer, viewerSeat]);

  const handleJoinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setJoining(true);
    setPageError(null);
    try {
      const cleanName = joinName.trim() || "Player 2";
      updatePrefs({ onlineName: cleanName, onlineColor: joinColor });
      const res = await joinOnlineRoom(roomCode, {
        player_name: cleanName,
        player_color: joinColor,
      });
      saveRoomToken(roomCode, res.player_token);
      setToken(res.player_token);
    } catch (err) {
      setPageError(err instanceof Error ? err.message : "Could not join room.");
    } finally {
      setJoining(false);
    }
  };

  const handleMoveAttempt = useCallback((edge: EdgeCoord) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      showToast("Reconnecting to server… please wait.");
      return;
    }
    ws.send(
      JSON.stringify({
        type: "move",
        orientation: edge.orientation,
        row: edge.row,
        col: edge.col,
      }),
    );
  }, [showToast]);

  const handleRequestRematch = () => {
    wsRef.current?.send(JSON.stringify({ type: "request_rematch" }));
  };

  const handleOpenReplay = async () => {
    if (replayMoves.length === movesCount && movesCount > 0) {
      setReplayOpen(true);
      return;
    }
    if (matchId) {
      try {
        const detail = await fetchServerMatchDetail(matchId);
        if (detail.moves?.length) {
          setReplayMoves(detail.moves);
          setReplayOpen(true);
          return;
        }
      } catch {
        // fallback below
      }
    }
    if (replayMoves.length > 0) {
      setReplayOpen(true);
    } else {
      showToast("Replay unavailable for this match.");
    }
  };

  const copyText = async (text: string, type: "code" | "link") => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(type);
      showToast(type === "code" ? "Room code copied!" : "Invitation link copied!");
      window.setTimeout(() => setCopiedType(null), 1800);
    } catch {
      showToast("Copy failed — select and copy manually.");
    }
  };

  const p1Data = players.find((p) => p.seat === 1);
  const p2Data = players.find((p) => p.seat === 2);
  const player1 = { name: p1Data?.name ?? "Host", color: p1Data?.color ?? "#5EE0E9" };
  const player2 = { name: p2Data?.name ?? "Waiting…", color: p2Data?.color ?? "#FF7D9D" };
  const myPlayer = players.find((p) => p.seat === viewerSeat);
  const opponentPlayer = players.find((p) => p.seat !== viewerSeat);
  const stats = useMemo(() => getBoardStats(board, movesCount), [board, movesCount]);
  const inviteUrl =
    typeof window !== "undefined" ? `${window.location.origin}/room/${roomCode}` : `/room/${roomCode}`;

  const canPlay =
    roomStatus === "playing" &&
    connState === "connected" &&
    board.status === "playing" &&
    board.currentPlayer === viewerSeat;

  // Loading state
  if (!hydrated || loadingRoom) {
    return (
      <div className="flex min-h-dvh flex-col bg-[var(--bg-canvas)]">
        <Header />
        <div className="flex flex-1 items-center justify-center gap-2 text-sm text-[var(--text-secondary)]">
          <Loader2 className="h-4 w-4 animate-spin text-[var(--accent-p1)]" />
          Connecting to room {roomCode}…
        </div>
      </div>
    );
  }

  // Error state (expired / full / invalid room)
  if (!token && pageError) {
    return (
      <div className="flex min-h-dvh flex-col bg-[var(--bg-canvas)]">
        <Header />
        <main className="flex flex-1 items-center justify-center p-4">
          <div className="w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-6 text-center space-y-4">
            <WifiOff className="mx-auto h-10 w-10 text-rose-400" />
            <h1 className="text-xl font-bold text-[var(--text-primary)]">Room {roomCode}</h1>
            <p className="text-sm text-[var(--text-secondary)]">{pageError}</p>
            <button
              type="button"
              onClick={() => router.push("/")}
              className="rounded-xl bg-[var(--accent-p1)] px-5 py-2.5 text-sm font-bold text-[#10131C] hover:opacity-90 cursor-pointer"
            >
              Back to Main Menu
            </button>
          </div>
        </main>
      </div>
    );
  }

  // Join prompt for invited Player 2
  if (!token && roomInfo) {
    return (
      <div className="flex min-h-dvh flex-col bg-[var(--bg-canvas)]">
        <Header />
        <main className="flex flex-1 items-center justify-center p-4">
          <form
            onSubmit={handleJoinSubmit}
            className="w-full max-w-md rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-6 space-y-4"
          >
            <div>
              <p className="font-mono-num text-xs font-semibold uppercase tracking-[0.2em] text-[var(--accent-p1)]">
                Private Room • {roomCode}
              </p>
              <h1 className="mt-1 text-2xl font-bold text-[var(--text-primary)]">
                Join {roomInfo.players[0]?.name ?? "Host"}&apos;s Duel
              </h1>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                {roomInfo.board_size}×{roomInfo.board_size} grid •{" "}
                {roomInfo.turn_timer_seconds > 0
                  ? `${roomInfo.turn_timer_seconds}s turn timer`
                  : "No turn timer"}
              </p>
            </div>

            <div className="space-y-2">
              <label htmlFor="guest-name" className="text-[10px] font-semibold uppercase tracking-widest text-[var(--text-secondary)]">
                Your Name
              </label>
              <input
                id="guest-name"
                type="text"
                maxLength={24}
                required
                value={joinName}
                onChange={(e) => setJoinName(e.target.value)}
                className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] px-3 py-2.5 text-sm text-[var(--text-primary)] focus:border-[var(--accent-p2)] focus:outline-none"
              />
            </div>

            <div className="space-y-2">
              <span className="text-[10px] font-semibold uppercase tracking-widest text-[var(--text-secondary)]">
                Your Color
              </span>
              <div className="flex flex-wrap gap-2">
                {PLAYER_COLORS.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    onClick={() => setJoinColor(c.hex)}
                    aria-label={`Select ${c.name}`}
                    className={`h-7 w-7 rounded-full transition cursor-pointer ${
                      joinColor.toLowerCase() === c.hex.toLowerCase()
                        ? "ring-2 ring-white ring-offset-2 ring-offset-[var(--bg-panel)] scale-110"
                        : "opacity-75 hover:opacity-100"
                    }`}
                    style={{ backgroundColor: c.hex }}
                  />
                ))}
              </div>
            </div>

            {pageError && (
              <p className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                {pageError}
              </p>
            )}

            <button
              type="submit"
              disabled={joining}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-p2)] px-4 py-3 text-sm font-bold text-[#10131C] hover:opacity-90 disabled:opacity-60 cursor-pointer"
            >
              {joining ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              Join Match
            </button>
          </form>
        </main>
      </div>
    );
  }

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-[var(--bg-canvas)]">
      <Header
        compact
        onMenuAction={() =>
          roomStatus === "playing" && movesCount > 0 ? setConfirmLeave(true) : router.push("/")
        }
        onToggleSidebar={() => setSidebarOpen((o) => !o)}
        rightSlot={
          <div className="flex items-center gap-1.5">
            <span
              className={`hidden sm:inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium ${
                connState === "connected"
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
                  : connState === "reconnecting" || connState === "connecting"
                    ? "border-amber-500/40 bg-amber-500/10 text-amber-400"
                    : "border-rose-500/40 bg-rose-500/10 text-rose-400"
              }`}
            >
              {connState === "connected" ? (
                <Wifi className="h-3 w-3" />
              ) : connState === "reconnecting" || connState === "connecting" ? (
                <RefreshCw className="h-3 w-3 animate-spin" />
              ) : (
                <WifiOff className="h-3 w-3" />
              )}
              {connState === "connected" ? "Live" : connState === "reconnecting" ? "Reconnecting…" : connState === "connecting" ? "Connecting…" : "Offline"}
            </span>
            {board.status === "finished" && !showResults && (
              <button
                type="button"
                onClick={() => setShowResults(true)}
                className="flex h-8 items-center gap-1 rounded-lg bg-[var(--accent-victory)] px-2.5 text-xs font-bold text-[#10131C] cursor-pointer"
              >
                <Trophy className="h-3.5 w-3.5" />
                Results
              </button>
            )}
          </div>
        }
      />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <main className="flex min-w-0 flex-1 flex-col gap-2.5 sm:gap-3 p-2.5 sm:p-4 overflow-hidden">
          <div className="mx-auto w-full max-w-[1100px] shrink-0">
            <PlayerScorecards
              player1={player1}
              player2={player2}
              scores={board.scores}
              currentPlayer={board.currentPlayer}
              isFinished={board.status === "finished" || roomStatus === "waiting"}
              stats={stats}
              onlineStatus={{
                p1Connected: Boolean(p1Data?.connected),
                p2Connected: Boolean(p2Data?.connected),
                viewerSeat,
              }}
              turnSecondsLeft={turnSecondsLeft}
            />
          </div>

          <div className="relative mx-auto flex min-h-0 w-full max-w-[1100px] flex-1">
            <BoardCanvas
              ref={boardRef}
              board={board}
              player1={player1}
              player2={player2}
              themeId={prefs.theme}
              interactive
              canInteract={canPlay}
              onAttemptMove={handleMoveAttempt}
              onInvalidMove={showToast}
            />

            {/* Waiting Lobby Overlay */}
            {roomStatus === "waiting" && (
              <div className="absolute inset-0 z-20 flex items-center justify-center rounded-2xl bg-[var(--bg-canvas)]/86 p-4 backdrop-blur-sm">
                <div className="w-full max-w-sm rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-6 text-center space-y-4 shadow-2xl">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--accent-p1)]/15 text-[var(--accent-p1)]">
                    <Loader2 className="h-6 w-6 animate-spin" />
                  </div>
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--text-secondary)]">
                      Waiting for opponent • {board.size}×{board.size}
                    </p>
                    <div className="font-mono-num mt-2 text-3xl font-bold tracking-[0.28em] text-[var(--accent-p1)]">
                      {roomCode}
                    </div>
                    {turnTimerSetting > 0 && (
                      <p className="mt-1 text-xs text-[var(--text-secondary)]">
                        Turn timer: {turnTimerSetting}s per move
                      </p>
                    )}
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => copyText(roomCode, "code")}
                      className="flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] hover:border-[var(--accent-p1)] transition cursor-pointer"
                    >
                      {copiedType === "code" ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                      Copy Code
                    </button>
                    <button
                      type="button"
                      onClick={() => copyText(inviteUrl, "link")}
                      className="flex items-center justify-center gap-1.5 rounded-xl bg-[var(--accent-p1)] px-3 py-2 text-xs font-bold text-[#10131C] hover:opacity-90 transition cursor-pointer"
                    >
                      {copiedType === "link" ? <Check className="h-3.5 w-3.5" /> : <Link2 className="h-3.5 w-3.5" />}
                      Copy Invite Link
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Reconnecting banner */}
            {connState === "reconnecting" && (
              <div className="pointer-events-none absolute top-3 left-1/2 z-20 -translate-x-1/2 flex items-center gap-2 rounded-full border border-amber-500/50 bg-[var(--bg-panel)]/95 px-4 py-1.5 text-xs font-medium text-amber-300 shadow-lg">
                <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                Connection interrupted — reconnecting…
              </div>
            )}

            {/* Inline toast */}
            {toast && connState !== "reconnecting" && (
              <div className="pointer-events-none absolute top-3 left-1/2 z-20 -translate-x-1/2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-panel)]/95 px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] shadow-lg backdrop-blur-md">
                {toast}
              </div>
            )}
          </div>
        </main>

        <GameSidebar
          open={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          boardSize={board.size}
          stats={stats}
          elapsedSeconds={elapsedSeconds}
          player1={player1}
          player2={player2}
          modeLabel="Online Multiplayer"
          isOnline
          roomCode={roomCode}
          soundEnabled={prefs.soundEnabled}
          hapticsEnabled={prefs.hapticsEnabled}
          theme={prefs.theme}
          onZoomIn={() => boardRef.current?.zoomIn()}
          onZoomOut={() => boardRef.current?.zoomOut()}
          onResetZoom={() => boardRef.current?.resetZoom()}
          onFullscreen={() => boardRef.current?.toggleFullscreen()}
          onToggleSound={toggleSound}
          onToggleHaptics={toggleHaptics}
          onSelectTheme={setTheme}
          onReturnMenu={() =>
            roomStatus === "playing" && movesCount > 0 ? setConfirmLeave(true) : router.push("/")
          }
        />
      </div>

      <VictoryModal
        open={board.status === "finished" && showResults}
        board={board}
        player1={player1}
        player2={player2}
        durationSeconds={elapsedSeconds}
        isOnline
        rematchState={{
          myReady: Boolean(myPlayer?.rematch_ready),
          opponentReady: Boolean(opponentPlayer?.rematch_ready),
        }}
        onPlayAgain={handleRequestRematch}
        onReviewBoard={() => setShowResults(false)}
        onOpenReplay={handleOpenReplay}
        onReturnMenu={() => router.push("/")}
      />

      <ReplayModal
        open={replayOpen}
        title={`Room ${roomCode} Replay`}
        boardSize={board.size}
        player1={player1}
        player2={player2}
        moves={replayMoves}
        onClose={() => setReplayOpen(false)}
      />

      <ConfirmModal
        open={confirmLeave}
        title="Leave online match?"
        description="You can rejoin using this room link while your seat remains reserved."
        confirmLabel="Leave Room"
        onConfirm={() => {
          setConfirmLeave(false);
          router.push("/");
        }}
        onCancel={() => setConfirmLeave(false)}
      />
    </div>
  );
}
