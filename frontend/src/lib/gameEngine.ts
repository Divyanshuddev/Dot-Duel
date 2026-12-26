import type {
  BoardState,
  BoardStats,
  EdgeCoord,
  MoveRecord,
  Orientation,
  PlayerId,
} from "../types/game.ts";

export const MIN_GRID_SIZE = 3;
export const MAX_GRID_SIZE = 30;

export function hIndex(size: number, row: number, col: number): number {
  return row * (size - 1) + col;
}

export function vIndex(size: number, row: number, col: number): number {
  return row * size + col;
}

export function boxIndex(size: number, row: number, col: number): number {
  return row * (size - 1) + col;
}

export function createEmptyBoard(size: number, startingPlayer: PlayerId = 1): BoardState {
  if (!Number.isInteger(size) || size < MIN_GRID_SIZE || size > MAX_GRID_SIZE) {
    throw new RangeError(`Board size must be an integer between ${MIN_GRID_SIZE} and ${MAX_GRID_SIZE}.`);
  }
  const b = size - 1;
  return {
    size,
    boxesPerSide: b,
    totalLines: 2 * size * b,
    totalBoxes: b * b,
    hLines: new Uint8Array(size * b),
    vLines: new Uint8Array(b * size),
    boxes: new Uint8Array(b * b),
    boxEdgeCounts: new Uint8Array(b * b),
    scores: { 1: 0, 2: 0 },
    currentPlayer: startingPlayer,
    status: "playing",
    winner: null,
    moves: [],
    lastMove: null,
  };
}

export function cloneBoard(state: BoardState): BoardState {
  return {
    ...state,
    hLines: new Uint8Array(state.hLines),
    vLines: new Uint8Array(state.vLines),
    boxes: new Uint8Array(state.boxes),
    boxEdgeCounts: new Uint8Array(state.boxEdgeCounts),
    scores: { 1: state.scores[1], 2: state.scores[2] },
    moves: state.moves.slice(),
  };
}

export function isValidEdgeCoord(
  size: number,
  orientation: Orientation,
  row: number,
  col: number,
): boolean {
  if (!Number.isInteger(row) || !Number.isInteger(col)) return false;
  const b = size - 1;
  if (orientation === "h") {
    return row >= 0 && row < size && col >= 0 && col < b;
  }
  return row >= 0 && row < b && col >= 0 && col < size;
}

export function getAdjacentBoxes(
  size: number,
  orientation: Orientation,
  row: number,
  col: number,
): [number, number][] {
  const b = size - 1;
  const adj: [number, number][] = [];
  if (orientation === "h") {
    if (row > 0) adj.push([row - 1, col]);
    if (row < b) adj.push([row, col]);
  } else {
    if (col > 0) adj.push([row, col - 1]);
    if (col < b) adj.push([row, col]);
  }
  return adj;
}

export function isEdgeDrawn(
  state: BoardState,
  orientation: Orientation,
  row: number,
  col: number,
): boolean {
  if (!isValidEdgeCoord(state.size, orientation, row, col)) return true;
  if (orientation === "h") {
    return state.hLines[hIndex(state.size, row, col)] !== 0;
  }
  return state.vLines[vIndex(state.size, row, col)] !== 0;
}

export function getEdgeFromDots(
  size: number,
  r1: number,
  c1: number,
  r2: number,
  c2: number,
): EdgeCoord | null {
  const dr = Math.abs(r1 - r2);
  const dc = Math.abs(c1 - c2);
  // Strictly horizontal or vertical adjacent dots only (no diagonals)
  if (dr + dc !== 1) return null;
  if (dr === 0) {
    const col = Math.min(c1, c2);
    if (!isValidEdgeCoord(size, "h", r1, col)) return null;
    return { orientation: "h", row: r1, col };
  }
  const row = Math.min(r1, r2);
  if (!isValidEdgeCoord(size, "v", row, c1)) return null;
  return { orientation: "v", row, col: c1 };
}

/**
 * Returns 1 or 2 iff all 4 sides of box (br, bc) belong to the same player, else 0.
 */
export function getBoxUniformOwner(state: BoardState, br: number, bc: number): 0 | 1 | 2 {
  const top = state.hLines[hIndex(state.size, br, bc)];
  if (top === 0) return 0;
  const bottom = state.hLines[hIndex(state.size, br + 1, bc)];
  const left = state.vLines[vIndex(state.size, br, bc)];
  const right = state.vLines[vIndex(state.size, br, bc + 1)];
  if (top === bottom && top === left && top === right) {
    return top as 1 | 2;
  }
  return 0;
}

/**
 * Returns 0 if no sides are drawn yet, 1 or 2 if all drawn sides belong to that player,
 * or -1 if the box already has mixed-color sides (cannot be filled or scored).
 */
export function getBoxEdgeUniformStatus(state: BoardState, br: number, bc: number): -1 | 0 | 1 | 2 {
  const top = state.hLines[hIndex(state.size, br, bc)];
  const bottom = state.hLines[hIndex(state.size, br + 1, bc)];
  const left = state.vLines[vIndex(state.size, br, bc)];
  const right = state.vLines[vIndex(state.size, br, bc + 1)];
  let found: 0 | 1 | 2 = 0;
  const sides = [top, bottom, left, right];
  for (let i = 0; i < 4; i++) {
    const o = sides[i];
    if (o === 0) continue;
    if (found === 0) found = o as 1 | 2;
    else if (found !== o) return -1;
  }
  return found;
}

export interface ApplyMoveResult {
  state: BoardState;
  move: MoveRecord;
}

/**
 * Pure immutable move application. Clones compact typed arrays and updates
 * ONLY the 1 or 2 adjacent boxes in O(1).
 *
 * Same-color scoring rule: a completed square is filled and awards +1 point
 * (plus an extra turn) ONLY when all 4 sides belong to the same player.
 * Mixed-color closed squares stay unfilled and award 0 points.
 */
export function applyMove(
  state: BoardState,
  orientation: Orientation,
  row: number,
  col: number,
  options?: { expectedPlayer?: PlayerId; timestamp?: number; autoMove?: boolean },
): ApplyMoveResult | null {
  if (state.status !== "playing") return null;
  if (options?.expectedPlayer && options.expectedPlayer !== state.currentPlayer) return null;
  if (!isValidEdgeCoord(state.size, orientation, row, col)) return null;

  const mover = state.currentPlayer;
  if (orientation === "h") {
    const idx = hIndex(state.size, row, col);
    if (state.hLines[idx] !== 0) return null;
  } else {
    const idx = vIndex(state.size, row, col);
    if (state.vLines[idx] !== 0) return null;
  }

  const next = cloneBoard(state);
  if (orientation === "h") {
    next.hLines[hIndex(next.size, row, col)] = mover;
  } else {
    next.vLines[vIndex(next.size, row, col)] = mover;
  }

  const completedBoxes: [number, number][] = [];
  const adj = getAdjacentBoxes(next.size, orientation, row, col);
  for (let i = 0; i < adj.length; i++) {
    const [br, bc] = adj[i];
    const bIdx = boxIndex(next.size, br, bc);
    const updatedCount = next.boxEdgeCounts[bIdx] + 1;
    next.boxEdgeCounts[bIdx] = updatedCount;
    if (updatedCount === 4 && getBoxUniformOwner(next, br, bc) === mover) {
      next.boxes[bIdx] = mover;
      next.scores[mover] += 1;
      completedBoxes.push([br, bc]);
    }
  }

  const nextPlayer: PlayerId = completedBoxes.length > 0 ? mover : mover === 1 ? 2 : 1;
  const move: MoveRecord = {
    index: next.moves.length,
    orientation,
    row,
    col,
    player: mover,
    completedBoxes,
    nextPlayer,
    timestamp: options?.timestamp ?? Date.now(),
    autoMove: options?.autoMove ?? false,
  };

  next.moves.push(move);
  next.lastMove = move;
  next.currentPlayer = nextPlayer;

  if (next.moves.length === next.totalLines) {
    next.status = "finished";
    if (next.scores[1] > next.scores[2]) {
      next.winner = 1;
    } else if (next.scores[2] > next.scores[1]) {
      next.winner = 2;
    } else {
      next.winner = 0;
    }
  }

  return { state: next, move };
}

/**
 * In-place fast mutation helper (for online WS deltas or internal AI simulation).
 */
export function applyMoveInPlace(
  state: BoardState,
  orientation: Orientation,
  row: number,
  col: number,
  options?: { player?: PlayerId; timestamp?: number; autoMove?: boolean },
): MoveRecord | null {
  if (state.status !== "playing") return null;
  if (!isValidEdgeCoord(state.size, orientation, row, col)) return null;

  const mover = options?.player ?? state.currentPlayer;
  if (orientation === "h") {
    const idx = hIndex(state.size, row, col);
    if (state.hLines[idx] !== 0) return null;
    state.hLines[idx] = mover;
  } else {
    const idx = vIndex(state.size, row, col);
    if (state.vLines[idx] !== 0) return null;
    state.vLines[idx] = mover;
  }

  const completedBoxes: [number, number][] = [];
  const adj = getAdjacentBoxes(state.size, orientation, row, col);
  for (let i = 0; i < adj.length; i++) {
    const [br, bc] = adj[i];
    const bIdx = boxIndex(state.size, br, bc);
    const updatedCount = state.boxEdgeCounts[bIdx] + 1;
    state.boxEdgeCounts[bIdx] = updatedCount;
    if (updatedCount === 4 && getBoxUniformOwner(state, br, bc) === mover) {
      state.boxes[bIdx] = mover;
      state.scores[mover] += 1;
      completedBoxes.push([br, bc]);
    }
  }

  const nextPlayer: PlayerId = completedBoxes.length > 0 ? mover : mover === 1 ? 2 : 1;
  const move: MoveRecord = {
    index: state.moves.length,
    orientation,
    row,
    col,
    player: mover,
    completedBoxes,
    nextPlayer,
    timestamp: options?.timestamp ?? Date.now(),
    autoMove: options?.autoMove ?? false,
  };
  state.moves.push(move);
  state.lastMove = move;
  state.currentPlayer = nextPlayer;

  if (state.moves.length === state.totalLines) {
    state.status = "finished";
    state.winner = state.scores[1] > state.scores[2] ? 1 : state.scores[2] > state.scores[1] ? 2 : 0;
  }

  return move;
}

export function undoLastMove(state: BoardState): { state: BoardState; undone: MoveRecord } | null {
  if (state.moves.length === 0) return null;
  const next = cloneBoard(state);
  const undone = next.moves.pop()!;

  if (undone.orientation === "h") {
    next.hLines[hIndex(next.size, undone.row, undone.col)] = 0;
  } else {
    next.vLines[vIndex(next.size, undone.row, undone.col)] = 0;
  }

  const adj = getAdjacentBoxes(next.size, undone.orientation, undone.row, undone.col);
  for (let i = 0; i < adj.length; i++) {
    const [br, bc] = adj[i];
    const bIdx = boxIndex(next.size, br, bc);
    next.boxEdgeCounts[bIdx] -= 1;
  }

  for (let i = 0; i < undone.completedBoxes.length; i++) {
    const [br, bc] = undone.completedBoxes[i];
    const bIdx = boxIndex(next.size, br, bc);
    next.boxes[bIdx] = 0;
    next.scores[undone.player] -= 1;
  }

  next.currentPlayer = undone.player;
  next.status = "playing";
  next.winner = null;
  next.lastMove = next.moves.length > 0 ? next.moves[next.moves.length - 1] : null;

  return { state: next, undone };
}

export function getValidMoves(state: BoardState): EdgeCoord[] {
  const b = state.boxesPerSide;
  const size = state.size;
  const moves: EdgeCoord[] = [];
  for (let r = 0; r < size; r++) {
    const off = r * b;
    for (let c = 0; c < b; c++) {
      if (state.hLines[off + c] === 0) {
        moves.push({ orientation: "h", row: r, col: c });
      }
    }
  }
  for (let r = 0; r < b; r++) {
    const off = r * size;
    for (let c = 0; c < size; c++) {
      if (state.vLines[off + c] === 0) {
        moves.push({ orientation: "v", row: r, col: c });
      }
    }
  }
  return moves;
}

export function buildBoardFromMoves(
  size: number,
  moves: MoveRecord[],
  upToCount?: number,
  startingPlayer: PlayerId = 1,
): BoardState {
  const board = createEmptyBoard(size, startingPlayer);
  const limit = upToCount === undefined ? moves.length : Math.max(0, Math.min(moves.length, upToCount));
  for (let i = 0; i < limit; i++) {
    const m = moves[i];
    applyMoveInPlace(board, m.orientation, m.row, m.col, {
      player: m.player,
      timestamp: m.timestamp,
      autoMove: m.autoMove,
    });
  }
  return board;
}

export function decodeCompactBoard(
  size: number,
  hStr: string,
  vStr: string,
  boxStr: string,
  scores: [number, number],
  currentPlayer: PlayerId,
  status: "playing" | "finished",
  winner: null | 0 | 1 | 2,
  lastMove: MoveRecord | null,
  movesCount: number,
): BoardState {
  const b = size - 1;
  const hLines = new Uint8Array(size * b);
  const vLines = new Uint8Array(b * size);
  const boxes = new Uint8Array(b * b);
  const boxEdgeCounts = new Uint8Array(b * b);

  for (let i = 0; i < hLines.length && i < hStr.length; i++) {
    hLines[i] = hStr.charCodeAt(i) - 48;
  }
  for (let i = 0; i < vLines.length && i < vStr.length; i++) {
    vLines[i] = vStr.charCodeAt(i) - 48;
  }
  for (let i = 0; i < boxes.length && i < boxStr.length; i++) {
    boxes[i] = boxStr.charCodeAt(i) - 48;
  }
  // Recompute edge counts once on full sync
  for (let r = 0; r < b; r++) {
    for (let c = 0; c < b; c++) {
      let count = 0;
      if (hLines[hIndex(size, r, c)] !== 0) count++;
      if (hLines[hIndex(size, r + 1, c)] !== 0) count++;
      if (vLines[vIndex(size, r, c)] !== 0) count++;
      if (vLines[vIndex(size, r, c + 1)] !== 0) count++;
      boxEdgeCounts[boxIndex(size, r, c)] = count;
    }
  }

  return {
    size,
    boxesPerSide: b,
    totalLines: 2 * size * b,
    totalBoxes: b * b,
    hLines,
    vLines,
    boxes,
    boxEdgeCounts,
    scores: { 1: scores[0], 2: scores[1] },
    currentPlayer,
    status,
    winner,
    moves: new Array(movesCount),
    lastMove,
  };
}

export function getBoardStats(state: BoardState, overrideMovesCount?: number): BoardStats {
  const capturedBoxes = state.scores[1] + state.scores[2];
  let mixedBoxes = 0;
  for (let i = 0; i < state.boxEdgeCounts.length; i++) {
    if (state.boxEdgeCounts[i] === 4 && state.boxes[i] === 0) {
      mixedBoxes++;
    }
  }
  const remainingBoxes = Math.max(0, state.totalBoxes - capturedBoxes - mixedBoxes);
  const totalMoves = overrideMovesCount ?? state.moves.length;
  const remainingMoves = Math.max(0, state.totalLines - totalMoves);
  const completionPct =
    state.totalLines > 0 ? Math.round((totalMoves / state.totalLines) * 100) : 0;
  const p1Pct = capturedBoxes > 0 ? Math.round((state.scores[1] / capturedBoxes) * 100) : 50;
  const p2Pct = capturedBoxes > 0 ? 100 - p1Pct : 50;
  const p1BoardPct = state.totalBoxes > 0 ? Math.round((state.scores[1] / state.totalBoxes) * 100) : 0;
  const p2BoardPct = state.totalBoxes > 0 ? Math.round((state.scores[2] / state.totalBoxes) * 100) : 0;

  return {
    capturedBoxes,
    mixedBoxes,
    remainingBoxes,
    totalMoves,
    remainingMoves,
    completionPct,
    p1Pct,
    p2Pct,
    p1BoardPct,
    p2BoardPct,
  };
}
