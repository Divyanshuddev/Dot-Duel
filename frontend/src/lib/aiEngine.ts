import type { AIDifficulty, BoardState, EdgeCoord } from "../types/game.ts";
import {
  boxIndex,
  getAdjacentBoxes,
  getValidMoves,
  hIndex,
  vIndex,
} from "./gameEngine.ts";

function pickRandom<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

function getBoxEdges(size: number, br: number, bc: number): EdgeCoord[] {
  return [
    { orientation: "h", row: br, col: bc },
    { orientation: "h", row: br + 1, col: bc },
    { orientation: "v", row: br, col: bc },
    { orientation: "v", row: br, col: bc + 1 },
  ];
}

function isEdgeOpen(state: BoardState, edge: EdgeCoord): boolean {
  if (edge.orientation === "h") {
    return state.hLines[hIndex(state.size, edge.row, edge.col)] === 0;
  }
  return state.vLines[vIndex(state.size, edge.row, edge.col)] === 0;
}

function countImmediateCaptures(state: BoardState, edge: EdgeCoord): number {
  const adj = getAdjacentBoxes(state.size, edge.orientation, edge.row, edge.col);
  let captures = 0;
  for (let i = 0; i < adj.length; i++) {
    const [br, bc] = adj[i];
    if (state.boxEdgeCounts[boxIndex(state.size, br, bc)] === 3) {
      captures++;
    }
  }
  return captures;
}

function isSafeMove(state: BoardState, edge: EdgeCoord): boolean {
  const adj = getAdjacentBoxes(state.size, edge.orientation, edge.row, edge.col);
  for (let i = 0; i < adj.length; i++) {
    const [br, bc] = adj[i];
    if (state.boxEdgeCounts[boxIndex(state.size, br, bc)] >= 2) {
      return false;
    }
  }
  return true;
}

function getOpenNeighborBox(
  state: BoardState,
  br: number,
  bc: number,
  edge: EdgeCoord,
): [number, number] | null {
  const adj = getAdjacentBoxes(state.size, edge.orientation, edge.row, edge.col);
  for (let i = 0; i < adj.length; i++) {
    const [nr, nc] = adj[i];
    if (nr !== br || nc !== bc) return [nr, nc];
  }
  return null;
}

/**
 * Simulates the forced cascade of boxes an opponent can greedily capture
 * immediately after playing `edge` (assuming `edge` itself does not capture).
 */
function measureChainHandout(state: BoardState, edge: EdgeCoord): number {
  const b = state.boxesPerSide;
  const counts = new Uint8Array(state.boxEdgeCounts);
  const visited = new Uint8Array(b * b);
  const queue: number[] = [];

  const adj = getAdjacentBoxes(state.size, edge.orientation, edge.row, edge.col);
  for (let i = 0; i < adj.length; i++) {
    const [br, bc] = adj[i];
    const idx = boxIndex(state.size, br, bc);
    counts[idx] += 1;
    if (counts[idx] === 3 && !visited[idx]) {
      visited[idx] = 1;
      queue.push(idx);
    }
  }

  let captured = 0;
  let head = 0;
  while (head < queue.length) {
    const idx = queue[head++];
    if (counts[idx] >= 4) continue;
    counts[idx] = 4;
    captured++;
    const br = Math.floor(idx / b);
    const bc = idx % b;
    const edges = getBoxEdges(state.size, br, bc);
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      if (!isEdgeOpen(state, e)) continue;
      if (e.orientation === edge.orientation && e.row === edge.row && e.col === edge.col) continue;
      const nb = getOpenNeighborBox(state, br, bc, e);
      if (nb) {
        const nIdx = boxIndex(state.size, nb[0], nb[1]);
        if (counts[nIdx] < 4) {
          counts[nIdx] += 1;
          if (counts[nIdx] === 3 && !visited[nIdx]) {
            visited[nIdx] = 1;
            queue.push(nIdx);
          }
        }
      }
    }
  }

  return captured;
}

/**
 * Counts how many boxes can be greedily swept right now starting from all 3-edge boxes.
 */
function measureAvailableCapturable(state: BoardState): {
  total: number;
  remainingAfterSweep: number;
} {
  const b = state.boxesPerSide;
  const counts = new Uint8Array(state.boxEdgeCounts);
  const hCopy = new Uint8Array(state.hLines);
  const vCopy = new Uint8Array(state.vLines);
  const queue: number[] = [];
  const inQueue = new Uint8Array(b * b);

  for (let i = 0; i < b * b; i++) {
    if (counts[i] === 3) {
      queue.push(i);
      inQueue[i] = 1;
    }
  }

  let total = 0;
  let head = 0;
  while (head < queue.length) {
    const idx = queue[head++];
    if (counts[idx] >= 4) continue;
    const br = Math.floor(idx / b);
    const bc = idx % b;
    const edges = getBoxEdges(state.size, br, bc);
    for (let i = 0; i < edges.length; i++) {
      const e = edges[i];
      const eIdx =
        e.orientation === "h"
          ? hIndex(state.size, e.row, e.col)
          : vIndex(state.size, e.row, e.col);
      const arr = e.orientation === "h" ? hCopy : vCopy;
      if (arr[eIdx] !== 0) continue;
      arr[eIdx] = 1;
      const adj = getAdjacentBoxes(state.size, e.orientation, e.row, e.col);
      for (let j = 0; j < adj.length; j++) {
        const [nr, nc] = adj[j];
        const nIdx = boxIndex(state.size, nr, nc);
        counts[nIdx] += 1;
        if (counts[nIdx] === 4) {
          total++;
        } else if (counts[nIdx] === 3 && !inQueue[nIdx]) {
          inQueue[nIdx] = 1;
          queue.push(nIdx);
        }
      }
      break;
    }
  }

  let remainingAfterSweep = 0;
  for (let i = 0; i < b * b; i++) {
    if (counts[i] < 4) remainingAfterSweep++;
  }

  return { total, remainingAfterSweep };
}

/**
 * Checks whether a classic 2-box double-cross (hard-hearted handout) is optimal.
 * Situation: box A has 3 edges, its open edge `sharedEdge` connects to box B which
 * currently has 2 edges. If taking A & B would force us to open a larger chain
 * (>= 3 remaining boxes elsewhere), we instead play B's far open edge (`sacEdge`),
 * leaving both A and B at 3 edges so the opponent either takes 2 and opens the next
 * chain for us, or declines and concedes even more.
 */
function findDoubleCrossMove(state: BoardState, captureMoves: EdgeCoord[]): EdgeCoord | null {
  const { total, remainingAfterSweep } = measureAvailableCapturable(state);
  // Only consider double-cross when the current open capture sweep has exactly 2 boxes
  // left AND there are still >= 3 uncaptured boxes remaining elsewhere on the board.
  if (total !== 2 || remainingAfterSweep < 3) return null;

  for (let i = 0; i < captureMoves.length; i++) {
    const shared = captureMoves[i];
    const adj = getAdjacentBoxes(state.size, shared.orientation, shared.row, shared.col);
    if (adj.length !== 2) continue;

    const c0 = state.boxEdgeCounts[boxIndex(state.size, adj[0][0], adj[0][1])];
    const c1 = state.boxEdgeCounts[boxIndex(state.size, adj[1][0], adj[1][1])];
    let boxB: [number, number] | null = null;
    if (c0 === 3 && c1 === 2) boxB = adj[1];
    else if (c1 === 3 && c0 === 2) boxB = adj[0];
    if (!boxB) continue;

    const bEdges = getBoxEdges(state.size, boxB[0], boxB[1]);
    for (let j = 0; j < bEdges.length; j++) {
      const candidate = bEdges[j];
      if (!isEdgeOpen(state, candidate)) continue;
      if (
        candidate.orientation === shared.orientation &&
        candidate.row === shared.row &&
        candidate.col === shared.col
      ) {
        continue;
      }
      // Make sure candidate doesn't immediately capture another box
      if (countImmediateCaptures(state, candidate) !== 0) continue;
      // Ensure the far side of candidate isn't opening an even bigger immediate free chain
      const nextHandout = measureChainHandout(state, candidate);
      if (nextHandout === 2) {
        return candidate;
      }
    }
  }

  return null;
}

/**
 * Estimates whether the opponent's smallest forced opening after our move beats what we give up.
 */
function pickMinimumHandoutMove(state: BoardState, moves: EdgeCoord[]): EdgeCoord {
  let bestSize = Infinity;
  let bestMoves: EdgeCoord[] = [];
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    const handout = measureChainHandout(state, m);
    if (handout < bestSize) {
      bestSize = handout;
      bestMoves = [m];
    } else if (handout === bestSize) {
      bestMoves.push(m);
    }
  }
  return pickRandom(bestMoves);
}

function chooseSafeMoveSmart(state: BoardState, safeMoves: EdgeCoord[]): EdgeCoord {
  // Prefer safe edges adjacent to 0-edge boxes so we keep chains fragmented & shorter
  let bestScore = -Infinity;
  let candidates: EdgeCoord[] = [];

  for (let i = 0; i < safeMoves.length; i++) {
    const e = safeMoves[i];
    const adj = getAdjacentBoxes(state.size, e.orientation, e.row, e.col);
    let score = 0;
    for (let j = 0; j < adj.length; j++) {
      const cnt = state.boxEdgeCounts[boxIndex(state.size, adj[j][0], adj[j][1])];
      if (cnt === 0) score += 2;
      else if (cnt === 1) score -= 1;
    }
    // Slight preference for interior edges early? Actually neutral avoids predictability
    if (score > bestScore) {
      bestScore = score;
      candidates = [e];
    } else if (score === bestScore) {
      candidates.push(e);
    }
  }

  return pickRandom(candidates);
}

export function chooseAIMove(state: BoardState, difficulty: AIDifficulty): EdgeCoord | null {
  if (state.status !== "playing") return null;
  const valid = getValidMoves(state);
  if (valid.length === 0) return null;

  // Easy: purely random legal move
  if (difficulty === "easy") {
    return pickRandom(valid);
  }

  // Partition immediate captures vs non-captures
  const doubleCaptures: EdgeCoord[] = [];
  const singleCaptures: EdgeCoord[] = [];
  const safeMoves: EdgeCoord[] = [];
  const unsafeMoves: EdgeCoord[] = [];

  for (let i = 0; i < valid.length; i++) {
    const e = valid[i];
    const cap = countImmediateCaptures(state, e);
    if (cap === 2) doubleCaptures.push(e);
    else if (cap === 1) singleCaptures.push(e);
    else if (isSafeMove(state, e)) safeMoves.push(e);
    else unsafeMoves.push(e);
  }

  // Medium: take available captures (prefer double), otherwise random
  if (difficulty === "medium") {
    if (doubleCaptures.length > 0) return pickRandom(doubleCaptures);
    if (singleCaptures.length > 0) return pickRandom(singleCaptures);
    return pickRandom(valid);
  }

  // Hard: capture immediately, otherwise play safe moves, else minimize chain handout
  if (difficulty === "hard") {
    if (doubleCaptures.length > 0) return pickRandom(doubleCaptures);
    if (singleCaptures.length > 0) return pickRandom(singleCaptures);
    if (safeMoves.length > 0) return chooseSafeMoveSmart(state, safeMoves);
    return pickMinimumHandoutMove(state, unsafeMoves);
  }

  // Expert: strategic chain analysis & double-cross endgame planning
  const allCaptures = doubleCaptures.length > 0 ? doubleCaptures : singleCaptures;

  if (allCaptures.length > 0) {
    // Only consider double-cross when NO safe moves remain (endgame phase)
    if (safeMoves.length === 0) {
      // Double-box captures ending a 4-box loop or final boxes should generally be taken
      // unless there's a clean 2-box double-cross handout that wins us a larger chain
      const dcMove = findDoubleCrossMove(state, [...singleCaptures, ...doubleCaptures]);
      if (dcMove) {
        return dcMove;
      }
    }
    return pickRandom(allCaptures);
  }

  if (safeMoves.length > 0) {
    return chooseSafeMoveSmart(state, safeMoves);
  }

  // Forced to open a chain: pick the move yielding the smallest chain/loop
  return pickMinimumHandoutMove(state, unsafeMoves);
}
