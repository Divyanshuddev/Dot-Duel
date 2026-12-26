"use client";

import { useEffect, useMemo, useState } from "react";
import { Cpu, Globe, PlayCircle, Trash2, Users } from "lucide-react";
import { Header } from "@/components/Header";
import { ReplayModal } from "@/components/ReplayModal";
import { fetchServerMatchDetail, fetchServerMatches, isBackendConfigured } from "@/lib/api";
import { formatDuration } from "@/lib/constants";
import {
  clearLocalHistory,
  loadLocalHistory,
  removeLocalHistoryItem,
} from "@/lib/storage";
import type { MatchDetail, MatchSummary } from "@/types/game";

export default function HistoryPage() {
  const [localMatches, setLocalMatches] = useState<MatchDetail[]>([]);
  const [serverMatches, setServerMatches] = useState<MatchSummary[]>([]);
  const [serverOnline, setServerOnline] = useState<boolean>(true);
  const [modeFilter, setModeFilter] = useState<"all" | "local" | "ai" | "online">("all");
  const [replayMatch, setReplayMatch] = useState<MatchDetail | null>(null);
  const [loadingReplayId, setLoadingReplayId] = useState<string | null>(null);

  useEffect(() => {
    setLocalMatches(loadLocalHistory());
    if (!isBackendConfigured()) {
      setServerOnline(false);
      return;
    }
    fetchServerMatches({ limit: 80 })
      .then((rows) => {
        setServerMatches(rows.map((r) => ({ ...r, source: "server" as const })));
        setServerOnline(true);
      })
      .catch(() => {
        setServerOnline(false);
      });
  }, []);

  // Merge local + server matches, avoiding near-duplicate entries submitted from same browser
  const combinedMatches = useMemo(() => {
    const all: MatchSummary[] = [...localMatches];
    for (const s of serverMatches) {
      const duplicateLocal = localMatches.some(
        (l) =>
          l.board_size === s.board_size &&
          l.mode === s.mode &&
          l.player1_name === s.player1_name &&
          l.player2_name === s.player2_name &&
          l.player1_score === s.player1_score &&
          l.player2_score === s.player2_score &&
          Math.abs(new Date(l.created_at).getTime() - new Date(s.created_at).getTime()) < 15000,
      );
      if (!duplicateLocal) all.push(s);
    }
    all.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    if (modeFilter === "all") return all;
    return all.filter((m) => m.mode === modeFilter);
  }, [localMatches, serverMatches, modeFilter]);

  const personalStats = useMemo(() => {
    const total = combinedMatches.length;
    let p1Wins = 0;
    let draws = 0;
    let boxes = 0;
    const sizeFreq = new Map<number, number>();
    for (const m of combinedMatches) {
      boxes += m.player1_score + m.player2_score;
      if (m.winner === 0) draws++;
      else if (m.winner === 1) p1Wins++;
      sizeFreq.set(m.board_size, (sizeFreq.get(m.board_size) ?? 0) + 1);
    }
    let favSize = 5;
    let favCount = 0;
    sizeFreq.forEach((cnt, size) => {
      if (cnt > favCount) {
        favCount = cnt;
        favSize = size;
      }
    });
    return {
      total,
      draws,
      boxes,
      p1Wins,
      losses: Math.max(0, total - p1Wins - draws),
      favSize: total > 0 ? `${favSize}×${favSize}` : "—",
    };
  }, [combinedMatches]);

  const openReplay = async (m: MatchSummary) => {
    if ("moves" in m && Array.isArray((m as MatchDetail).moves) && (m as MatchDetail).moves.length > 0) {
      setReplayMatch(m as MatchDetail);
      return;
    }
    setLoadingReplayId(m.id);
    try {
      const detail = await fetchServerMatchDetail(m.id);
      setReplayMatch(detail);
    } catch {
      // ignore unavailable replay
    } finally {
      setLoadingReplayId(null);
    }
  };

  const handleDeleteLocal = (id: string) => {
    removeLocalHistoryItem(id);
    setLocalMatches(loadLocalHistory());
  };

  const handleClearLocal = () => {
    clearLocalHistory();
    setLocalMatches([]);
  };

  return (
    <div className="min-h-dvh flex flex-col bg-[var(--bg-canvas)]">
      <Header />

      <main className="mx-auto w-full max-w-5xl flex-1 space-y-5 px-4 py-6 sm:px-6">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--accent-p1)]">
              Archive &amp; Replays
            </p>
            <h1 className="mt-1 text-2xl font-bold text-[var(--text-primary)]">Match History</h1>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              {serverOnline
                ? "Showing saved local games and synced database records."
                : "Offline mode — showing matches stored on this device."}
            </p>
          </div>

          {localMatches.length > 0 && (
            <button
              type="button"
              onClick={handleClearLocal}
              className="flex items-center gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-3 py-2 text-xs text-[var(--text-secondary)] hover:text-rose-400 hover:border-rose-400/50 transition cursor-pointer"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear Local History
            </button>
          )}
        </div>

        {/* Personal Stats Summary */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Matches Recorded
            </div>
            <div className="font-mono-num mt-1 text-2xl font-bold text-[var(--text-primary)]">
              {personalStats.total}
            </div>
          </div>
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              P1 W / L / D
            </div>
            <div className="font-mono-num mt-1 text-2xl font-bold text-[var(--accent-p1)]">
              {personalStats.p1Wins}
              <span className="text-[var(--text-secondary)] text-base font-normal">
                /{personalStats.losses}/{personalStats.draws}
              </span>
            </div>
          </div>
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Total Boxes
            </div>
            <div className="font-mono-num mt-1 text-2xl font-bold text-[var(--accent-victory)]">
              {personalStats.boxes}
            </div>
          </div>
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
              Favorite Grid
            </div>
            <div className="font-mono-num mt-1 text-2xl font-bold text-[var(--text-primary)]">
              {personalStats.favSize}
            </div>
          </div>
        </div>

        {/* Mode Filter */}
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: "all", label: "All Modes" },
              { id: "local", label: "Local" },
              { id: "ai", label: "vs Computer" },
              { id: "online", label: "Online" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setModeFilter(tab.id)}
              className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                modeFilter === tab.id
                  ? "border-[var(--accent-p1)] bg-[var(--accent-p1)]/15 text-[var(--text-primary)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Matches List */}
        {combinedMatches.length === 0 ? (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-10 text-center text-sm text-[var(--text-secondary)]">
            No completed matches yet. Finish a game to inspect statistics and watch move-by-move replays.
          </div>
        ) : (
          <div className="space-y-2">
            {combinedMatches.map((m) => {
              const Icon = m.mode === "ai" ? Cpu : m.mode === "online" ? Globe : Users;
              return (
                <div
                  key={`${m.source ?? "local"}-${m.id}`}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] px-4 py-3 hover:border-[var(--border-strong)] transition"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] text-[var(--text-secondary)]">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5 text-sm font-semibold">
                        <span style={{ color: m.player1_color }} className="truncate">
                          {m.player1_name}
                        </span>
                        <span className="font-mono-num text-[var(--text-primary)]">
                          {m.player1_score} – {m.player2_score}
                        </span>
                        <span style={{ color: m.player2_color }} className="truncate">
                          {m.player2_name}
                        </span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 font-mono-num text-[11px] text-[var(--text-secondary)]">
                        <span>{m.board_size}×{m.board_size}</span>
                        <span>•</span>
                        <span>{formatDuration(m.duration_seconds)}</span>
                        <span>•</span>
                        <span>{m.winner === 0 ? "Draw" : `${m.winner_name} won`}</span>
                        <span>•</span>
                        <span>{new Date(m.created_at).toLocaleDateString()}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openReplay(m)}
                      disabled={loadingReplayId === m.id}
                      className="flex items-center gap-1.5 rounded-xl border border-[var(--accent-p1)]/50 bg-[var(--accent-p1)]/10 px-3 py-1.5 text-xs font-semibold text-[var(--accent-p1)] hover:bg-[var(--accent-p1)]/20 transition cursor-pointer"
                    >
                      <PlayCircle className="h-3.5 w-3.5" />
                      {loadingReplayId === m.id ? "Loading…" : "Replay"}
                    </button>
                    {m.source === "local" && (
                      <button
                        type="button"
                        onClick={() => handleDeleteLocal(m.id)}
                        aria-label="Delete local match"
                        className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-rose-400 hover:border-rose-400/40 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      <ReplayModal
        open={replayMatch !== null}
        title={
          replayMatch
            ? `${replayMatch.player1_name} vs ${replayMatch.player2_name}`
            : "Match Replay"
        }
        boardSize={replayMatch?.board_size ?? 5}
        player1={{
          name: replayMatch?.player1_name ?? "P1",
          color: replayMatch?.player1_color ?? "#5EE0E9",
        }}
        player2={{
          name: replayMatch?.player2_name ?? "P2",
          color: replayMatch?.player2_color ?? "#FF7D9D",
        }}
        moves={replayMatch?.moves ?? []}
        onClose={() => setReplayMatch(null)}
      />
    </div>
  );
}
