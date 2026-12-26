"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Cpu,
  Globe,
  History,
  Play,
  SlidersHorizontal,
  Trash2,
  Trophy,
  Users,
} from "lucide-react";
import Link from "next/link";
import { Header } from "@/components/Header";
import { createOnlineRoom, wakeBackend } from "@/lib/api";
import {
  AI_DIFFICULTIES,
  BOARD_PRESETS,
  MAX_BOARD_SIZE,
  MIN_BOARD_SIZE,
  PLAYER_COLORS,
  THEME_OPTIONS,
  formatDuration,
  getBoardMetrics,
  getDifficultyLabel,
} from "@/lib/constants";
import { saveRoomToken } from "@/lib/storage";
import { useGameStore } from "@/store/useGameStore";
import type { AIDifficulty, GameMode, PlayerId, TurnTimerOption } from "@/types/game";

const TURN_TIMER_OPTIONS: { value: TurnTimerOption; label: string }[] = [
  { value: 0, label: "Off" },
  { value: 15, label: "15s" },
  { value: 30, label: "30s" },
  { value: 60, label: "60s" },
];

export default function HomePage() {
  const router = useRouter();
  const prefs = useGameStore((s) => s.prefs);
  const hydrated = useGameStore((s) => s.hydrated);
  const autosave = useGameStore((s) => s.autosave);
  const startGame = useGameStore((s) => s.startGame);
  const resumeAutosavedGame = useGameStore((s) => s.resumeAutosavedGame);
  const discardAutosave = useGameStore((s) => s.discardAutosave);
  const setTheme = useGameStore((s) => s.setTheme);
  const updatePrefs = useGameStore((s) => s.updatePrefs);

  const [mode, setMode] = useState<GameMode>("local");
  const [boardSize, setBoardSize] = useState<number>(5);
  const [p1Name, setP1Name] = useState("Player 1");
  const [p1Color, setP1Color] = useState("#5EE0E9");
  const [p2Name, setP2Name] = useState("Player 2");
  const [p2Color, setP2Color] = useState("#FF7D9D");
  const [aiDifficulty, setAiDifficulty] = useState<AIDifficulty>("medium");
  const [humanSeat, setHumanSeat] = useState<PlayerId>(1);

  const [onlineName, setOnlineName] = useState("Player");
  const [onlineColor, setOnlineColor] = useState("#5EE0E9");
  const [turnTimer, setTurnTimer] = useState<TurnTimerOption>(0);
  const [joinCode, setJoinCode] = useState("");
  const [onlineBusy, setOnlineBusy] = useState(false);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [backendStatus, setBackendStatus] = useState<
    "idle" | "waking" | "ready" | "unconfigured" | "offline"
  >("idle");

  // Warm up the Render backend while the user sets up an online room
  useEffect(() => {
    if (mode !== "online" || backendStatus !== "idle") return;
    let cancelled = false;
    setBackendStatus("waking");
    wakeBackend().then((status) => {
      if (!cancelled) setBackendStatus(status);
    });
    return () => {
      cancelled = true;
    };
  }, [mode, backendStatus]);

  useEffect(() => {
    if (!hydrated) return;
    setBoardSize(prefs.defaultBoardSize);
    setP1Name(prefs.player1.name);
    setP1Color(prefs.player1.color);
    setP2Name(prefs.player2.name);
    setP2Color(prefs.player2.color);
    setAiDifficulty(prefs.defaultAIDifficulty);
    setOnlineName(prefs.onlineName);
    setOnlineColor(prefs.onlineColor);
    setTurnTimer(prefs.defaultTurnTimer);
  }, [hydrated, prefs]);

  const metrics = getBoardMetrics(boardSize);
  const isCustomSize = !BOARD_PRESETS.some((p) => p.size === boardSize);

  const handleStartOffline = () => {
    const cleanP1 = p1Name.trim() || "Player 1";
    const cleanP2 = p2Name.trim() || "Player 2";
    const safeP2Color =
      p1Color.toLowerCase() === p2Color.toLowerCase()
        ? PLAYER_COLORS.find((c) => c.hex.toLowerCase() !== p1Color.toLowerCase())?.hex ?? "#FF7D9D"
        : p2Color;

    if (mode === "local") {
      startGame({
        mode: "local",
        size: boardSize,
        player1: { name: cleanP1, color: p1Color },
        player2: { name: cleanP2, color: safeP2Color },
      });
    } else {
      const diffLabel = AI_DIFFICULTIES.find((d) => d.id === aiDifficulty)?.label ?? "AI";
      const aiConfig = { name: `DotBot (${diffLabel})`, color: safeP2Color };
      const humanConfig = { name: cleanP1, color: p1Color };
      startGame({
        mode: "ai",
        size: boardSize,
        player1: humanSeat === 1 ? humanConfig : aiConfig,
        player2: humanSeat === 1 ? aiConfig : humanConfig,
        aiDifficulty,
        humanSeat,
      });
    }
    router.push("/play");
  };

  const handleCreateRoom = async () => {
    setOnlineError(null);
    setOnlineBusy(true);
    try {
      const name = onlineName.trim() || "Player 1";
      updatePrefs({
        onlineName: name,
        onlineColor,
        defaultBoardSize: boardSize,
        defaultTurnTimer: turnTimer,
      });
      const res = await createOnlineRoom({
        board_size: boardSize,
        player_name: name,
        player_color: onlineColor,
        turn_timer_seconds: turnTimer,
      });
      saveRoomToken(res.room_code, res.player_token);
      router.push(`/room/${res.room_code}`);
    } catch (err) {
      setOnlineError(
        err instanceof Error
          ? err.message
          : "Could not reach the multiplayer server.",
      );
    } finally {
      setOnlineBusy(false);
    }
  };

  const handleJoinRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (cleaned.length < 4) {
      setOnlineError("Enter a valid room code (e.g. K7M4XP).");
      return;
    }
    updatePrefs({ onlineName: onlineName.trim() || "Player", onlineColor });
    setOnlineError(null);
    router.push(`/room/${cleaned}`);
  };

  const handleResumeAutosave = () => {
    if (resumeAutosavedGame()) {
      router.push("/play");
    }
  };

  const autosaveScores = autosave
    ? autosave.moves.reduce(
        (acc, m) => {
          acc[m.player] += m.completedBoxes.length;
          return acc;
        },
        { 1: 0, 2: 0 } as Record<1 | 2, number>,
      )
    : null;

  return (
    <div className="min-h-dvh flex flex-col">
      <Header />

      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center gap-5 px-4 py-6 sm:px-6 sm:py-8">
        {/* Compact Hero Strip */}
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.28 }}
          className="flex flex-col sm:flex-row sm:items-end justify-between gap-3"
        >
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[var(--accent-p1)]">
              Strategic Dots & Boxes Arena
            </p>
            <h1 className="mt-1 text-2xl sm:text-3xl font-bold tracking-tight text-[var(--text-primary)]">
              Dot Duel
            </h1>
            <p className="mt-0.5 text-sm text-[var(--text-secondary)]">
              Claim squares, chain double captures, and outmaneuver rivals from 3×3 to 30×30.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/history"
              className="flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] transition"
            >
              <History className="h-3.5 w-3.5" />
              Match History
            </Link>
            <Link
              href="/leaderboard"
              className="flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] transition"
            >
              <Trophy className="h-3.5 w-3.5 text-[var(--accent-victory)]" />
              Leaderboard
            </Link>
          </div>
        </motion.div>

        {/* Resume Autosaved Game Banner */}
        {autosave && autosaveScores && (
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--accent-victory)]/45 bg-[var(--bg-panel)] px-4 py-3"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-victory)]/15 text-[var(--accent-victory)]">
                <Play className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-[var(--text-primary)]">
                  Unfinished {autosave.size}×{autosave.size} {autosave.mode === "ai" ? "Computer" : "Local"} Match
                </div>
                <div className="font-mono-num text-xs text-[var(--text-secondary)] truncate">
                  {autosave.player1.name} {autosaveScores[1]} – {autosaveScores[2]} {autosave.player2.name} •{" "}
                  {autosave.moves.length} moves • {formatDuration(autosave.elapsedSeconds)}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={discardAutosave}
                title="Discard saved match"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] text-[var(--text-secondary)] hover:text-rose-400 hover:border-rose-400/50 transition cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={handleResumeAutosave}
                className="flex items-center gap-1.5 rounded-xl bg-[var(--accent-victory)] px-3.5 py-1.5 text-xs font-bold text-[#10131C] hover:opacity-90 transition cursor-pointer"
              >
                Resume Game
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </motion.div>
        )}

        {/* Main Setup Shell */}
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, delay: 0.04 }}
          className="grid gap-4 lg:grid-cols-[1.2fr_1fr]"
        >
          {/* Left Column: Mode & Board Size */}
          <div className="space-y-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4 sm:p-5">
            {/* Mode Tabs */}
            <div>
              <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--text-secondary)]">
                Game Mode
              </span>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {(
                  [
                    { id: "local", label: "Local", sub: "Pass & play", icon: Users },
                    { id: "ai", label: "Computer", sub: "4 AI levels", icon: Cpu },
                    { id: "online", label: "Online", sub: "Private room", icon: Globe },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  const active = mode === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setMode(item.id);
                        setOnlineError(null);
                      }}
                      className={`flex flex-col items-start rounded-xl border p-3 text-left transition cursor-pointer ${
                        active
                          ? "border-[var(--accent-p1)] bg-[var(--accent-p1)]/12"
                          : "border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] hover:border-[var(--border-strong)]"
                      }`}
                    >
                      <Icon
                        className={`h-4 w-4 ${
                          active ? "text-[var(--accent-p1)]" : "text-[var(--text-secondary)]"
                        }`}
                      />
                      <span className="mt-2 text-sm font-semibold text-[var(--text-primary)]">
                        {item.label}
                      </span>
                      <span className="text-[11px] text-[var(--text-secondary)]">{item.sub}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Board Size Presets */}
            <div>
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--text-secondary)]">
                  Board Size (Dots)
                </span>
                <span className="font-mono-num text-[11px] text-[var(--text-secondary)]">
                  {metrics.squares} squares • {metrics.lines} lines
                </span>
              </div>

              <div className="mt-2 grid grid-cols-2 sm:grid-cols-5 gap-2">
                {BOARD_PRESETS.map((preset) => {
                  const active = boardSize === preset.size;
                  return (
                    <button
                      key={preset.size}
                      type="button"
                      onClick={() => setBoardSize(preset.size)}
                      className={`flex flex-col items-center rounded-xl border px-2 py-2.5 text-center transition cursor-pointer ${
                        active
                          ? "border-[var(--accent-p1)] bg-[var(--accent-p1)]/14 shadow-[0_0_16px_rgba(94,224,233,0.16)]"
                          : "border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] hover:border-[var(--border-strong)]"
                      }`}
                    >
                      <span className="font-mono-num text-sm font-bold text-[var(--text-primary)]">
                        {preset.size}×{preset.size}
                      </span>
                      <span className="mt-0.5 text-[10px] font-medium text-[var(--accent-p1)]">
                        {preset.label}
                      </span>
                      <span className="font-mono-num text-[10px] text-[var(--text-secondary)]">
                        {preset.squares} sq
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Custom Slider 3x3 to 30x30 */}
              <div className="mt-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] px-3.5 py-3">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-1.5 font-medium text-[var(--text-secondary)]">
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    Custom Grid Size
                  </span>
                  <span className="font-mono-num font-bold text-[var(--text-primary)]">
                    {boardSize}×{boardSize}{" "}
                    <span className="font-normal text-[var(--text-secondary)]">
                      ({isCustomSize ? "Custom • " : ""}
                      {getDifficultyLabel(boardSize)})
                    </span>
                  </span>
                </div>
                <input
                  type="range"
                  min={MIN_BOARD_SIZE}
                  max={MAX_BOARD_SIZE}
                  value={boardSize}
                  onChange={(e) => setBoardSize(Number(e.target.value))}
                  aria-label="Custom board size from 3 to 30"
                  className="duel-slider mt-2.5 w-full"
                />
                <div className="mt-1 flex justify-between font-mono-num text-[10px] text-[var(--text-secondary)]">
                  <span>3×3</span>
                  <span>10×10</span>
                  <span>20×20</span>
                  <span>30×30</span>
                </div>
              </div>
            </div>

            {/* Theme Selector */}
            <div>
              <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--text-secondary)]">
                Arena Theme
              </span>
              <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 gap-2">
                {THEME_OPTIONS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTheme(t.id)}
                    className={`rounded-xl border px-2.5 py-2 text-left transition cursor-pointer ${
                      prefs.theme === t.id
                        ? "border-[var(--accent-p1)] bg-[var(--accent-p1)]/12"
                        : "border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="h-3 w-3 rounded-full border border-white/25 shrink-0"
                        style={{ backgroundColor: t.boardBg }}
                      />
                      <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                        {t.label}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Right Column: Player Setup & Primary CTA */}
          <div className="flex flex-col justify-between gap-4 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4 sm:p-5">
            {mode !== "online" ? (
              <div className="space-y-4">
                {/* Player 1 */}
                <div className="space-y-2">
                  <label
                    htmlFor="p1-name"
                    className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--text-secondary)]"
                  >
                    {mode === "ai" ? "Your Name & Color" : "Player 1"}
                  </label>
                  <input
                    id="p1-name"
                    type="text"
                    maxLength={24}
                    value={p1Name}
                    onChange={(e) => setP1Name(e.target.value)}
                    placeholder="Player 1"
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/60 focus:border-[var(--accent-p1)] focus:outline-none"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {PLAYER_COLORS.map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        onClick={() => setP1Color(c.hex)}
                        title={c.name}
                        aria-label={`Select ${c.name} for Player 1`}
                        className={`h-6 w-6 rounded-full transition cursor-pointer ${
                          p1Color.toLowerCase() === c.hex.toLowerCase()
                            ? "ring-2 ring-white ring-offset-2 ring-offset-[var(--bg-panel)] scale-110"
                            : "opacity-75 hover:opacity-100"
                        }`}
                        style={{ backgroundColor: c.hex }}
                      />
                    ))}
                  </div>
                </div>

                {mode === "local" ? (
                  <div className="space-y-2">
                    <label
                      htmlFor="p2-name"
                      className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--text-secondary)]"
                    >
                      Player 2
                    </label>
                    <input
                      id="p2-name"
                      type="text"
                      maxLength={24}
                      value={p2Name}
                      onChange={(e) => setP2Name(e.target.value)}
                      placeholder="Player 2"
                      className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/60 focus:border-[var(--accent-p2)] focus:outline-none"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      {PLAYER_COLORS.map((c) => (
                        <button
                          key={c.hex}
                          type="button"
                          onClick={() => setP2Color(c.hex)}
                          title={c.name}
                          aria-label={`Select ${c.name} for Player 2`}
                          className={`h-6 w-6 rounded-full transition cursor-pointer ${
                            p2Color.toLowerCase() === c.hex.toLowerCase()
                              ? "ring-2 ring-white ring-offset-2 ring-offset-[var(--bg-panel)] scale-110"
                              : "opacity-75 hover:opacity-100"
                          }`}
                          style={{ backgroundColor: c.hex }}
                        />
                      ))}
                    </div>
                  </div>
                ) : (
                  <>
                    {/* AI Difficulty Selector */}
                    <div className="space-y-2">
                      <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--text-secondary)]">
                        Computer Difficulty
                      </span>
                      <div className="grid grid-cols-2 gap-1.5">
                        {AI_DIFFICULTIES.map((diff) => (
                          <button
                            key={diff.id}
                            type="button"
                            onClick={() => setAiDifficulty(diff.id)}
                            className={`rounded-xl border px-3 py-2 text-left transition cursor-pointer ${
                              aiDifficulty === diff.id
                                ? "border-[var(--accent-p2)] bg-[var(--accent-p2)]/12"
                                : "border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] hover:border-[var(--border-strong)]"
                            }`}
                          >
                            <div className="text-xs font-semibold text-[var(--text-primary)]">
                              {diff.label}
                            </div>
                            <div className="text-[10px] text-[var(--text-secondary)]">
                              {diff.summary}
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* First Move Choice */}
                    <div className="space-y-1.5">
                      <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--text-secondary)]">
                        First Turn
                      </span>
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={() => setHumanSeat(1)}
                          className={`rounded-lg border py-1.5 text-xs font-medium transition cursor-pointer ${
                            humanSeat === 1
                              ? "border-[var(--accent-p1)] bg-[var(--accent-p1)]/12 text-[var(--text-primary)]"
                              : "border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] text-[var(--text-secondary)]"
                          }`}
                        >
                          You Go First
                        </button>
                        <button
                          type="button"
                          onClick={() => setHumanSeat(2)}
                          className={`rounded-lg border py-1.5 text-xs font-medium transition cursor-pointer ${
                            humanSeat === 2
                              ? "border-[var(--accent-p2)] bg-[var(--accent-p2)]/12 text-[var(--text-primary)]"
                              : "border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] text-[var(--text-secondary)]"
                          }`}
                        >
                          Computer First
                        </button>
                      </div>
                    </div>

                    {/* Opponent Color */}
                    <div className="space-y-1.5">
                      <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--text-secondary)]">
                        Computer Color
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {PLAYER_COLORS.map((c) => (
                          <button
                            key={c.hex}
                            type="button"
                            onClick={() => setP2Color(c.hex)}
                            title={c.name}
                            aria-label={`Select ${c.name} for Computer`}
                            className={`h-6 w-6 rounded-full transition cursor-pointer ${
                              p2Color.toLowerCase() === c.hex.toLowerCase()
                                ? "ring-2 ring-white ring-offset-2 ring-offset-[var(--bg-panel)] scale-110"
                                : "opacity-75 hover:opacity-100"
                            }`}
                            style={{ backgroundColor: c.hex }}
                          />
                        ))}
                      </div>
                    </div>
                  </>
                )}
              </div>
            ) : (
              /* Online Multiplayer Room Setup */
              <div className="space-y-4">
                {backendStatus !== "idle" && (
                  <div
                    className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 text-[11px] font-medium ${
                      backendStatus === "ready"
                        ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-400"
                        : backendStatus === "waking"
                          ? "border-amber-500/35 bg-amber-500/10 text-amber-300"
                          : "border-rose-500/35 bg-rose-500/10 text-rose-300"
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        backendStatus === "ready"
                          ? "bg-emerald-400"
                          : backendStatus === "waking"
                            ? "bg-amber-300 animate-pulse"
                            : "bg-rose-400"
                      }`}
                    />
                    {backendStatus === "ready"
                      ? "Multiplayer server ready"
                      : backendStatus === "waking"
                        ? "Connecting / waking Render server…"
                        : backendStatus === "unconfigured"
                          ? "Set NEXT_PUBLIC_API_URL in Vercel to enable online rooms"
                          : "Multiplayer server unreachable (retrying on action)"}
                  </div>
                )}

                <div className="space-y-2">
                  <label
                    htmlFor="online-name"
                    className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--text-secondary)]"
                  >
                    Your Display Name & Color
                  </label>
                  <input
                    id="online-name"
                    type="text"
                    maxLength={24}
                    value={onlineName}
                    onChange={(e) => setOnlineName(e.target.value)}
                    placeholder="Your nickname"
                    className="w-full rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/60 focus:border-[var(--accent-p1)] focus:outline-none"
                  />
                  <div className="flex flex-wrap gap-1.5">
                    {PLAYER_COLORS.map((c) => (
                      <button
                        key={c.hex}
                        type="button"
                        onClick={() => setOnlineColor(c.hex)}
                        title={c.name}
                        aria-label={`Select ${c.name}`}
                        className={`h-6 w-6 rounded-full transition cursor-pointer ${
                          onlineColor.toLowerCase() === c.hex.toLowerCase()
                            ? "ring-2 ring-white ring-offset-2 ring-offset-[var(--bg-panel)] scale-110"
                            : "opacity-75 hover:opacity-100"
                        }`}
                        style={{ backgroundColor: c.hex }}
                      />
                    ))}
                  </div>
                </div>

                {/* Optional Turn Timer */}
                <div className="space-y-1.5">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--text-secondary)]">
                    Turn Timer (Optional)
                  </span>
                  <div className="grid grid-cols-4 gap-1.5">
                    {TURN_TIMER_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setTurnTimer(opt.value)}
                        className={`font-mono-num rounded-lg border py-1.5 text-xs font-medium transition cursor-pointer ${
                          turnTimer === opt.value
                            ? "border-[var(--accent-p1)] bg-[var(--accent-p1)]/12 text-[var(--text-primary)]"
                            : "border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] text-[var(--text-secondary)]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleCreateRoom}
                  disabled={onlineBusy}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-p1)] px-4 py-2.5 text-sm font-bold text-[#10131C] transition hover:opacity-90 disabled:opacity-60 cursor-pointer"
                >
                  <Globe className="h-4 w-4" />
                  {onlineBusy ? "Creating Room…" : `Create ${boardSize}×${boardSize} Private Room`}
                </button>

                <div className="flex items-center gap-2 text-[10px] uppercase tracking-widest text-[var(--text-secondary)]">
                  <div className="h-px flex-1 bg-[var(--border-subtle)]" />
                  or join with code
                  <div className="h-px flex-1 bg-[var(--border-subtle)]" />
                </div>

                <form onSubmit={handleJoinRoom} className="flex gap-2">
                  <input
                    type="text"
                    maxLength={8}
                    value={joinCode}
                    onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                    placeholder="ROOM CODE"
                    aria-label="Room code"
                    className="font-mono-num flex-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] px-3 py-2 text-sm uppercase tracking-[0.18em] text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/50 focus:border-[var(--accent-p2)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="rounded-xl border border-[var(--accent-p2)]/60 bg-[var(--accent-p2)]/15 px-4 py-2 text-sm font-semibold text-[var(--accent-p2)] hover:bg-[var(--accent-p2)]/25 transition cursor-pointer"
                  >
                    Join
                  </button>
                </form>

                {onlineError && (
                  <p className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                    {onlineError}
                  </p>
                )}
              </div>
            )}

            {mode !== "online" && (
              <button
                type="button"
                onClick={handleStartOffline}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--accent-p1)] px-5 py-3 text-sm font-bold text-[#10131C] shadow-[0_0_24px_rgba(94,224,233,0.28)] transition hover:opacity-92 active:scale-[0.99] cursor-pointer"
              >
                <Play className="h-4 w-4 fill-current" />
                Start {boardSize}×{boardSize} {mode === "ai" ? "vs Computer" : "Local Duel"}
              </button>
            )}
          </div>
        </motion.div>

        {/* Compact How-to-play Rules Footer */}
        <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-1.5 text-[11px] text-[var(--text-secondary)]">
          <span>Click between dots or tap two adjacent dots</span>
          <span>•</span>
          <span>Complete all 4 sides in the same color to fill the box, score +1 &amp; earn an extra turn</span>
          <span>•</span>
          <span>Local &amp; AI modes work offline with autosave</span>
        </div>
      </main>
    </div>
  );
}
