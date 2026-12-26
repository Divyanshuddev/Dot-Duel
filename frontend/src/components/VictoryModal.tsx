"use client";

import { useEffect, useMemo, useRef } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Eye, Grid3X3, Home, PlayCircle, RotateCcw, Trophy, Handshake } from "lucide-react";
import { formatDuration, hexToRgba } from "@/lib/constants";
import type { BoardState, PlayerConfig } from "@/types/game";

interface VictoryModalProps {
  open: boolean;
  board: BoardState;
  player1: PlayerConfig;
  player2: PlayerConfig;
  durationSeconds: number;
  isOnline?: boolean;
  rematchState?: {
    myReady: boolean;
    opponentReady: boolean;
  };
  onPlayAgain: () => void;
  onChangeSize?: () => void;
  onReviewBoard: () => void;
  onOpenReplay?: () => void;
  onReturnMenu: () => void;
}

export function VictoryModal({
  open,
  board,
  player1,
  player2,
  durationSeconds,
  isOnline = false,
  rematchState,
  onPlayAgain,
  onChangeSize,
  onReviewBoard,
  onOpenReplay,
  onReturnMenu,
}: VictoryModalProps) {
  const confettiRef = useRef<HTMLCanvasElement | null>(null);

  const isDraw = board.winner === 0;
  const winnerPlayer = board.winner === 1 ? player1 : board.winner === 2 ? player2 : null;
  const accentColor = winnerPlayer ? winnerPlayer.color : "#FBBF24";

  const matchStats = useMemo(() => {
    let p1Doubles = 0;
    let p2Doubles = 0;
    let maxStreak = 0;
    let curStreak = 0;
    let streakOwner = 0;
    for (const m of board.moves) {
      if (!m) continue;
      if (m.completedBoxes.length >= 2) {
        if (m.player === 1) p1Doubles++;
        else p2Doubles++;
      }
      if (m.completedBoxes.length > 0) {
        if (m.player === streakOwner) {
          curStreak += m.completedBoxes.length;
        } else {
          streakOwner = m.player;
          curStreak = m.completedBoxes.length;
        }
        if (curStreak > maxStreak) maxStreak = curStreak;
      } else {
        curStreak = 0;
        streakOwner = 0;
      }
    }
    const total = board.totalBoxes || 1;
    return {
      p1Pct: Math.round((board.scores[1] / total) * 100),
      p2Pct: Math.round((board.scores[2] / total) * 100),
      p1Doubles,
      p2Doubles,
      maxStreak,
      movesCount: board.moves.length || board.totalLines,
    };
  }, [board]);

  // Lightweight celebratory confetti burst rendered on a one-shot canvas
  useEffect(() => {
    if (!open) return;
    const canvas = confettiRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const w = (canvas.width = window.innerWidth);
    const h = (canvas.height = window.innerHeight);
    const colors = isDraw
      ? [player1.color, player2.color, "#FBBF24"]
      : [accentColor, "#FBBF24", "#F4F6FC", player1.color, player2.color];

    const particles = Array.from({ length: 80 }, () => ({
      x: w * 0.5 + (Math.random() - 0.5) * 180,
      y: h * 0.35 + (Math.random() - 0.5) * 80,
      vx: (Math.random() - 0.5) * 13,
      vy: -Math.random() * 11 - 4,
      size: Math.random() * 7 + 4,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 0.25,
      color: colors[Math.floor(Math.random() * colors.length)],
      alpha: 1,
    }));

    let raf = 0;
    let frame = 0;
    const tick = () => {
      frame++;
      ctx.clearRect(0, 0, w, h);
      let alive = false;
      for (const p of particles) {
        p.vy += 0.24;
        p.vx *= 0.99;
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vrot;
        if (frame > 80) p.alpha -= 0.015;
        if (p.alpha > 0.02 && p.y < h + 40) {
          alive = true;
          ctx.save();
          ctx.globalAlpha = Math.max(0, p.alpha);
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.size / 2, -p.size / 3, p.size, p.size * 0.66);
          ctx.restore();
        }
      }
      if (alive && frame < 190) {
        raf = requestAnimationFrame(tick);
      } else {
        ctx.clearRect(0, 0, w, h);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [open, accentColor, isDraw, player1.color, player2.color]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        >
          <canvas
            ref={confettiRef}
            className="pointer-events-none fixed inset-0 z-0"
            aria-hidden="true"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 12 }}
            transition={{ type: "spring", stiffness: 280, damping: 24 }}
            className="relative z-10 w-full max-w-md overflow-hidden rounded-2xl border bg-[var(--bg-panel)] p-5 sm:p-6 shadow-2xl"
            style={{
              borderColor: hexToRgba(accentColor, 0.55),
              boxShadow: `0 0 42px ${hexToRgba(accentColor, 0.2)}`,
            }}
            role="dialog"
            aria-modal="true"
            aria-label="Match results"
          >
            <div className="flex flex-col items-center text-center">
              <div
                className="flex h-14 w-14 items-center justify-center rounded-2xl border"
                style={{
                  backgroundColor: hexToRgba(accentColor, 0.16),
                  borderColor: hexToRgba(accentColor, 0.5),
                  color: accentColor,
                }}
              >
                {isDraw ? <Handshake className="h-7 w-7" /> : <Trophy className="h-7 w-7" />}
              </div>

              <p className="mt-3 text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--text-secondary)]">
                Match Complete • {board.size}×{board.size} Grid
              </p>
              <h2 className="mt-1 text-2xl sm:text-3xl font-bold text-[var(--text-primary)]">
                {isDraw ? "It's a Draw!" : `${winnerPlayer?.name} Wins!`}
              </h2>
            </div>

            {/* Final Scores */}
            <div className="mt-5 grid grid-cols-2 gap-3">
              <div
                className="rounded-xl border p-3 text-center"
                style={{
                  borderColor: board.winner === 1 ? player1.color : "var(--border-subtle)",
                  backgroundColor: hexToRgba(player1.color, board.winner === 1 ? 0.12 : 0.05),
                }}
              >
                <div className="truncate text-xs font-medium text-[var(--text-secondary)]">
                  {player1.name}
                </div>
                <div className="font-mono-num mt-1 text-3xl font-bold" style={{ color: player1.color }}>
                  {board.scores[1]}
                </div>
                <div className="font-mono-num text-[11px] text-[var(--text-secondary)]">
                  {matchStats.p1Pct}% board
                </div>
              </div>

              <div
                className="rounded-xl border p-3 text-center"
                style={{
                  borderColor: board.winner === 2 ? player2.color : "var(--border-subtle)",
                  backgroundColor: hexToRgba(player2.color, board.winner === 2 ? 0.12 : 0.05),
                }}
              >
                <div className="truncate text-xs font-medium text-[var(--text-secondary)]">
                  {player2.name}
                </div>
                <div className="font-mono-num mt-1 text-3xl font-bold" style={{ color: player2.color }}>
                  {board.scores[2]}
                </div>
                <div className="font-mono-num text-[11px] text-[var(--text-secondary)]">
                  {matchStats.p2Pct}% board
                </div>
              </div>
            </div>

            {/* Match Statistics */}
            <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] p-3 text-center">
              <div>
                <div className="font-mono-num text-sm font-semibold text-[var(--text-primary)]">
                  {formatDuration(durationSeconds)}
                </div>
                <div className="text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                  Duration
                </div>
              </div>
              <div>
                <div className="font-mono-num text-sm font-semibold text-[var(--text-primary)]">
                  {matchStats.movesCount}
                </div>
                <div className="text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                  Moves
                </div>
              </div>
              <div>
                <div className="font-mono-num text-sm font-semibold text-[var(--text-primary)]">
                  {board.scores[1] + board.scores[2]}/{board.totalBoxes}
                </div>
                <div className="text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">
                  Scored
                </div>
              </div>
            </div>

            {board.totalBoxes - (board.scores[1] + board.scores[2]) > 0 && (
              <div className="mt-2 text-center text-[11px] text-[var(--text-secondary)]">
                Unscored mixed-color squares:{" "}
                <strong className="font-mono-num text-[var(--text-primary)]">
                  {board.totalBoxes - (board.scores[1] + board.scores[2])}
                </strong>
              </div>
            )}

            {board.moves.some(Boolean) && (
              <div className="mt-2 flex items-center justify-between px-1 text-[11px] text-[var(--text-secondary)]">
                <span>
                  Double captures: <strong className="font-mono-num text-[var(--text-primary)]">{matchStats.p1Doubles}</strong> /{" "}
                  <strong className="font-mono-num text-[var(--text-primary)]">{matchStats.p2Doubles}</strong>
                </span>
                <span>
                  Best streak: <strong className="font-mono-num text-[var(--accent-victory)]">{matchStats.maxStreak}</strong> boxes
                </span>
              </div>
            )}

            {/* Primary & Secondary Actions */}
            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onPlayAgain}
                disabled={isOnline && rematchState?.myReady}
                className="col-span-2 flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold text-[#10131C] transition hover:opacity-90 disabled:opacity-60 cursor-pointer"
                style={{ backgroundColor: accentColor }}
              >
                <RotateCcw className="h-4 w-4" />
                {isOnline
                  ? rematchState?.myReady
                    ? "Waiting for opponent…"
                    : rematchState?.opponentReady
                      ? "Accept Rematch"
                      : "Request Rematch"
                  : "Play Again"}
              </button>

              {onOpenReplay && (
                <button
                  type="button"
                  onClick={onOpenReplay}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] transition cursor-pointer"
                >
                  <PlayCircle className="h-3.5 w-3.5" />
                  Replay Match
                </button>
              )}

              <button
                type="button"
                onClick={onReviewBoard}
                className="flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] transition cursor-pointer"
              >
                <Eye className="h-3.5 w-3.5" />
                Review Board
              </button>

              {onChangeSize && (
                <button
                  type="button"
                  onClick={onChangeSize}
                  className="flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] transition cursor-pointer"
                >
                  <Grid3X3 className="h-3.5 w-3.5" />
                  Change Size
                </button>
              )}

              <button
                type="button"
                onClick={onReturnMenu}
                className={`flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] transition cursor-pointer ${
                  onChangeSize ? "" : "col-span-2"
                }`}
              >
                <Home className="h-3.5 w-3.5" />
                Main Menu
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
