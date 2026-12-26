"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Pause, Play, Trophy } from "lucide-react";
import { BoardCanvas, type BoardCanvasHandle } from "@/components/BoardCanvas";
import { ConfirmModal } from "@/components/ConfirmModal";
import { GameSidebar } from "@/components/GameSidebar";
import { Header } from "@/components/Header";
import { PlayerScorecards } from "@/components/PlayerScorecards";
import { ReplayModal } from "@/components/ReplayModal";
import { VictoryModal } from "@/components/VictoryModal";
import { AI_DIFFICULTIES } from "@/lib/constants";
import { getBoardStats } from "@/lib/gameEngine";
import { useGameStore } from "@/store/useGameStore";
import type { EdgeCoord } from "@/types/game";

type PendingConfirm =
  | { kind: "menu" }
  | { kind: "restart" }
  | { kind: "new" }
  | { kind: "size"; size: number }
  | null;

export default function PlayPage() {
  const router = useRouter();
  const boardRef = useRef<BoardCanvasHandle | null>(null);

  const hydrated = useGameStore((s) => s.hydrated);
  const hasActiveSession = useGameStore((s) => s.hasActiveSession);
  const mode = useGameStore((s) => s.mode);
  const aiDifficulty = useGameStore((s) => s.aiDifficulty);
  const humanSeat = useGameStore((s) => s.humanSeat);
  const player1 = useGameStore((s) => s.player1);
  const player2 = useGameStore((s) => s.player2);
  const board = useGameStore((s) => s.board);
  const isPaused = useGameStore((s) => s.isPaused);
  const elapsedSeconds = useGameStore((s) => s.elapsedSeconds);
  const prefs = useGameStore((s) => s.prefs);

  const resumeAutosavedGame = useGameStore((s) => s.resumeAutosavedGame);
  const playMove = useGameStore((s) => s.playMove);
  const triggerAIMove = useGameStore((s) => s.triggerAIMove);
  const undoMove = useGameStore((s) => s.undoMove);
  const pauseGame = useGameStore((s) => s.pauseGame);
  const resumeGame = useGameStore((s) => s.resumeGame);
  const restartGame = useGameStore((s) => s.restartGame);
  const changeBoardSize = useGameStore((s) => s.changeBoardSize);
  const tickTimer = useGameStore((s) => s.tickTimer);
  const abandonGame = useGameStore((s) => s.abandonGame);
  const toggleSound = useGameStore((s) => s.toggleSound);
  const toggleHaptics = useGameStore((s) => s.toggleHaptics);
  const setTheme = useGameStore((s) => s.setTheme);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showResults, setShowResults] = useState(true);
  const [replayOpen, setReplayOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState<PendingConfirm>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [aiThinking, setAiThinking] = useState(false);

  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2200);
  }, []);

  // Open sidebar by default on large desktop screens
  useEffect(() => {
    if (typeof window !== "undefined" && window.innerWidth >= 1280) {
      setSidebarOpen(true);
    }
  }, []);

  // If user reloads /play directly, restore autosaved game if present, else bounce to menu
  useEffect(() => {
    if (!hydrated) return;
    if (!hasActiveSession) {
      const restored = resumeAutosavedGame();
      if (!restored) {
        router.replace("/");
      }
    }
  }, [hydrated, hasActiveSession, resumeAutosavedGame, router]);

  // Match timer tick
  useEffect(() => {
    if (!hasActiveSession || isPaused || board.status !== "playing") return;
    const id = window.setInterval(tickTimer, 1000);
    return () => window.clearInterval(id);
  }, [hasActiveSession, isPaused, board.status, tickTimer]);

  // Reset results modal visibility when starting a fresh round
  useEffect(() => {
    if (board.status === "playing") {
      setShowResults(true);
    }
  }, [board.status]);

  // Schedule AI move naturally when it is the computer's turn
  useEffect(() => {
    if (
      !hasActiveSession ||
      mode !== "ai" ||
      isPaused ||
      board.status !== "playing" ||
      board.currentPlayer === humanSeat
    ) {
      setAiThinking(false);
      return;
    }

    setAiThinking(true);
    const delayMs = board.size >= 15 ? 180 : aiDifficulty === "expert" ? 320 : 260;
    const timer = window.setTimeout(() => {
      triggerAIMove();
      setAiThinking(false);
    }, delayMs);

    return () => window.clearTimeout(timer);
  }, [hasActiveSession, mode, isPaused, board.status, board.currentPlayer, board.moves.length, board.size, humanSeat, aiDifficulty, triggerAIMove]);

  // Global gameplay keyboard shortcuts (P pause, Z/U undo, M mute)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const k = e.key.toLowerCase();
      if (k === "p" && board.status === "playing") {
        if (isPaused) resumeGame();
        else pauseGame();
      } else if ((k === "z" || k === "u") && board.moves.length > 0 && !isPaused) {
        const count = undoMove();
        if (count > 0) showToast(`Undid ${count} move${count > 1 ? "s" : ""}.`);
      } else if (k === "m") {
        toggleSound();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [board.status, board.moves.length, isPaused, pauseGame, resumeGame, undoMove, toggleSound, showToast]);

  const stats = useMemo(() => getBoardStats(board), [board]);
  const isUnfinished = board.status === "playing" && board.moves.length > 0;
  const canPlayerInteract =
    !isPaused &&
    board.status === "playing" &&
    (mode === "local" || board.currentPlayer === humanSeat);

  const handleMoveAttempt = useCallback(
    (edge: EdgeCoord) => {
      const move = playMove(edge.orientation, edge.row, edge.col);
      if (move && move.completedBoxes.length >= 2) {
        showToast("Double capture! +2 boxes & extra turn.");
      }
    },
    [playMove, showToast],
  );

  const requestAction = (action: PendingConfirm) => {
    if (!action) return;
    if (isUnfinished) {
      setConfirmAction(action);
    } else {
      executeAction(action);
    }
  };

  const executeAction = (action: NonNullable<PendingConfirm>) => {
    setConfirmAction(null);
    if (action.kind === "menu" || action.kind === "new") {
      abandonGame();
      router.push("/");
    } else if (action.kind === "restart") {
      restartGame();
      showToast("Board restarted.");
    } else if (action.kind === "size") {
      changeBoardSize(action.size);
      showToast(`Switched to ${action.size}×${action.size} grid.`);
    }
  };

  const modeLabel =
    mode === "ai"
      ? `vs Computer (${AI_DIFFICULTIES.find((d) => d.id === aiDifficulty)?.label ?? aiDifficulty})`
      : "Local Multiplayer";

  if (!hydrated || !hasActiveSession) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[var(--bg-canvas)] text-sm text-[var(--text-secondary)]">
        Loading arena…
      </div>
    );
  }

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-[var(--bg-canvas)]">
      <Header
        compact
        onMenuAction={() => requestAction({ kind: "menu" })}
        onToggleSidebar={() => setSidebarOpen((o) => !o)}
        rightSlot={
          board.status === "finished" && !showResults ? (
            <button
              type="button"
              onClick={() => setShowResults(true)}
              className="flex h-8 items-center gap-1.5 rounded-lg bg-[var(--accent-victory)] px-2.5 text-xs font-bold text-[#10131C] hover:opacity-90 cursor-pointer"
            >
              <Trophy className="h-3.5 w-3.5" />
              Results
            </button>
          ) : (
            <button
              type="button"
              onClick={() => (isPaused ? resumeGame() : pauseGame())}
              disabled={board.status !== "playing"}
              aria-label={isPaused ? "Resume game" : "Pause game"}
              className="hidden sm:flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] px-2.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] disabled:opacity-40 cursor-pointer"
            >
              {isPaused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
              {isPaused ? "Resume" : "Pause"}
            </button>
          )
        }
      />

      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Main Game Stage */}
        <main className="flex min-w-0 flex-1 flex-col gap-2.5 sm:gap-3 p-2.5 sm:p-4 overflow-hidden">
          <div className="mx-auto w-full max-w-[1100px] shrink-0">
            <PlayerScorecards
              player1={player1}
              player2={player2}
              scores={board.scores}
              currentPlayer={board.currentPlayer}
              isFinished={board.status === "finished"}
              stats={stats}
              isAI={mode === "ai"}
              aiDifficulty={aiDifficulty}
              aiThinking={aiThinking}
            />
          </div>

          {/* Central Canvas Arena */}
          <div className="relative mx-auto flex min-h-0 w-full max-w-[1100px] flex-1">
            <BoardCanvas
              ref={boardRef}
              board={board}
              player1={player1}
              player2={player2}
              themeId={prefs.theme}
              interactive
              canInteract={canPlayerInteract}
              onAttemptMove={handleMoveAttempt}
              onInvalidMove={showToast}
            />

            {/* Toast Pill */}
            {toast && (
              <div className="pointer-events-none absolute top-3 left-1/2 z-20 -translate-x-1/2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-panel)]/95 px-3.5 py-1.5 text-xs font-medium text-[var(--text-primary)] shadow-lg backdrop-blur-md">
                {toast}
              </div>
            )}

            {/* Pause Overlay */}
            {isPaused && board.status === "playing" && (
              <div className="absolute inset-0 z-20 flex flex-col items-center justify-center rounded-2xl bg-[var(--bg-canvas)]/82 backdrop-blur-sm">
                <Pause className="h-10 w-10 text-[var(--accent-p1)]" />
                <h2 className="mt-2 text-xl font-bold text-[var(--text-primary)]">Game Paused</h2>
                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                  Press P or click below to continue
                </p>
                <div className="mt-4 flex gap-2">
                  <button
                    type="button"
                    onClick={resumeGame}
                    className="flex items-center gap-1.5 rounded-xl bg-[var(--accent-p1)] px-5 py-2 text-sm font-bold text-[#10131C] hover:opacity-90 cursor-pointer"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    Resume
                  </button>
                  <button
                    type="button"
                    onClick={() => requestAction({ kind: "restart" })}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-4 py-2 text-sm font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] cursor-pointer"
                  >
                    Restart
                  </button>
                </div>
              </div>
            )}
          </div>
        </main>

        {/* Collapsible Dashboard & Controls Sidebar */}
        <GameSidebar
          open={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          boardSize={board.size}
          stats={stats}
          elapsedSeconds={elapsedSeconds}
          player1={player1}
          player2={player2}
          modeLabel={modeLabel}
          isPaused={isPaused}
          canUndo={board.moves.length > 0 && board.status === "playing"}
          soundEnabled={prefs.soundEnabled}
          hapticsEnabled={prefs.hapticsEnabled}
          theme={prefs.theme}
          onPauseResume={() => (isPaused ? resumeGame() : pauseGame())}
          onUndo={() => {
            const count = undoMove();
            if (count > 0) showToast(`Undid ${count} move${count > 1 ? "s" : ""}.`);
          }}
          onRestart={() => requestAction({ kind: "restart" })}
          onNewGame={() => requestAction({ kind: "new" })}
          onChangeSize={(size) => requestAction({ kind: "size", size })}
          onZoomIn={() => boardRef.current?.zoomIn()}
          onZoomOut={() => boardRef.current?.zoomOut()}
          onResetZoom={() => boardRef.current?.resetZoom()}
          onFullscreen={() => boardRef.current?.toggleFullscreen()}
          onToggleSound={toggleSound}
          onToggleHaptics={toggleHaptics}
          onSelectTheme={setTheme}
          onReturnMenu={() => requestAction({ kind: "menu" })}
        />
      </div>

      {/* Results Celebration Modal */}
      <VictoryModal
        open={board.status === "finished" && showResults}
        board={board}
        player1={player1}
        player2={player2}
        durationSeconds={elapsedSeconds}
        onPlayAgain={restartGame}
        onChangeSize={() => {
          setShowResults(false);
          setSidebarOpen(true);
        }}
        onReviewBoard={() => setShowResults(false)}
        onOpenReplay={() => setReplayOpen(true)}
        onReturnMenu={() => {
          abandonGame();
          router.push("/");
        }}
      />

      {/* Move-by-Move Replay Viewer */}
      <ReplayModal
        open={replayOpen}
        title={`${player1.name} vs ${player2.name}`}
        boardSize={board.size}
        player1={player1}
        player2={player2}
        moves={board.moves}
        onClose={() => setReplayOpen(false)}
      />

      {/* Abandon / Restart Confirmation */}
      <ConfirmModal
        open={confirmAction !== null}
        title={
          confirmAction?.kind === "restart"
            ? "Restart current match?"
            : confirmAction?.kind === "size"
              ? `Switch to ${confirmAction.size}×${confirmAction.size}?`
              : "Leave unfinished match?"
        }
        description={
          confirmAction?.kind === "restart"
            ? "All drawn lines and captured squares in this match will be cleared."
            : confirmAction?.kind === "size"
              ? "Changing the board size starts a fresh game and discards current progress."
              : "Leaving now will end this unfinished match."
        }
        confirmLabel={
          confirmAction?.kind === "restart"
            ? "Restart"
            : confirmAction?.kind === "size"
              ? "Switch Size"
              : "Leave Match"
        }
        onConfirm={() => confirmAction && executeAction(confirmAction)}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}
