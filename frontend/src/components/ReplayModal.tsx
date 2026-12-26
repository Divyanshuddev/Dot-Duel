"use client";

import { useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  X,
} from "lucide-react";
import { BoardCanvas } from "@/components/BoardCanvas";
import { buildBoardFromMoves } from "@/lib/gameEngine";
import { useGameStore } from "@/store/useGameStore";
import type { MoveRecord, PlayerConfig } from "@/types/game";

interface ReplayModalProps {
  open: boolean;
  title?: string;
  boardSize: number;
  player1: PlayerConfig;
  player2: PlayerConfig;
  moves: MoveRecord[];
  onClose: () => void;
}

const SPEEDS = [0.5, 1, 2, 4];

export function ReplayModal({
  open,
  title = "Match Replay",
  boardSize,
  player1,
  player2,
  moves,
  onClose,
}: ReplayModalProps) {
  const themeId = useGameStore((s) => s.prefs.theme);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);

  useEffect(() => {
    if (open) {
      setStep(0);
      setPlaying(moves.length > 0);
    } else {
      setPlaying(false);
    }
  }, [open, moves.length]);

  useEffect(() => {
    if (!open || !playing) return;
    if (step >= moves.length) {
      setPlaying(false);
      return;
    }
    const ms = Math.max(90, Math.round(520 / speed));
    const timer = window.setTimeout(() => {
      setStep((prev) => Math.min(moves.length, prev + 1));
    }, ms);
    return () => window.clearTimeout(timer);
  }, [open, playing, step, moves.length, speed]);

  const replayBoard = useMemo(
    () => buildBoardFromMoves(boardSize, moves, step),
    [boardSize, moves, step],
  );

  const currentMove = step > 0 ? moves[step - 1] : null;
  const activeActor = currentMove ? (currentMove.player === 1 ? player1 : player2) : null;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3 sm:p-6 backdrop-blur-sm"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 8 }}
            className="flex h-[90dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Match replay viewer"
          >
            {/* Header */}
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-[var(--text-primary)]">{title}</h2>
                <p className="text-[11px] text-[var(--text-secondary)]">
                  {boardSize}×{boardSize} •{" "}
                  <span style={{ color: player1.color }}>
                    {player1.name} {replayBoard.scores[1]}
                  </span>{" "}
                  vs{" "}
                  <span style={{ color: player2.color }}>
                    {replayBoard.scores[2]} {player2.name}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close replay"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Canvas Arena */}
            <div className="relative flex-1 p-3 sm:p-4 min-h-0">
              <BoardCanvas
                board={replayBoard}
                player1={player1}
                player2={player2}
                themeId={themeId}
                interactive={false}
                canInteract={false}
              />
            </div>

            {/* Transport Controls */}
            <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] px-4 py-3 space-y-2.5">
              <div className="flex items-center gap-3">
                <span className="font-mono-num text-xs text-[var(--text-secondary)] w-16 shrink-0">
                  {step}/{moves.length}
                </span>
                <input
                  type="range"
                  min={0}
                  max={moves.length}
                  value={step}
                  onChange={(e) => {
                    setPlaying(false);
                    setStep(Number(e.target.value));
                  }}
                  aria-label="Replay move scrubber"
                  className="duel-slider flex-1"
                />
                <span className="hidden sm:inline text-xs text-[var(--text-secondary)] truncate max-w-[180px]">
                  {currentMove && activeActor
                    ? `${activeActor.name}: ${currentMove.orientation === "h" ? "H" : "V"}(${currentMove.row},${currentMove.col})${
                        currentMove.completedBoxes.length > 0
                          ? ` +${currentMove.completedBoxes.length}`
                          : ""
                      }`
                    : "Start of match"}
                </span>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setPlaying(false);
                      setStep(0);
                    }}
                    title="Jump to start"
                    aria-label="Jump to start"
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer"
                  >
                    <SkipBack className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPlaying(false);
                      setStep((s) => Math.max(0, s - 1));
                    }}
                    title="Previous move"
                    aria-label="Previous move"
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (step >= moves.length) setStep(0);
                      setPlaying((p) => !p);
                    }}
                    className="flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent-p1)] px-3.5 text-xs font-bold text-[#10131C] hover:opacity-90 cursor-pointer"
                  >
                    {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
                    {playing ? "Pause" : step >= moves.length ? "Replay" : "Play"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPlaying(false);
                      setStep((s) => Math.min(moves.length, s + 1));
                    }}
                    title="Next move"
                    aria-label="Next move"
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPlaying(false);
                      setStep(moves.length);
                    }}
                    title="Jump to end"
                    aria-label="Jump to end"
                    className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer"
                  >
                    <SkipForward className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="flex items-center gap-1">
                  {SPEEDS.map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      onClick={() => setSpeed(sp)}
                      className={`font-mono-num rounded-lg px-2 py-1 text-[11px] font-medium transition cursor-pointer ${
                        speed === sp
                          ? "bg-[var(--accent-p1)]/20 text-[var(--accent-p1)] border border-[var(--accent-p1)]/50"
                          : "border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      {sp}×
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
