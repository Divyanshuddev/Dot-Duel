"use client";

import { useEffect, useState } from "react";
import { Medal, Trophy, WifiOff } from "lucide-react";
import { Header } from "@/components/Header";
import { fetchGlobalStats, fetchLeaderboard, isBackendConfigured } from "@/lib/api";
import type { GlobalStats, LeaderboardEntry } from "@/types/game";

export default function LeaderboardPage() {
  const [mode, setMode] = useState<"" | "online" | "ai">("");
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [stats, setStats] = useState<GlobalStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [offlineError, setOfflineError] = useState<string | null>(null);

  useEffect(() => {
    if (!isBackendConfigured()) {
      setLoading(false);
      setOfflineError("Backend URL is not configured yet. Set NEXT_PUBLIC_API_URL in Vercel to your Render service URL.");
      return;
    }
    setLoading(true);
    setOfflineError(null);
    Promise.all([fetchLeaderboard(mode || undefined), fetchGlobalStats()])
      .then(([board, global]) => {
        setEntries(board);
        setStats(global);
      })
      .catch((err) => {
        setOfflineError(
          err instanceof Error
            ? `Leaderboard unreachable (${err.message}). If using Render free tier, wait a few seconds for cold start and retry.`
            : "Leaderboard server is currently unreachable.",
        );
      })
      .finally(() => {
        setLoading(false);
      });
  }, [mode]);

  return (
    <div className="min-h-dvh flex flex-col bg-[var(--bg-canvas)]">
      <Header />

      <main className="mx-auto w-full max-w-5xl flex-1 space-y-5 px-4 py-6 sm:px-6">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--accent-victory)]">
            Global Rankings
          </p>
          <h1 className="mt-1 flex items-center gap-2 text-2xl font-bold text-[var(--text-primary)]">
            <Trophy className="h-6 w-6 text-[var(--accent-victory)]" />
            Leaderboard
          </h1>
        </div>

        {/* Platform Totals */}
        {stats && !offlineError && (
          <div className="grid grid-cols-3 gap-3">
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Total Matches
              </div>
              <div className="font-mono-num mt-1 text-2xl font-bold text-[var(--text-primary)]">
                {stats.total_matches}
              </div>
            </div>
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Boxes Claimed
              </div>
              <div className="font-mono-num mt-1 text-2xl font-bold text-[var(--accent-p1)]">
                {stats.total_boxes_captured}
              </div>
            </div>
            <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-4">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--text-secondary)]">
                Players Ranked
              </div>
              <div className="font-mono-num mt-1 text-2xl font-bold text-[var(--accent-p2)]">
                {stats.total_players}
              </div>
            </div>
          </div>
        )}

        {/* Mode Filter */}
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: "", label: "Overall" },
              { id: "online", label: "Online Rooms" },
              { id: "ai", label: "vs Computer" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id || "all"}
              type="button"
              onClick={() => setMode(tab.id)}
              className={`rounded-xl border px-3.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                mode === tab.id
                  ? "border-[var(--accent-victory)] bg-[var(--accent-victory)]/15 text-[var(--text-primary)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-panel)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Rankings Table */}
        {offlineError ? (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-10 text-center space-y-2">
            <WifiOff className="mx-auto h-8 w-8 text-[var(--text-secondary)]" />
            <p className="text-sm text-[var(--text-secondary)]">{offlineError}</p>
          </div>
        ) : loading ? (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-10 text-center text-sm text-[var(--text-secondary)]">
            Loading leaderboard…
          </div>
        ) : entries.length === 0 ? (
          <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] p-10 text-center text-sm text-[var(--text-secondary)]">
            No ranked players yet in this category. Complete a match to claim #1!
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-panel)]">
            <table className="w-full min-w-[540px] text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--border-subtle)] text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--text-secondary)]">
                  <th className="px-4 py-3 w-16">Rank</th>
                  <th className="px-4 py-3">Player</th>
                  <th className="px-4 py-3 text-right">W / L / D</th>
                  <th className="px-4 py-3 text-right">Win Rate</th>
                  <th className="px-4 py-3 text-right">Boxes</th>
                  <th className="px-4 py-3 text-right">Best Streak</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)]/70">
                {entries.map((entry) => {
                  const medalColor =
                    entry.rank === 1
                      ? "#FBBF24"
                      : entry.rank === 2
                        ? "#CBD5E1"
                        : entry.rank === 3
                          ? "#FB923C"
                          : null;

                  return (
                    <tr
                      key={entry.display_name}
                      className="hover:bg-[var(--bg-panel-elevated)]/60 transition"
                    >
                      <td className="px-4 py-3 font-mono-num font-bold">
                        {medalColor ? (
                          <span className="inline-flex items-center gap-1" style={{ color: medalColor }}>
                            <Medal className="h-4 w-4" />#{entry.rank}
                          </span>
                        ) : (
                          <span className="text-[var(--text-secondary)]">#{entry.rank}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 font-semibold text-[var(--text-primary)]">
                        {entry.display_name}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num text-xs">
                        <span className="text-emerald-400 font-semibold">{entry.wins}</span>
                        <span className="text-[var(--text-secondary)]">
                          {" "}
                          / {entry.losses} / {entry.draws}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num">
                        <div className="inline-flex items-center gap-2">
                          <div className="hidden sm:block h-1.5 w-16 overflow-hidden rounded-full bg-[var(--border-subtle)]">
                            <div
                              className="h-full rounded-full bg-[var(--accent-p1)]"
                              style={{ width: `${Math.min(100, entry.win_rate)}%` }}
                            />
                          </div>
                          <span className="text-xs font-semibold text-[var(--text-primary)]">
                            {entry.win_rate.toFixed(1)}%
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num text-xs text-[var(--accent-p1)] font-semibold">
                        {entry.boxes_captured}
                      </td>
                      <td className="px-4 py-3 text-right font-mono-num text-xs text-[var(--accent-victory)]">
                        {entry.best_streak}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </div>
  );
}
