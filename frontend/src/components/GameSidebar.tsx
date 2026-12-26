"use client";

import { useState } from "react";
import {
  Home,
  Maximize2,
  Pause,
  Play,
  PlusCircle,
  RotateCcw,
  Scan,
  Smartphone,
  Undo2,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  BOARD_PRESETS,
  MAX_BOARD_SIZE,
  MIN_BOARD_SIZE,
  THEME_OPTIONS,
  formatDuration,
  getDifficultyLabel,
} from "@/lib/constants";
import type { BoardStats, PlayerConfig, ThemeId } from "@/types/game";

interface GameSidebarProps {
  open: boolean;
  onClose: () => void;
  boardSize: number;
  stats: BoardStats;
  elapsedSeconds: number;
  player1: PlayerConfig;
  player2: PlayerConfig;
  modeLabel: string;
  isOnline?: boolean;
  isPaused?: boolean;
  canUndo?: boolean;
  soundEnabled: boolean;
  hapticsEnabled: boolean;
  theme: ThemeId;
  roomCode?: string;
  onPauseResume?: () => void;
  onUndo?: () => void;
  onRestart?: () => void;
  onNewGame?: () => void;
  onChangeSize?: (size: number) => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  onFullscreen: () => void;
  onToggleSound: () => void;
  onToggleHaptics: () => void;
  onSelectTheme: (theme: ThemeId) => void;
  onReturnMenu: () => void;
}

export function GameSidebar({
  open,
  onClose,
  boardSize,
  stats,
  elapsedSeconds,
  player1,
  player2,
  modeLabel,
  isOnline = false,
  isPaused = false,
  canUndo = false,
  soundEnabled,
  hapticsEnabled,
  theme,
  roomCode,
  onPauseResume,
  onUndo,
  onRestart,
  onNewGame,
  onChangeSize,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onFullscreen,
  onToggleSound,
  onToggleHaptics,
  onSelectTheme,
  onReturnMenu,
}: GameSidebarProps) {
  const [customSize, setCustomSize] = useState(boardSize);

  const panelBody = (
    <div className="flex h-full flex-col gap-4 overflow-y-auto p-4">
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
        <div>
          <h2 className="text-xs font-bold uppercase tracking-[0.16em] text-[var(--text-primary)]">
            Match Dashboard
          </h2>
          <p className="text-[11px] text-[var(--text-secondary)]">
            {modeLabel} • {boardSize}×{boardSize} ({getDifficultyLabel(boardSize)})
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close controls panel"
          className="flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Live Match Stats */}
      <div className="grid grid-cols-2 gap-2">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] p-2.5">
          <div className="text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">Duration</div>
          <div className="font-mono-num mt-0.5 text-base font-bold text-[var(--text-primary)]">
            {formatDuration(elapsedSeconds)}
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] p-2.5">
          <div className="text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">Complete</div>
          <div className="font-mono-num mt-0.5 text-base font-bold text-[var(--accent-victory)]">
            {stats.completionPct}%
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] p-2.5">
          <div className="text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">Boxes</div>
          <div className="font-mono-num mt-0.5 text-sm font-semibold text-[var(--text-primary)]">
            {stats.capturedBoxes} <span className="text-[var(--text-secondary)] font-normal">/ {stats.remainingBoxes} left</span>
          </div>
        </div>
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] p-2.5">
          <div className="text-[10px] uppercase tracking-wider text-[var(--text-secondary)]">Moves</div>
          <div className="font-mono-num mt-0.5 text-sm font-semibold text-[var(--text-primary)]">
            {stats.totalMoves} <span className="text-[var(--text-secondary)] font-normal">/ {stats.remainingMoves} left</span>
          </div>
        </div>
      </div>

      {/* Territory Distribution */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] p-3 space-y-2">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          Territory Distribution
        </div>
        <div className="flex items-center justify-between text-xs">
          <span className="truncate font-medium" style={{ color: player1.color }}>
            {player1.name}
          </span>
          <span className="font-mono-num text-[var(--text-primary)]">{stats.p1BoardPct}%</span>
        </div>
        <div className="flex items-center justify-between text-xs">
          <span className="truncate font-medium" style={{ color: player2.color }}>
            {player2.name}
          </span>
          <span className="font-mono-num text-[var(--text-primary)]">{stats.p2BoardPct}%</span>
        </div>
        {roomCode && (
          <div className="mt-1 border-t border-[var(--border-subtle)] pt-2 flex items-center justify-between text-[11px]">
            <span className="text-[var(--text-secondary)]">Room Code</span>
            <span className="font-mono-num font-bold tracking-widest text-[var(--accent-p1)]">
              {roomCode}
            </span>
          </div>
        )}
      </div>

      {/* Match Controls */}
      <div className="space-y-2">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          Controls
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {!isOnline && onPauseResume && (
            <button
              type="button"
              onClick={onPauseResume}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] px-2.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-p1)] transition cursor-pointer"
            >
              {isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
              {isPaused ? "Resume" : "Pause"}
            </button>
          )}
          {!isOnline && onUndo && (
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] px-2.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
            >
              <Undo2 className="h-3.5 w-3.5" />
              Undo
            </button>
          )}
          {!isOnline && onRestart && (
            <button
              type="button"
              onClick={onRestart}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] px-2.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] transition cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Restart
            </button>
          )}
          {!isOnline && onNewGame && (
            <button
              type="button"
              onClick={onNewGame}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] px-2.5 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-p1)] transition cursor-pointer"
            >
              <PlusCircle className="h-3.5 w-3.5" />
              New Game
            </button>
          )}
        </div>
      </div>

      {/* Board Size Switcher (Local & AI) */}
      {!isOnline && onChangeSize && (
        <div className="space-y-2">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
            Board Size
          </div>
          <div className="grid grid-cols-5 gap-1">
            {BOARD_PRESETS.map((preset) => (
              <button
                key={preset.size}
                type="button"
                onClick={() => {
                  setCustomSize(preset.size);
                  onChangeSize(preset.size);
                }}
                className={`font-mono-num rounded-lg py-1.5 text-[11px] font-semibold transition cursor-pointer ${
                  boardSize === preset.size
                    ? "bg-[var(--accent-p1)] text-[#10131C]"
                    : "border border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                {preset.size}×{preset.size}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2 pt-1">
            <input
              type="range"
              min={MIN_BOARD_SIZE}
              max={MAX_BOARD_SIZE}
              value={customSize}
              onChange={(e) => setCustomSize(Number(e.target.value))}
              aria-label="Custom board size"
              className="duel-slider flex-1"
            />
            <button
              type="button"
              onClick={() => onChangeSize(customSize)}
              className="font-mono-num shrink-0 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] px-2 py-1 text-[11px] font-semibold text-[var(--text-primary)] hover:border-[var(--accent-p1)] cursor-pointer"
            >
              Set {customSize}×{customSize}
            </button>
          </div>
        </div>
      )}

      {/* Viewport & Zoom */}
      <div className="space-y-2">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          Viewport
        </div>
        <div className="grid grid-cols-4 gap-1.5">
          <button
            type="button"
            onClick={onZoomOut}
            title="Zoom out"
            className="flex h-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onZoomIn}
            title="Zoom in"
            className="flex h-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onResetZoom}
            title="Reset zoom / fit board"
            className="flex h-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer"
          >
            <Scan className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onFullscreen}
            title="Toggle fullscreen"
            className="flex h-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer"
          >
            <Maximize2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Audio, Haptics & Themes */}
      <div className="space-y-2">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
          Feedback & Theme
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onToggleSound}
            className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-medium transition cursor-pointer ${
              soundEnabled
                ? "border-[var(--accent-p1)]/60 bg-[var(--accent-p1)]/10 text-[var(--accent-p1)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] text-[var(--text-secondary)]"
            }`}
          >
            {soundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            Sound {soundEnabled ? "On" : "Off"}
          </button>
          <button
            type="button"
            onClick={onToggleHaptics}
            className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-xs font-medium transition cursor-pointer ${
              hapticsEnabled
                ? "border-[var(--accent-p1)]/60 bg-[var(--accent-p1)]/10 text-[var(--accent-p1)]"
                : "border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] text-[var(--text-secondary)]"
            }`}
          >
            <Smartphone className="h-3.5 w-3.5" />
            Vibrate {hapticsEnabled ? "On" : "Off"}
          </button>
        </div>
        <div className="grid grid-cols-2 gap-1.5 pt-1">
          {THEME_OPTIONS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => onSelectTheme(t.id)}
              className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium transition cursor-pointer ${
                theme === t.id
                  ? "border-[var(--accent-p1)] bg-[var(--accent-p1)]/15 text-[var(--text-primary)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Keyboard hints */}
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)]/60 p-2.5 text-[10px] leading-relaxed text-[var(--text-secondary)]">
        <span className="font-semibold text-[var(--text-primary)]">Keys:</span> Arrows move •{" "}
        <kbd className="rounded border border-[var(--border-subtle)] px-1">O</kbd> H/V •{" "}
        <kbd className="rounded border border-[var(--border-subtle)] px-1">Enter</kbd> draw •{" "}
        <kbd className="rounded border border-[var(--border-subtle)] px-1">R</kbd> fit •{" "}
        <kbd className="rounded border border-[var(--border-subtle)] px-1">F</kbd> full
      </div>

      <div className="mt-auto pt-2 border-t border-[var(--border-subtle)]">
        <button
          type="button"
          onClick={onReturnMenu}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] px-3 py-2.5 text-xs font-semibold text-[var(--text-primary)] hover:border-rose-400/60 hover:text-rose-300 transition cursor-pointer"
        >
          <Home className="h-3.5 w-3.5" />
          Return to Main Menu
        </button>
      </div>
    </div>
  );

  if (!open) return null;

  return (
    <>
      {/* Desktop collapsible rail */}
      <aside className="hidden lg:block w-72 shrink-0 border-l border-[var(--border-subtle)] bg-[var(--bg-panel)]">
        {panelBody}
      </aside>

      {/* Mobile / tablet slide-over drawer */}
      <div className="fixed inset-0 z-40 lg:hidden">
        <div className="absolute inset-0 bg-black/60 backdrop-blur-xs" onClick={onClose} />
        <aside className="absolute right-0 top-0 bottom-0 w-[min(320px,88vw)] border-l border-[var(--border-subtle)] bg-[var(--bg-panel)] shadow-2xl">
          {panelBody}
        </aside>
      </div>
    </>
  );
}
