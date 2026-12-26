"use client";

import { Clock, Cpu, Wifi, WifiOff } from "lucide-react";
import { getPlayerInitials, hexToRgba } from "@/lib/constants";
import type { BoardStats, PlayerConfig, PlayerId } from "@/types/game";

interface PlayerScorecardsProps {
  player1: PlayerConfig;
  player2: PlayerConfig;
  scores: { 1: number; 2: number };
  currentPlayer: PlayerId;
  isFinished: boolean;
  stats: BoardStats;
  isAI?: boolean;
  aiDifficulty?: string;
  aiThinking?: boolean;
  onlineStatus?: {
    p1Connected: boolean;
    p2Connected: boolean;
    viewerSeat?: PlayerId;
  };
  turnSecondsLeft?: number | null;
}

export function PlayerScorecards({
  player1,
  player2,
  scores,
  currentPlayer,
  isFinished,
  stats,
  isAI = false,
  aiDifficulty,
  aiThinking = false,
  onlineStatus,
  turnSecondsLeft,
}: PlayerScorecardsProps) {
  const renderCard = (
    seat: PlayerId,
    player: PlayerConfig,
    score: number,
    boardPct: number,
    connected?: boolean,
  ) => {
    const isActive = !isFinished && currentPlayer === seat;
    const isYou = onlineStatus?.viewerSeat === seat;
    const showTimer = isActive && turnSecondsLeft !== null && turnSecondsLeft !== undefined;

    return (
      <div
        className="relative flex min-w-0 flex-1 items-center justify-between gap-2.5 overflow-hidden rounded-xl border px-3 py-2.5 sm:px-4 sm:py-3 transition-all duration-200"
        style={{
          backgroundColor: "var(--bg-panel)",
          borderColor: isActive ? player.color : "var(--border-subtle)",
          boxShadow: isActive ? `0 0 0 1px ${hexToRgba(player.color, 0.5)}, 0 0 22px ${hexToRgba(player.color, 0.22)}` : "none",
        }}
      >
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <div
            className="flex h-9 w-9 sm:h-10 sm:w-10 shrink-0 items-center justify-center rounded-lg text-xs sm:text-sm font-bold"
            style={{
              backgroundColor: hexToRgba(player.color, 0.2),
              color: player.color,
              border: `1.5px solid ${hexToRgba(player.color, isActive ? 0.9 : 0.45)}`,
            }}
          >
            {getPlayerInitials(player.name)}
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-sm font-semibold text-[var(--text-primary)]">
                {player.name}
              </span>
              {isYou && (
                <span className="shrink-0 rounded bg-[var(--bg-panel-elevated)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  You
                </span>
              )}
              {isAI && seat === 2 && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded bg-[var(--bg-panel-elevated)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                  <Cpu className="h-2.5 w-2.5" />
                  {aiDifficulty ?? "AI"}
                </span>
              )}
              {onlineStatus && (
                <span
                  title={connected ? "Connected" : "Disconnected"}
                  className={`inline-flex shrink-0 items-center ${
                    connected ? "text-emerald-400" : "text-rose-400"
                  }`}
                >
                  {connected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
                </span>
              )}
            </div>

            <div className="mt-0.5 flex items-center gap-2 text-[11px] text-[var(--text-secondary)]">
              {isActive ? (
                <span className="flex items-center gap-1.5 font-medium" style={{ color: player.color }}>
                  <span
                    className="h-1.5 w-1.5 rounded-full animate-pulse"
                    style={{ backgroundColor: player.color }}
                  />
                  {aiThinking && isAI && seat === 2 ? "Thinking…" : "Active turn"}
                </span>
              ) : (
                <span className="font-mono-num">{boardPct}% board</span>
              )}

              {showTimer && (
                <span
                  className={`font-mono-num inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                    turnSecondsLeft <= 5
                      ? "bg-rose-500/20 text-rose-400"
                      : "bg-[var(--bg-panel-elevated)] text-[var(--text-primary)]"
                  }`}
                >
                  <Clock className="h-2.5 w-2.5" />
                  {turnSecondsLeft}s
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-col items-end shrink-0">
          <span
            className="font-mono-num text-2xl sm:text-3xl font-bold leading-none transition-transform"
            style={{ color: player.color }}
          >
            {score}
          </span>
          <span className="mt-0.5 text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
            {score === 1 ? "box" : "boxes"}
          </span>
        </div>
      </div>
    );
  };

  const totalBoardBoxes = stats.capturedBoxes + stats.mixedBoxes + stats.remainingBoxes;
  const p1Share = totalBoardBoxes > 0 ? (scores[1] / totalBoardBoxes) * 100 : 0;
  const p2Share = totalBoardBoxes > 0 ? (scores[2] / totalBoardBoxes) * 100 : 0;
  const mixedShare = totalBoardBoxes > 0 ? (stats.mixedBoxes / totalBoardBoxes) * 100 : 0;

  return (
    <div className="space-y-2">
      <div className="flex items-stretch gap-2.5 sm:gap-3">
        {renderCard(1, player1, scores[1], stats.p1BoardPct, onlineStatus?.p1Connected)}
        {renderCard(2, player2, scores[2], stats.p2BoardPct, onlineStatus?.p2Connected)}
      </div>

      {/* Real-time territory progress bar */}
      <div className="space-y-1">
        <div
          className="flex h-2 w-full overflow-hidden rounded-full border border-[var(--border-subtle)] bg-[var(--bg-panel)]"
          role="progressbar"
          aria-valuenow={stats.completionPct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`Board completion ${stats.completionPct}%`}
        >
          <div
            className="h-full transition-all duration-300 ease-out"
            style={{
              width: `${p1Share}%`,
              backgroundColor: player1.color,
            }}
          />
          <div
            className="h-full transition-all duration-300 ease-out bg-[var(--border-strong)]/60"
            style={{
              width: `${mixedShare}%`,
            }}
            title={`${stats.mixedBoxes} mixed-color unscored`}
          />
          <div className="h-full flex-1 bg-transparent" />
          <div
            className="h-full transition-all duration-300 ease-out"
            style={{
              width: `${p2Share}%`,
              backgroundColor: player2.color,
            }}
          />
        </div>
        <div className="flex items-center justify-between text-[10px] sm:text-[11px] font-mono-num text-[var(--text-secondary)]">
          <span>
            {stats.capturedBoxes} scored
            {stats.mixedBoxes > 0 ? ` • ${stats.mixedBoxes} mixed` : ""} • {stats.remainingBoxes} open ({stats.completionPct}%)
          </span>
          <span>{stats.remainingMoves} moves left</span>
        </div>
      </div>
    </div>
  );
}
