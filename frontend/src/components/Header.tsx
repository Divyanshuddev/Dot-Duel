"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { History, Palette, Trophy, Volume2, VolumeX, PanelRightOpen, Menu } from "lucide-react";
import { THEME_OPTIONS } from "@/lib/constants";
import { useGameStore } from "@/store/useGameStore";

interface HeaderProps {
  compact?: boolean;
  onMenuAction?: () => void;
  onToggleSidebar?: () => void;
  rightSlot?: React.ReactNode;
}

export function DotDuelLogo({ size = 26 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="32" height="32" rx="8" fill="var(--bg-panel-elevated)" stroke="var(--border-subtle)" />
      <rect x="9" y="9" width="14" height="14" rx="2" fill="var(--accent-p1)" fillOpacity="0.22" />
      <line x1="8" y1="8" x2="24" y2="8" stroke="var(--accent-p1)" strokeWidth="2.8" strokeLinecap="round" />
      <line x1="24" y1="8" x2="24" y2="24" stroke="var(--accent-p2)" strokeWidth="2.8" strokeLinecap="round" />
      <line x1="8" y1="24" x2="24" y2="24" stroke="var(--accent-p1)" strokeWidth="2.4" strokeOpacity="0.65" strokeLinecap="round" />
      <circle cx="8" cy="8" r="2.6" fill="var(--text-primary)" />
      <circle cx="24" cy="8" r="2.6" fill="var(--text-primary)" />
      <circle cx="8" cy="24" r="2.6" fill="var(--text-primary)" />
      <circle cx="24" cy="24" r="2.6" fill="var(--text-primary)" />
    </svg>
  );
}

export function Header({ compact = false, onMenuAction, onToggleSidebar, rightSlot }: HeaderProps) {
  const pathname = usePathname();
  const theme = useGameStore((s) => s.prefs.theme);
  const soundEnabled = useGameStore((s) => s.prefs.soundEnabled);
  const setTheme = useGameStore((s) => s.setTheme);
  const toggleSound = useGameStore((s) => s.toggleSound);

  const cycleTheme = () => {
    const idx = THEME_OPTIONS.findIndex((t) => t.id === theme);
    const next = THEME_OPTIONS[(idx + 1) % THEME_OPTIONS.length];
    setTheme(next.id);
  };

  const navLinks = [
    { href: "/", label: "Play" },
    { href: "/history", label: "History", icon: History },
    { href: "/leaderboard", label: "Leaderboard", icon: Trophy },
  ];

  const brand = (
    <span className="flex items-center gap-2.5">
      <DotDuelLogo size={compact ? 24 : 28} />
      <span className="text-sm sm:text-base font-bold tracking-tight text-[var(--text-primary)]">
        DOT <span className="text-[var(--accent-p1)]">DUEL</span>
      </span>
    </span>
  );

  return (
    <header className="sticky top-0 z-30 h-13 border-b border-[var(--border-subtle)] bg-[var(--bg-panel)]/90 backdrop-blur-md">
      <div className="mx-auto flex h-full max-w-[1600px] items-center justify-between gap-2 px-3 sm:px-5">
        <div className="flex items-center gap-4">
          {onMenuAction ? (
            <button
              type="button"
              onClick={onMenuAction}
              className="flex items-center gap-2 rounded-lg px-1 py-1 hover:opacity-90 transition cursor-pointer"
              title="Return to main menu"
            >
              {brand}
            </button>
          ) : (
            <Link href="/" className="flex items-center gap-2 rounded-lg px-1 py-1 hover:opacity-90 transition">
              {brand}
            </Link>
          )}

          {!compact && (
            <nav aria-label="Primary navigation" className="hidden sm:flex items-center gap-1">
              {navLinks.map((item) => {
                const active =
                  item.href === "/" ? pathname === "/" : pathname?.startsWith(item.href);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                      active
                        ? "bg-[var(--bg-panel-elevated)] text-[var(--text-primary)] border border-[var(--border-subtle)]"
                        : "text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-panel-elevated)]/60"
                    }`}
                  >
                    {Icon ? <Icon className="h-3.5 w-3.5" /> : null}
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          )}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          {rightSlot}

          {!compact && (
            <div className="flex sm:hidden items-center gap-1">
              <Link
                href="/history"
                aria-label="History"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <History className="h-4 w-4" />
              </Link>
              <Link
                href="/leaderboard"
                aria-label="Leaderboard"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                <Trophy className="h-4 w-4" />
              </Link>
            </div>
          )}

          <button
            type="button"
            onClick={cycleTheme}
            title={`Switch theme (current: ${THEME_OPTIONS.find((t) => t.id === theme)?.label})`}
            aria-label="Switch color theme"
            className="flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] px-2.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] transition cursor-pointer"
          >
            <Palette className="h-3.5 w-3.5" />
            <span className="hidden md:inline">
              {THEME_OPTIONS.find((t) => t.id === theme)?.label}
            </span>
          </button>

          <button
            type="button"
            onClick={toggleSound}
            title={soundEnabled ? "Mute sound effects" : "Enable sound effects"}
            aria-label={soundEnabled ? "Mute sound effects" : "Enable sound effects"}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--border-strong)] transition cursor-pointer"
          >
            {soundEnabled ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
          </button>

          {onToggleSidebar && (
            <button
              type="button"
              onClick={onToggleSidebar}
              aria-label="Toggle game controls panel"
              title="Game controls & stats"
              className="flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-panel-elevated)] px-2.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-p1)] transition cursor-pointer"
            >
              <PanelRightOpen className="hidden sm:block h-4 w-4" />
              <Menu className="sm:hidden h-4 w-4" />
              <span className="hidden sm:inline">Controls</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
