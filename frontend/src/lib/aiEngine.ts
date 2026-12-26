import type { AIDifficulty, BoardState, EdgeCoord } from "../types/game.ts";
import {
  boxIndex,
  getAdjacentBoxes,
  getBoxEdgeUniformStatus,
  getValidMoves,
} from "./gameEngine.ts";

function pickRandom<T>(items: T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

/**
 * Evaluates a legal edge under the same-color-only scoring rule:
 * - ownCaptures: adjacent boxes with 3 sides ALL drawn by us (playing completes +1 & extra turn)
 * - oppBlocks: adjacent boxes with 3 sides ALL drawn by opponent (playing mixes & denies their point)
 * - oppThreatsCreated: adjacent boxes with 2 sides ALL drawn by opponent? No — if WE draw the 3rd side
 *   it becomes mixed (safe!). Instead, extending our own 2-side box to 3 gives us a winning threat,
 *   while spoiling opponent's 1- or 2-side box permanently neutralizes it!
 */
function evaluateMove(state: BoardState, edge: EdgeCoord): {
  ownCaptures: number;
  oppBlocks: number;
  oppSpoils: number;
  ownBuildScore: number;
  neutralTouch: number;
} {
  const me = state.currentPlayer;
  const opp = me === 1 ? 2 : 1;
  const adj = getAdjacentBoxes(state.size, edge.orientation, edge.row, edge.col);

  let ownCaptures = 0;
  let oppBlocks = 0;
  let oppSpoils = 0;
  let ownBuildScore = 0;
  let neutralTouch = 0;

  for (let i = 0; i < adj.length; i++) {
    const [br, bc] = adj[i];
    const cnt = state.boxEdgeCounts[boxIndex(state.size, br, bc)];
    const ownerStatus = getBoxEdgeUniformStatus(state, br, bc);

    if (cnt === 3 && ownerStatus === me) {
      ownCaptures++;
    } else if (cnt === 3 && ownerStatus === opp) {
      oppBlocks++;
    } else if (ownerStatus === opp) {
      // Mixing an opponent's 1- or 2-side box permanently prevents them from scoring it
      oppSpoils += cnt === 2 ? 2 : 1;
    } else if (ownerStatus === me) {
      // Extending our own unspoiled box builds towards a same-color square (3rd side creates a threat)
      ownBuildScore += cnt === 2 ? 3 : 2;
    } else if (ownerStatus === 0) {
      // Starting a fresh empty box
      ownBuildScore += 1;
    } else {
      // Already mixed-color box — safe dead edge
      neutralTouch++;
    }
  }

  return { ownCaptures, oppBlocks, oppSpoils, ownBuildScore, neutralTouch };
}

export function chooseAIMove(state: BoardState, difficulty: AIDifficulty): EdgeCoord | null {
  if (state.status !== "playing") return null;
  const valid = getValidMoves(state);
  if (valid.length === 0) return null;

  // Easy: purely random valid move
  if (difficulty === "easy") {
    return pickRandom(valid);
  }

  const doubleCaptures: EdgeCoord[] = [];
  const singleCaptures: EdgeCoord[] = [];
  const blockMoves: EdgeCoord[] = [];

  for (let i = 0; i < valid.length; i++) {
    const e = valid[i];
    const ev = evaluateMove(state, e);
    if (ev.ownCaptures === 2) doubleCaptures.push(e);
    else if (ev.ownCaptures === 1) singleCaptures.push(e);
    else if (ev.oppBlocks > 0) blockMoves.push(e);
  }

  // Medium: take own same-color captures first (prefer double), otherwise random
  if (difficulty === "medium") {
    if (doubleCaptures.length > 0) return pickRandom(doubleCaptures);
    if (singleCaptures.length > 0) return pickRandom(singleCaptures);
    return pickRandom(valid);
  }

  // Hard: capture own squares -> block opponent's 3-side same-color threats -> spoil opponent boxes
  if (difficulty === "hard") {
    if (doubleCaptures.length > 0) return pickRandom(doubleCaptures);
    if (singleCaptures.length > 0) return pickRandom(singleCaptures);
    if (blockMoves.length > 0) return pickRandom(blockMoves);

    let bestScore = -Infinity;
    let best: EdgeCoord[] = [];
    for (let i = 0; i < valid.length; i++) {
      const e = valid[i];
      const ev = evaluateMove(state, e);
      const score = ev.oppSpoils * 3 + ev.ownBuildScore * 2 + ev.neutralTouch;
      if (score > bestScore) {
        bestScore = score;
        best = [e];
      } else if (score === bestScore) {
        best.push(e);
      }
    }
    return pickRandom(best);
  }

  // Expert: maximize combined tactical value (own captures + double-blocks + spoiling opponent chains)
  let bestScore = -Infinity;
  let bestMoves: EdgeCoord[] = [];

  for (let i = 0; i < valid.length; i++) {
    const e = valid[i];
    const ev = evaluateMove(state, e);
    // Prioritize taking +2/+1 same-color boxes, then double-blocking/blocking opponent's 3-side threats,
    // then neutralizing opponent's 2-side setups and building safe same-color progress.
    const score =
      ev.ownCaptures * 1000 +
      ev.oppBlocks * 200 +
      ev.oppSpoils * 18 +
      ev.ownBuildScore * 6 +
      ev.neutralTouch * 2;

    if (score > bestScore) {
      bestScore = score;
      bestMoves = [e];
    } else if (score === bestScore) {
      bestMoves.push(e);
    }
  }

  return pickRandom(bestMoves);
}
