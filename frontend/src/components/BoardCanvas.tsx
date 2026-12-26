"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { Maximize2, Minimize2, Minus, Plus, Scan } from "lucide-react";
import { getCanvasTheme, getPlayerInitials, hexToRgba } from "@/lib/constants";
import {
  getEdgeFromDots,
  hIndex,
  isEdgeDrawn,
  isValidEdgeCoord,
  vIndex,
} from "@/lib/gameEngine";
import type { BoardState, EdgeCoord, Orientation, PlayerConfig, ThemeId } from "@/types/game";

export interface BoardCanvasHandle {
  zoomIn: () => void;
  zoomOut: () => void;
  resetZoom: () => void;
  toggleFullscreen: () => void;
}

interface BoardCanvasProps {
  board: BoardState;
  player1: PlayerConfig;
  player2: PlayerConfig;
  themeId: ThemeId;
  interactive?: boolean;
  canInteract?: boolean;
  onAttemptMove?: (edge: EdgeCoord) => void;
  onInvalidMove?: (reason: string) => void;
  showFloatingControls?: boolean;
  className?: string;
}

interface Camera {
  zoom: number;
  panX: number;
  panY: number;
}

interface PopBadge {
  row: number;
  col: number;
  text: string;
  color: string;
  start: number;
}

type HitResult =
  | { type: "dot"; row: number; col: number }
  | { type: "edge"; orientation: Orientation; row: number; col: number }
  | null;

const BASE_CELL = 52;
const BOARD_PADDING = 36;
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 4.5;
const LINE_ANIM_MS = 220;
const BOX_ANIM_MS = 380;
const BADGE_ANIM_MS = 950;
const DRAG_THRESHOLD_PX = 7;

function edgeKey(o: Orientation, r: number, c: number): string {
  return `${o}:${r}:${c}`;
}

function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function easeOutBack(t: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

export const BoardCanvas = forwardRef<BoardCanvasHandle, BoardCanvasProps>(function BoardCanvas(
  {
    board,
    player1,
    player2,
    themeId,
    interactive = true,
    canInteract = true,
    onAttemptMove,
    onInvalidMove,
    showFloatingControls = true,
    className = "",
  },
  ref,
) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Camera & transient interaction refs (zero React re-renders during drag/hover/animation!)
  const cameraRef = useRef<Camera>({ zoom: 1, panX: 0, panY: 0 });
  const viewportRef = useRef<{ width: number; height: number }>({ width: 640, height: 520 });
  const hoveredEdgeRef = useRef<EdgeCoord | null>(null);
  const hoveredDotRef = useRef<{ row: number; col: number } | null>(null);
  const selectedDotRef = useRef<{ row: number; col: number } | null>(null);
  const cursorEdgeRef = useRef<EdgeCoord>({ orientation: "h", row: 0, col: 0 });
  const keyboardActiveRef = useRef<boolean>(false);

  const lineAnimsRef = useRef<Map<string, number>>(new Map());
  const boxAnimsRef = useRef<Map<string, { start: number; player: 1 | 2 }>>(new Map());
  const popBadgesRef = useRef<PopBadge[]>([]);
  const lastMoveSeenKeyRef = useRef<string | null>(null);
  const lastMoveTimeRef = useRef<number>(0);
  const lastBoardSizeRef = useRef<number>(board.size);
  const errorFlashRef = useRef<{ x: number; y: number; start: number } | null>(null);
  const rafIdRef = useRef<number | null>(null);

  // Pointer gesture tracking (supports drag-to-pan + 2-finger pinch zoom)
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number; moved: boolean } | null>(
    null,
  );
  const pinchStartRef = useRef<{ dist: number; zoom: number; midX: number; midY: number } | null>(null);

  const [zoomPct, setZoomPct] = useState(100);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const boardRef = useRef(board);
  boardRef.current = board;
  const p1Ref = useRef(player1);
  p1Ref.current = player1;
  const p2Ref = useRef(player2);
  p2Ref.current = player2;
  const themeRef = useRef(themeId);
  themeRef.current = themeId;
  const canInteractRef = useRef(interactive && canInteract);
  canInteractRef.current = interactive && canInteract;

  const getBoardPixelSize = useCallback((size: number) => {
    return (size - 1) * BASE_CELL + BOARD_PADDING * 2;
  }, []);

  const clampPan = useCallback((cam: Camera, size: number) => {
    const { width, height } = viewportRef.current;
    const worldSize = getBoardPixelSize(size) * cam.zoom;
    const marginX = Math.max(width * 0.42, 80);
    const marginY = Math.max(height * 0.42, 80);
    const maxOffsetX = Math.max(0, (worldSize - width) / 2) + marginX;
    const maxOffsetY = Math.max(0, (worldSize - height) / 2) + marginY;
    cam.panX = Math.max(-maxOffsetX, Math.min(maxOffsetX, cam.panX));
    cam.panY = Math.max(-maxOffsetY, Math.min(maxOffsetY, cam.panY));
  }, [getBoardPixelSize]);

  const scheduleDrawRef = useRef<() => void>(() => {});

  const fitBoardToView = useCallback(
    (respectMobileTouchTarget: boolean) => {
      const { width, height } = viewportRef.current;
      const size = boardRef.current.size;
      const worldPx = getBoardPixelSize(size);
      const fitZoomX = (width - 16) / worldPx;
      const fitZoomY = (height - 16) / worldPx;
      let nextZoom = Math.min(fitZoomX, fitZoomY);

      // On mobile screens, preserve usable touch target sizes on huge grids instead of shrinking microscopically
      if (respectMobileTouchTarget && width < 640 && size >= 12) {
        const minTouchZoom = 34 / BASE_CELL; // ~34px spacing between adjacent dots
        nextZoom = Math.max(nextZoom, minTouchZoom);
      }

      // Cap zoom so 3x3 boards stay classy rather than overly gigantic
      const maxAutoZoom = size <= 4 ? 1.85 : size <= 6 ? 1.4 : 1.25;
      nextZoom = Math.max(MIN_ZOOM, Math.min(maxAutoZoom, nextZoom));

      cameraRef.current = { zoom: nextZoom, panX: 0, panY: 0 };
      setZoomPct(Math.round(nextZoom * 100));
      scheduleDrawRef.current();
    },
    [getBoardPixelSize],
  );

  const zoomAt = useCallback(
    (factor: number, focalX?: number, focalY?: number) => {
      const { width, height } = viewportRef.current;
      const cam = cameraRef.current;
      const cx = focalX ?? width / 2;
      const cy = focalY ?? height / 2;
      const prevZoom = cam.zoom;
      const nextZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, prevZoom * factor));
      if (Math.abs(nextZoom - prevZoom) < 0.0005) return;

      // Keep world point under focal pixel stationary
      const worldOffsetX = cx - (width / 2 + cam.panX);
      const worldOffsetY = cy - (height / 2 + cam.panY);
      const ratio = nextZoom / prevZoom;
      cam.panX = cx - width / 2 - worldOffsetX * ratio;
      cam.panY = cy - height / 2 - worldOffsetY * ratio;
      cam.zoom = nextZoom;
      clampPan(cam, boardRef.current.size);
      setZoomPct(Math.round(nextZoom * 100));
      scheduleDrawRef.current();
    },
    [clampPan],
  );

  const toggleFullscreen = useCallback(() => {
    const el = containerRef.current;
    if (!el || typeof document === "undefined") return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }, []);

  useImperativeHandle(
    ref,
    () => ({
      zoomIn: () => zoomAt(1.25),
      zoomOut: () => zoomAt(0.8),
      resetZoom: () => fitBoardToView(false),
      toggleFullscreen,
    }),
    [zoomAt, fitBoardToView, toggleFullscreen],
  );

  // Main Canvas draw function (purely reads refs; super fast even on 30x30!)
  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const now = performance.now();
    const { width, height } = viewportRef.current;
    const b = boardRef.current;
    const size = b.size;
    const boxesPerSide = b.boxesPerSide;
    const theme = getCanvasTheme(themeRef.current);
    const p1 = p1Ref.current;
    const p2 = p2Ref.current;
    const cam = cameraRef.current;

    const p1Color = p1.color;
    const p2Color = p2.color;
    const p1Init = getPlayerInitials(p1.name);
    const p2Init = getPlayerInitials(p2.name);

    const worldSize = getBoardPixelSize(size);
    const originX = -worldSize / 2 + BOARD_PADDING;
    const originY = -worldSize / 2 + BOARD_PADDING;

    let keepAnimating = false;

    // Clear full canvas
    ctx.save();
    ctx.fillStyle = theme.boardBg;
    ctx.fillRect(0, 0, width, height);

    // Apply camera transform
    ctx.translate(width / 2 + cam.panX, height / 2 + cam.panY);
    ctx.scale(cam.zoom, cam.zoom);

    // Optional notebook/arcade grid backdrop lines
    if (theme.gridPaperLine) {
      ctx.strokeStyle = theme.gridPaperLine;
      ctx.lineWidth = 1 / Math.max(0.6, cam.zoom);
      ctx.beginPath();
      const gridStart = -worldSize / 2;
      const gridEnd = worldSize / 2;
      const step = BASE_CELL / 2;
      for (let x = gridStart; x <= gridEnd; x += step) {
        ctx.moveTo(x, gridStart);
        ctx.lineTo(x, gridEnd);
      }
      for (let y = gridStart; y <= gridEnd; y += step) {
        ctx.moveTo(gridStart, y);
        ctx.lineTo(gridEnd, y);
      }
      ctx.stroke();
    }

    // 1. Captured boxes (animated pop + crisp initials)
    const boxPad = Math.max(3, BASE_CELL * 0.085);
    const innerSpan = BASE_CELL - boxPad * 2;
    const fontSize = Math.round(
      size >= 24 ? BASE_CELL * 0.34 : size >= 15 ? BASE_CELL * 0.36 : BASE_CELL * 0.38,
    );
    const showInitials = BASE_CELL * cam.zoom >= 15;

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `700 ${fontSize}px ${theme.fontFamily}`;

    for (let r = 0; r < boxesPerSide; r++) {
      const rowOff = r * boxesPerSide;
      const yBase = originY + r * BASE_CELL;
      for (let c = 0; c < boxesPerSide; c++) {
        const owner = b.boxes[rowOff + c];
        if (owner === 0) continue;

        const key = `${r}:${c}`;
        const anim = boxAnimsRef.current.get(key);
        let scale = 1;
        let flashAlpha = 0;
        if (anim) {
          const t = (now - anim.start) / BOX_ANIM_MS;
          if (t < 1) {
            keepAnimating = true;
            scale = 0.28 + 0.72 * easeOutBack(t);
            flashAlpha = (1 - t) * 0.45;
          } else {
            boxAnimsRef.current.delete(key);
          }
        }

        const color = owner === 1 ? p1Color : p2Color;
        const cx = originX + c * BASE_CELL + BASE_CELL / 2;
        const cy = yBase + BASE_CELL / 2;
        const drawSpan = innerSpan * scale;
        const x0 = cx - drawSpan / 2;
        const y0 = cy - drawSpan / 2;

        ctx.fillStyle = hexToRgba(color, theme.boxFillAlpha + flashAlpha * 0.4);
        ctx.beginPath();
        ctx.roundRect(x0, y0, drawSpan, drawSpan, Math.max(2, BASE_CELL * 0.1));
        ctx.fill();

        if (flashAlpha > 0.02) {
          ctx.strokeStyle = hexToRgba(color, Math.min(1, flashAlpha + 0.35));
          ctx.lineWidth = 2;
          ctx.stroke();
        }

        if (showInitials) {
          // Use crisp tinted initials in captured boxes across light and dark themes
          ctx.fillStyle =
            theme.id === "light" || theme.id === "notebook"
              ? color
              : hexToRgba(color, 0.96);
          ctx.fillText(owner === 1 ? p1Init : p2Init, cx, cy + 0.5);
        }
      }
    }

    // 2. Empty guide lines (batched into ONE draw call for instant 30x30 rendering!)
    const guideWidth = Math.max(1.5, Math.min(3, BASE_CELL * 0.055));
    ctx.strokeStyle = theme.emptyLineColor;
    ctx.lineWidth = guideWidth;
    ctx.lineCap = "round";
    ctx.beginPath();
    for (let r = 0; r < size; r++) {
      const y = originY + r * BASE_CELL;
      const off = r * boxesPerSide;
      for (let c = 0; c < boxesPerSide; c++) {
        if (b.hLines[off + c] === 0) {
          const x = originX + c * BASE_CELL;
          ctx.moveTo(x + 5, y);
          ctx.lineTo(x + BASE_CELL - 5, y);
        }
      }
    }
    for (let r = 0; r < boxesPerSide; r++) {
      const y = originY + r * BASE_CELL;
      const off = r * size;
      for (let c = 0; c < size; c++) {
        if (b.vLines[off + c] === 0) {
          const x = originX + c * BASE_CELL;
          ctx.moveTo(x, y + 5);
          ctx.lineTo(x, y + BASE_CELL - 5);
        }
      }
    }
    ctx.stroke();

    // 3. Hover / Keyboard preview line (before committed lines so dots cap cleanly)
    const activeColor = b.currentPlayer === 1 ? p1Color : p2Color;
    const drawPreview = (edge: EdgeCoord, isKeyboard: boolean) => {
      if (isEdgeDrawn(b, edge.orientation, edge.row, edge.col)) {
        if (!isKeyboard) return;
      }
      const x1 = originX + edge.col * BASE_CELL;
      const y1 = originY + edge.row * BASE_CELL;
      const x2 = edge.orientation === "h" ? x1 + BASE_CELL : x1;
      const y2 = edge.orientation === "v" ? y1 + BASE_CELL : y1;
      const drawn = isEdgeDrawn(b, edge.orientation, edge.row, edge.col);

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.strokeStyle = isKeyboard
        ? drawn
          ? hexToRgba(theme.cursorColor, 0.45)
          : theme.cursorColor
        : hexToRgba(activeColor, 0.65);
      ctx.lineWidth = isKeyboard ? 7 : 6;
      ctx.lineCap = "round";
      ctx.setLineDash([8, 6]);
      if (theme.glowStrength > 0) {
        ctx.shadowColor = isKeyboard ? theme.cursorColor : activeColor;
        ctx.shadowBlur = 10;
      }
      ctx.stroke();
      ctx.restore();
    };

    if (canInteractRef.current && b.status === "playing") {
      if (hoveredEdgeRef.current && !isEdgeDrawn(b, hoveredEdgeRef.current.orientation, hoveredEdgeRef.current.row, hoveredEdgeRef.current.col)) {
        drawPreview(hoveredEdgeRef.current, false);
      }
      if (keyboardActiveRef.current) {
        drawPreview(cursorEdgeRef.current, true);
      }
    }

    // 4. Drawn lines (batched per player for 60fps performance on 30x30)
    const lineWidth = size >= 20 ? 5.2 : 6;
    const drawOwnerBatch = (owner: 1 | 2, color: string) => {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth;
      ctx.lineCap = "round";
      if (theme.glowStrength > 0 && size <= 20) {
        ctx.shadowColor = color;
        ctx.shadowBlur = theme.glowStrength * 0.7;
      }
      ctx.beginPath();
      for (let r = 0; r < size; r++) {
        const y = originY + r * BASE_CELL;
        const off = r * boxesPerSide;
        for (let c = 0; c < boxesPerSide; c++) {
          if (b.hLines[off + c] === owner && !lineAnimsRef.current.has(edgeKey("h", r, c))) {
            const x = originX + c * BASE_CELL;
            ctx.moveTo(x, y);
            ctx.lineTo(x + BASE_CELL, y);
          }
        }
      }
      for (let r = 0; r < boxesPerSide; r++) {
        const y = originY + r * BASE_CELL;
        const off = r * size;
        for (let c = 0; c < size; c++) {
          if (b.vLines[off + c] === owner && !lineAnimsRef.current.has(edgeKey("v", r, c))) {
            const x = originX + c * BASE_CELL;
            ctx.moveTo(x, y);
            ctx.lineTo(x, y + BASE_CELL);
          }
        }
      }
      ctx.stroke();
      ctx.restore();
    };

    drawOwnerBatch(1, p1Color);
    drawOwnerBatch(2, p2Color);

    // 5. Actively animating drawn lines (expand outward from center!)
    lineAnimsRef.current.forEach((start, key) => {
      const t = (now - start) / LINE_ANIM_MS;
      const [ori, rStr, cStr] = key.split(":");
      const r = Number(rStr);
      const c = Number(cStr);
      const owner =
        ori === "h" ? b.hLines[hIndex(size, r, c)] : b.vLines[vIndex(size, r, c)];
      if (owner === 0 || t >= 1) {
        lineAnimsRef.current.delete(key);
        // If deleted at t>=1, render full line on this pass too
        if (owner !== 0) {
          const x1 = originX + c * BASE_CELL;
          const y1 = originY + r * BASE_CELL;
          const x2 = ori === "h" ? x1 + BASE_CELL : x1;
          const y2 = ori === "v" ? y1 + BASE_CELL : y1;
          ctx.strokeStyle = owner === 1 ? p1Color : p2Color;
          ctx.lineWidth = lineWidth;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.stroke();
        }
        return;
      }

      keepAnimating = true;
      const progress = easeOutCubic(t);
      const color = owner === 1 ? p1Color : p2Color;
      const x1 = originX + c * BASE_CELL;
      const y1 = originY + r * BASE_CELL;
      const x2 = ori === "h" ? x1 + BASE_CELL : x1;
      const y2 = ori === "v" ? y1 + BASE_CELL : y1;
      const mx = (x1 + x2) / 2;
      const my = (y1 + y2) / 2;
      const hx = ((x2 - x1) / 2) * progress;
      const hy = ((y2 - y1) / 2) * progress;

      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = lineWidth + (1 - progress) * 2.5;
      ctx.lineCap = "round";
      if (theme.glowStrength > 0) {
        ctx.shadowColor = color;
        ctx.shadowBlur = theme.glowStrength + 6;
      }
      ctx.beginPath();
      ctx.moveTo(mx - hx, my - hy);
      ctx.lineTo(mx + hx, my + hy);
      ctx.stroke();
      ctx.restore();
    });

    // 6. Highlight most recent move clearly
    if (b.lastMove) {
      const lm = b.lastMove;
      const x1 = originX + lm.col * BASE_CELL;
      const y1 = originY + lm.row * BASE_CELL;
      const x2 = lm.orientation === "h" ? x1 + BASE_CELL : x1;
      const y2 = lm.orientation === "v" ? y1 + BASE_CELL : y1;
      const since = now - lastMoveTimeRef.current;
      let pulse = 0;
      if (since < 1200) {
        keepAnimating = true;
        pulse = Math.sin((since / 1200) * Math.PI * 3) * 0.5 + 0.5;
      }

      ctx.save();
      ctx.strokeStyle = theme.lastMoveAccent;
      ctx.lineWidth = 2.4 + pulse * 1.4;
      ctx.lineCap = "round";
      if (theme.glowStrength > 0) {
        ctx.shadowColor = theme.lastMoveAccent;
        ctx.shadowBlur = 8 + pulse * 6;
      }
      ctx.beginPath();
      ctx.moveTo((x1 + x2) / 2 - (x2 - x1) * 0.36, (y1 + y2) / 2 - (y2 - y1) * 0.36);
      ctx.lineTo((x1 + x2) / 2 + (x2 - x1) * 0.36, (y1 + y2) / 2 + (y2 - y1) * 0.36);
      ctx.stroke();
      ctx.restore();
    }

    // 7. Highlight valid neighbor options when a dot is selected (two-dot tap mode)
    const sel = selectedDotRef.current;
    if (sel && canInteractRef.current && b.status === "playing") {
      const dirs: [number, number][] = [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ];
      for (const [dr, dc] of dirs) {
        const nr = sel.row + dr;
        const nc = sel.col + dc;
        if (nr < 0 || nr >= size || nc < 0 || nc >= size) continue;
        const edge = getEdgeFromDots(size, sel.row, sel.col, nr, nc);
        if (!edge || isEdgeDrawn(b, edge.orientation, edge.row, edge.col)) continue;

        const sx = originX + sel.col * BASE_CELL;
        const sy = originY + sel.row * BASE_CELL;
        const tx = originX + nc * BASE_CELL;
        const ty = originY + nr * BASE_CELL;

        ctx.save();
        ctx.strokeStyle = hexToRgba(activeColor, 0.42);
        ctx.lineWidth = 4;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(tx, ty);
        ctx.stroke();

        ctx.fillStyle = hexToRgba(activeColor, 0.25);
        ctx.strokeStyle = activeColor;
        ctx.lineWidth = 2;
        ctx.setLineDash([]);
        ctx.beginPath();
        ctx.arc(tx, ty, 9, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }

    // 8. Dots (single batched path)
    const dotRadius = size >= 24 ? 4.4 : size >= 15 ? 4.8 : 5.6;
    ctx.fillStyle = theme.dotColor;
    ctx.beginPath();
    for (let r = 0; r < size; r++) {
      const y = originY + r * BASE_CELL;
      for (let c = 0; c < size; c++) {
        const x = originX + c * BASE_CELL;
        ctx.moveTo(x + dotRadius, y);
        ctx.arc(x, y, dotRadius, 0, Math.PI * 2);
      }
    }
    ctx.fill();

    // Hovered dot / Selected dot ring
    if (hoveredDotRef.current && canInteractRef.current && b.status === "playing") {
      const hd = hoveredDotRef.current;
      const hx = originX + hd.col * BASE_CELL;
      const hy = originY + hd.row * BASE_CELL;
      ctx.strokeStyle = hexToRgba(activeColor, 0.65);
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(hx, hy, dotRadius + 4.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (sel && canInteractRef.current && b.status === "playing") {
      const sx = originX + sel.col * BASE_CELL;
      const sy = originY + sel.row * BASE_CELL;
      ctx.save();
      ctx.fillStyle = activeColor;
      ctx.strokeStyle = theme.dotHighlight;
      ctx.lineWidth = 2.5;
      if (theme.glowStrength > 0) {
        ctx.shadowColor = activeColor;
        ctx.shadowBlur = 12;
      }
      ctx.beginPath();
      ctx.arc(sx, sy, dotRadius + 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // 9. Pop badges (+1 / +2!)
    const nextBadges: PopBadge[] = [];
    for (const badge of popBadgesRef.current) {
      const t = (now - badge.start) / BADGE_ANIM_MS;
      if (t >= 1) continue;
      keepAnimating = true;
      nextBadges.push(badge);
      const bx = originX + badge.col * BASE_CELL;
      const by = originY + badge.row * BASE_CELL - easeOutCubic(t) * 28;
      ctx.save();
      ctx.globalAlpha = 1 - Math.pow(t, 2);
      ctx.fillStyle = badge.color;
      ctx.font = `800 18px "Space Grotesk Variable", system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(badge.text, bx, by);
      ctx.restore();
    }
    popBadgesRef.current = nextBadges;

    // 10. Illegal/diagonal click flash
    if (errorFlashRef.current) {
      const t = (now - errorFlashRef.current.start) / 260;
      if (t < 1) {
        keepAnimating = true;
        ctx.save();
        ctx.strokeStyle = hexToRgba("#F87171", 1 - t);
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(errorFlashRef.current.x, errorFlashRef.current.y, 10 + t * 18, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else {
        errorFlashRef.current = null;
      }
    }

    ctx.restore();

    if (keepAnimating) {
      rafIdRef.current = requestAnimationFrame(draw);
    } else {
      rafIdRef.current = null;
    }
  }, [getBoardPixelSize]);

  const scheduleDraw = useCallback(() => {
    if (rafIdRef.current === null) {
      rafIdRef.current = requestAnimationFrame(draw);
    }
  }, [draw]);

  scheduleDrawRef.current = scheduleDraw;

  // Hit-testing helper: local canvas pixel -> nearest dot or horizontal/vertical edge
  const hitTest = useCallback(
    (localX: number, localY: number): { hit: HitResult; worldX: number; worldY: number } => {
      const { width, height } = viewportRef.current;
      const cam = cameraRef.current;
      const size = boardRef.current.size;
      const worldSize = getBoardPixelSize(size);
      const originX = -worldSize / 2 + BOARD_PADDING;
      const originY = -worldSize / 2 + BOARD_PADDING;

      const worldX = (localX - (width / 2 + cam.panX)) / cam.zoom;
      const worldY = (localY - (height / 2 + cam.panY)) / cam.zoom;

      const gx = (worldX - originX) / BASE_CELL;
      const gy = (worldY - originY) / BASE_CELL;

      const nearRow = Math.round(gy);
      const nearCol = Math.round(gx);
      const dotDist = Math.hypot(gx - nearCol, gy - nearRow);

      // Generous dot grab radius if dot is within board bounds
      if (
        nearRow >= 0 &&
        nearRow < size &&
        nearCol >= 0 &&
        nearCol < size &&
        dotDist <= (selectedDotRef.current ? 0.34 : 0.23)
      ) {
        return { hit: { type: "dot", row: nearRow, col: nearCol }, worldX, worldY };
      }

      // Otherwise check closest horizontal or vertical edge
      const hRow = Math.round(gy);
      const hCol = Math.floor(gx);
      const hDist =
        hRow >= 0 && hRow < size && hCol >= 0 && hCol < size - 1
          ? Math.abs(gy - hRow) + (gx < hCol ? hCol - gx : gx > hCol + 1 ? gx - (hCol + 1) : 0)
          : Infinity;

      const vRow = Math.floor(gy);
      const vCol = Math.round(gx);
      const vDist =
        vRow >= 0 && vRow < size - 1 && vCol >= 0 && vCol < size
          ? Math.abs(gx - vCol) + (gy < vRow ? vRow - gy : gy > vRow + 1 ? gy - (vRow + 1) : 0)
          : Infinity;

      const threshold = 0.44;
      if (hDist <= vDist && hDist <= threshold) {
        return { hit: { type: "edge", orientation: "h", row: hRow, col: hCol }, worldX, worldY };
      }
      if (vDist < hDist && vDist <= threshold) {
        return { hit: { type: "edge", orientation: "v", row: vRow, col: vCol }, worldX, worldY };
      }

      return { hit: null, worldX, worldY };
    },
    [getBoardPixelSize],
  );

  // Trigger animations when a new lastMove appears
  useEffect(() => {
    if (lastBoardSizeRef.current !== board.size) {
      lastBoardSizeRef.current = board.size;
      lineAnimsRef.current.clear();
      boxAnimsRef.current.clear();
      popBadgesRef.current = [];
      selectedDotRef.current = null;
      lastMoveSeenKeyRef.current = null;
      cursorEdgeRef.current = { orientation: "h", row: 0, col: 0 };
      fitBoardToView(true);
    }

    const lm = board.lastMove;
    const lmKey = lm ? `${lm.index}:${lm.orientation}:${lm.row}:${lm.col}:${lm.player}` : null;

    if (lm && lmKey !== lastMoveSeenKeyRef.current) {
      const now = performance.now();
      lastMoveSeenKeyRef.current = lmKey;
      lastMoveTimeRef.current = now;
      lineAnimsRef.current.set(edgeKey(lm.orientation, lm.row, lm.col), now);

      for (const [br, bc] of lm.completedBoxes) {
        boxAnimsRef.current.set(`${br}:${bc}`, { start: now, player: lm.player });
      }
      if (lm.completedBoxes.length >= 2) {
        const badgeRow = lm.orientation === "h" ? lm.row : lm.row + 0.5;
        const badgeCol = lm.orientation === "v" ? lm.col : lm.col + 0.5;
        popBadgesRef.current.push({
          row: badgeRow,
          col: badgeCol,
          text: "+2!",
          color: "#FBBF24",
          start: now,
        });
      }
      selectedDotRef.current = null;
    } else if (!lm && lastMoveSeenKeyRef.current !== null) {
      // Board reset or undone to empty
      lastMoveSeenKeyRef.current = null;
      lineAnimsRef.current.clear();
      boxAnimsRef.current.clear();
      popBadgesRef.current = [];
      selectedDotRef.current = null;
    }

    scheduleDraw();
  }, [board, themeId, player1.color, player2.color, player1.name, player2.name, fitBoardToView, scheduleDraw]);

  // ResizeObserver & Fullscreen listener
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    let initialized = false;
    const resize = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(240, Math.floor(rect.width));
      const height = Math.max(240, Math.floor(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      viewportRef.current = { width, height };
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
      if (!initialized) {
        initialized = true;
        fitBoardToView(true);
      } else {
        clampPan(cameraRef.current, boardRef.current.size);
        scheduleDraw();
      }
    };

    const observer = new ResizeObserver(resize);
    observer.observe(container);
    resize();

    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
      setTimeout(() => fitBoardToView(false), 60);
    };
    document.addEventListener("fullscreenchange", onFsChange);

    return () => {
      observer.disconnect();
      document.removeEventListener("fullscreenchange", onFsChange);
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
        rafIdRef.current = null;
      }
    };
  }, [fitBoardToView, clampPan, scheduleDraw]);

  // Wheel zoom (non-passive so we can preventDefault cleanly inside board)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const factor = e.deltaY < 0 ? 1.12 : 0.89;
      zoomAt(factor, e.clientX - rect.left, e.clientY - rect.top);
    };
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  // Pointer interaction handlers
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    keyboardActiveRef.current = false;
    e.currentTarget.setPointerCapture(e.pointerId);
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    pointersRef.current.set(e.pointerId, { x, y });

    if (pointersRef.current.size === 1) {
      dragStartRef.current = {
        x,
        y,
        panX: cameraRef.current.panX,
        panY: cameraRef.current.panY,
        moved: false,
      };
      pinchStartRef.current = null;
    } else if (pointersRef.current.size === 2) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      pinchStartRef.current = {
        dist: Math.max(10, dist),
        zoom: cameraRef.current.zoom,
        midX: (pts[0].x + pts[1].x) / 2,
        midY: (pts[0].y + pts[1].y) / 2,
      };
      dragStartRef.current = null;
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, { x, y });
    }

    // Pinch-to-zoom (2 fingers)
    if (pointersRef.current.size === 2 && pinchStartRef.current) {
      const pts = Array.from(pointersRef.current.values());
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const scale = dist / pinchStartRef.current.dist;
      const targetZoom = pinchStartRef.current.zoom * scale;
      const factor = targetZoom / cameraRef.current.zoom;
      zoomAt(factor, (pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2);
      return;
    }

    // Drag-to-pan (1 finger or mouse drag)
    if (pointersRef.current.size === 1 && dragStartRef.current) {
      const dx = x - dragStartRef.current.x;
      const dy = y - dragStartRef.current.y;
      if (!dragStartRef.current.moved && Math.hypot(dx, dy) > DRAG_THRESHOLD_PX) {
        dragStartRef.current.moved = true;
      }
      if (dragStartRef.current.moved) {
        cameraRef.current.panX = dragStartRef.current.panX + dx;
        cameraRef.current.panY = dragStartRef.current.panY + dy;
        clampPan(cameraRef.current, boardRef.current.size);
        scheduleDraw();
        return;
      }
    }

    // Hover preview (mouse)
    if (e.pointerType === "mouse" && canInteractRef.current && boardRef.current.status === "playing") {
      const { hit } = hitTest(x, y);
      const prevEdge = hoveredEdgeRef.current;
      const prevDot = hoveredDotRef.current;
      if (hit?.type === "edge") {
        hoveredEdgeRef.current = { orientation: hit.orientation, row: hit.row, col: hit.col };
        hoveredDotRef.current = null;
      } else if (hit?.type === "dot") {
        hoveredDotRef.current = { row: hit.row, col: hit.col };
        hoveredEdgeRef.current = null;
      } else {
        hoveredEdgeRef.current = null;
        hoveredDotRef.current = null;
      }
      const changed =
        prevEdge?.orientation !== hoveredEdgeRef.current?.orientation ||
        prevEdge?.row !== hoveredEdgeRef.current?.row ||
        prevEdge?.col !== hoveredEdgeRef.current?.col ||
        prevDot?.row !== hoveredDotRef.current?.row ||
        prevDot?.col !== hoveredDotRef.current?.col;
      if (changed) scheduleDraw();
    }
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const wasTap =
      pointersRef.current.size === 1 && dragStartRef.current !== null && !dragStartRef.current.moved;

    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) pinchStartRef.current = null;
    if (pointersRef.current.size === 0) dragStartRef.current = null;

    if (!wasTap || !canInteractRef.current || boardRef.current.status !== "playing") return;

    const { hit, worldX, worldY } = hitTest(x, y);
    if (!hit) {
      if (selectedDotRef.current) {
        selectedDotRef.current = null;
        scheduleDraw();
      }
      return;
    }

    if (hit.type === "dot") {
      const prev = selectedDotRef.current;
      if (!prev) {
        selectedDotRef.current = { row: hit.row, col: hit.col };
        scheduleDraw();
        return;
      }
      if (prev.row === hit.row && prev.col === hit.col) {
        selectedDotRef.current = null;
        scheduleDraw();
        return;
      }
      const edge = getEdgeFromDots(boardRef.current.size, prev.row, prev.col, hit.row, hit.col);
      if (!edge) {
        // Diagonal or non-adjacent dot clicked -> flash gently & switch selection
        errorFlashRef.current = { x: worldX, y: worldY, start: performance.now() };
        selectedDotRef.current = { row: hit.row, col: hit.col };
        onInvalidMove?.("Only horizontally or vertically adjacent dots can connect.");
        scheduleDraw();
        return;
      }
      if (isEdgeDrawn(boardRef.current, edge.orientation, edge.row, edge.col)) {
        errorFlashRef.current = { x: worldX, y: worldY, start: performance.now() };
        selectedDotRef.current = { row: hit.row, col: hit.col };
        onInvalidMove?.("That line has already been drawn.");
        scheduleDraw();
        return;
      }
      selectedDotRef.current = null;
      onAttemptMove?.(edge);
      return;
    }

    // Direct tap/click between two dots
    selectedDotRef.current = null;
    if (isEdgeDrawn(boardRef.current, hit.orientation, hit.row, hit.col)) {
      errorFlashRef.current = { x: worldX, y: worldY, start: performance.now() };
      onInvalidMove?.("That line has already been drawn.");
      scheduleDraw();
      return;
    }
    onAttemptMove?.({ orientation: hit.orientation, row: hit.row, col: hit.col });
  };

  const handlePointerLeave = () => {
    hoveredEdgeRef.current = null;
    hoveredDotRef.current = null;
    scheduleDraw();
  };

  // Keyboard navigation
  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const key = e.key.toLowerCase();
    if (key === "+" || key === "=") {
      e.preventDefault();
      zoomAt(1.2);
      return;
    }
    if (key === "-") {
      e.preventDefault();
      zoomAt(0.83);
      return;
    }
    if (key === "0" || key === "r") {
      e.preventDefault();
      fitBoardToView(false);
      return;
    }
    if (key === "f") {
      e.preventDefault();
      toggleFullscreen();
      return;
    }

    if (!canInteractRef.current || boardRef.current.status !== "playing") return;

    const cur = { ...cursorEdgeRef.current };
    const size = boardRef.current.size;
    const b = size - 1;
    let handled = true;

    if (key === "arrowright" || key === "d") {
      cur.col = Math.min(cur.orientation === "h" ? b - 1 : size - 1, cur.col + 1);
    } else if (key === "arrowleft" || key === "a") {
      cur.col = Math.max(0, cur.col - 1);
    } else if (key === "arrowdown" || key === "s") {
      cur.row = Math.min(cur.orientation === "h" ? size - 1 : b - 1, cur.row + 1);
    } else if (key === "arrowup" || key === "w") {
      cur.row = Math.max(0, cur.row - 1);
    } else if (key === "o") {
      cur.orientation = cur.orientation === "h" ? "v" : "h";
      cur.row = Math.min(cur.row, cur.orientation === "h" ? size - 1 : b - 1);
      cur.col = Math.min(cur.col, cur.orientation === "h" ? b - 1 : size - 1);
    } else if (key === "h") {
      cur.orientation = "h";
      cur.col = Math.min(cur.col, b - 1);
    } else if (key === "v") {
      cur.orientation = "v";
      cur.row = Math.min(cur.row, b - 1);
    } else if (key === "enter" || key === " ") {
      if (isValidEdgeCoord(size, cur.orientation, cur.row, cur.col)) {
        if (!isEdgeDrawn(boardRef.current, cur.orientation, cur.row, cur.col)) {
          onAttemptMove?.(cur);
        } else {
          onInvalidMove?.("That line has already been drawn.");
        }
      }
      e.preventDefault();
      return;
    } else {
      handled = false;
    }

    if (handled) {
      e.preventDefault();
      keyboardActiveRef.current = true;
      cursorEdgeRef.current = cur;
      scheduleDraw();
    }
  };

  return (
    <div
      ref={containerRef}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      role="application"
      aria-label={`Dot Duel ${board.size} by ${board.size} game board. Use arrow keys to move cursor, O to toggle horizontal or vertical, and Enter or Space to draw a line.`}
      className={`relative h-full w-full overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-panel)] select-none touch-none ${className}`}
      style={{
        boxShadow: "var(--shadow-card)",
      }}
    >
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUpOrCancel}
        onPointerCancel={handlePointerUpOrCancel}
        onPointerLeave={handlePointerLeave}
        className={`block h-full w-full ${
          interactive && canInteract && board.status === "playing"
            ? "cursor-crosshair"
            : "cursor-grab active:cursor-grabbing"
        }`}
      />

      {showFloatingControls && (
        <div
          className="absolute bottom-3 right-3 z-10 flex items-center gap-1 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-panel)]/90 p-1 backdrop-blur-md"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => zoomAt(0.8)}
            title="Zoom out (-)"
            aria-label="Zoom out"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-panel-elevated)] hover:text-[var(--text-primary)] transition cursor-pointer"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => fitBoardToView(false)}
            title="Fit board to view (R)"
            aria-label="Reset zoom and fit board"
            className="font-mono-num flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-panel-elevated)] transition cursor-pointer"
          >
            <Scan className="h-3 w-3 text-[var(--text-secondary)]" />
            {zoomPct}%
          </button>
          <button
            type="button"
            onClick={() => zoomAt(1.25)}
            title="Zoom in (+)"
            aria-label="Zoom in"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-panel-elevated)] hover:text-[var(--text-primary)] transition cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <div className="mx-0.5 h-4 w-px bg-[var(--border-subtle)]" />
          <button
            type="button"
            onClick={toggleFullscreen}
            title="Toggle fullscreen (F)"
            aria-label="Toggle fullscreen"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-panel-elevated)] hover:text-[var(--text-primary)] transition cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      )}

      {/* Subtle screen-reader live announcement */}
      <div className="sr-only" aria-live="polite">
        {board.status === "finished"
          ? board.winner === 0
            ? `Match ended in a draw at ${board.scores[1]} to ${board.scores[2]}.`
            : `${board.winner === 1 ? player1.name : player2.name} won ${board.scores[1]} to ${board.scores[2]}.`
          : `${board.currentPlayer === 1 ? player1.name : player2.name}'s turn. Score ${board.scores[1]} to ${board.scores[2]}.`}
      </div>
    </div>
  );
});
