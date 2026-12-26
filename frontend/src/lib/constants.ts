import type { AIDifficulty, ThemeId } from "@/types/game";

export const MIN_BOARD_SIZE = 3;
export const MAX_BOARD_SIZE = 30;

export interface BoardPreset {
  size: number;
  squares: number;
  lines: number;
  label: string;
  description: string;
}

export const BOARD_PRESETS: BoardPreset[] = [
  { size: 3, squares: 4, lines: 12, label: "Beginner", description: "Fast tactical sprint" },
  { size: 5, squares: 16, lines: 40, label: "Classic", description: "Balanced duel" },
  { size: 10, squares: 81, lines: 180, label: "Advanced", description: "Chain mastery" },
  { size: 15, squares: 196, lines: 420, label: "Expert", description: "Deep territory war" },
  { size: 20, squares: 361, lines: 760, label: "Extreme", description: "Marathon arena" },
];

export const AI_DIFFICULTIES: {
  id: AIDifficulty;
  label: string;
  summary: string;
}[] = [
  { id: "easy", label: "Easy", summary: "Random valid moves" },
  { id: "medium", label: "Medium", summary: "Completes open boxes" },
  { id: "hard", label: "Hard", summary: "Avoids gifting chains" },
  { id: "expert", label: "Expert", summary: "Double-cross endgame" },
];

export interface ColorSwatch {
  name: string;
  hex: string;
}

export const PLAYER_COLORS: ColorSwatch[] = [
  { name: "Electric Cyan", hex: "#5EE0E9" },
  { name: "Neon Pink", hex: "#FF7D9D" },
  { name: "Solar Amber", hex: "#FBBF24" },
  { name: "Emerald Pulse", hex: "#34D399" },
  { name: "Violet Nova", hex: "#A78BFA" },
  { name: "Sky Cobalt", hex: "#60A5FA" },
  { name: "Coral Ember", hex: "#FB923C" },
  { name: "Lime Volt", hex: "#A3E635" },
];

export interface CanvasTheme {
  id: ThemeId;
  label: string;
  description: string;
  boardBg: string;
  gridPaperLine: string | null;
  dotColor: string;
  dotHighlight: string;
  emptyLineColor: string;
  boxFillAlpha: number;
  boxStrokeAlpha: number;
  glowStrength: number;
  textOnBox: string;
  cursorColor: string;
  lastMoveAccent: string;
  fontFamily: string;
}

export const THEME_OPTIONS: CanvasTheme[] = [
  {
    id: "neon-dark",
    label: "Neon Dark",
    description: "Retro-futuristic cyber arena",
    boardBg: "#131722",
    gridPaperLine: null,
    dotColor: "#D8E1F0",
    dotHighlight: "#FFFFFF",
    emptyLineColor: "rgba(155, 167, 187, 0.14)",
    boxFillAlpha: 0.24,
    boxStrokeAlpha: 0.45,
    glowStrength: 10,
    textOnBox: "#F4F6FC",
    cursorColor: "#FBBF24",
    lastMoveAccent: "#FBBF24",
    fontFamily: '"Space Grotesk Variable", system-ui, sans-serif',
  },
  {
    id: "light",
    label: "Light Studio",
    description: "Crisp high-contrast board",
    boardBg: "#FFFFFF",
    gridPaperLine: null,
    dotColor: "#1E293B",
    dotHighlight: "#0F172A",
    emptyLineColor: "rgba(15, 23, 42, 0.10)",
    boxFillAlpha: 0.22,
    boxStrokeAlpha: 0.35,
    glowStrength: 0,
    textOnBox: "#0F172A",
    cursorColor: "#D97706",
    lastMoveAccent: "#F59E0B",
    fontFamily: '"Space Grotesk Variable", system-ui, sans-serif',
  },
  {
    id: "arcade",
    label: "Retro Arcade",
    description: "CRT phosphor cabinet glow",
    boardBg: "#0B0E0A",
    gridPaperLine: "rgba(101, 255, 128, 0.06)",
    dotColor: "#B7F9BE",
    dotHighlight: "#FFFFFF",
    emptyLineColor: "rgba(101, 255, 128, 0.16)",
    boxFillAlpha: 0.28,
    boxStrokeAlpha: 0.55,
    glowStrength: 14,
    textOnBox: "#F8FAFC",
    cursorColor: "#FACC15",
    lastMoveAccent: "#FDE047",
    fontFamily: '"JetBrains Mono Variable", monospace',
  },
  {
    id: "notebook",
    label: "Notebook",
    description: "Graph paper ink classic",
    boardBg: "#F7F3E8",
    gridPaperLine: "rgba(71, 125, 184, 0.16)",
    dotColor: "#1F2937",
    dotHighlight: "#111827",
    emptyLineColor: "rgba(31, 41, 55, 0.12)",
    boxFillAlpha: 0.20,
    boxStrokeAlpha: 0.32,
    glowStrength: 0,
    textOnBox: "#111827",
    cursorColor: "#B45309",
    lastMoveAccent: "#D97706",
    fontFamily: '"Space Grotesk Variable", system-ui, sans-serif',
  },
];

export function getCanvasTheme(themeId: ThemeId): CanvasTheme {
  return THEME_OPTIONS.find((t) => t.id === themeId) ?? THEME_OPTIONS[0];
}

export function getDifficultyLabel(size: number): string {
  const preset = BOARD_PRESETS.find((p) => p.size === size);
  if (preset) return preset.label;
  if (size <= 4) return "Beginner";
  if (size <= 7) return "Classic";
  if (size <= 12) return "Advanced";
  if (size <= 17) return "Expert";
  if (size <= 22) return "Extreme";
  return "Titan";
}

export function getBoardMetrics(size: number): { squares: number; lines: number } {
  const b = size - 1;
  return {
    squares: b * b,
    lines: 2 * size * b,
  };
}

export function getPlayerInitials(name: string): string {
  const cleaned = name.trim().replace(/\s+/g, " ");
  if (!cleaned) return "?";
  const parts = cleaned.split(" ");
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function hexToRgba(hex: string, alpha: number): string {
  const normalized = hex.replace("#", "");
  if (normalized.length !== 6) return `rgba(94, 224, 233, ${alpha})`;
  const r = parseInt(normalized.slice(0, 2), 16);
  const g = parseInt(normalized.slice(2, 4), 16);
  const b = parseInt(normalized.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
