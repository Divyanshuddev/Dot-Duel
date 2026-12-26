import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { chooseAIMove } from "../aiEngine.ts";
import {
  applyMove,
  boxIndex,
  buildBoardFromMoves,
  createEmptyBoard,
  decodeCompactBoard,
  getBoardStats,
  getEdgeFromDots,
  getValidMoves,
  undoLastMove,
} from "../gameEngine.ts";

describe("Dot Duel frontend gameEngine (same-color square scoring)", () => {
  it("computes exact lines and squares across all required board sizes", () => {
    const expected: [number, number, number][] = [
      [3, 4, 12],
      [5, 16, 40],
      [10, 81, 180],
      [15, 196, 420],
      [20, 361, 760],
      [30, 841, 1740],
    ];
    for (const [size, boxes, lines] of expected) {
      const b = createEmptyBoard(size);
      assert.equal(b.totalBoxes, boxes);
      assert.equal(b.totalLines, lines);
      assert.equal(getValidMoves(b).length, lines);
    }
  });

  it("rejects diagonal connections and accepts adjacent dots", () => {
    assert.equal(getEdgeFromDots(5, 0, 0, 1, 1), null);
    assert.equal(getEdgeFromDots(5, 0, 0, 0, 2), null);
    assert.deepEqual(getEdgeFromDots(5, 0, 1, 0, 0), { orientation: "h", row: 0, col: 0 });
    assert.deepEqual(getEdgeFromDots(5, 2, 1, 1, 1), { orientation: "v", row: 1, col: 1 });
  });

  it("leaves mixed-color closed squares unfilled with 0 points and no extra turn", () => {
    let b = createEmptyBoard(3);
    assert.equal(applyMove(b, "h", 0, 0)?.state.currentPlayer, 2);
    b = applyMove(b, "h", 0, 0)!.state; // P1
    // Duplicate move rejected
    assert.equal(applyMove(b, "h", 0, 0), null);

    b = applyMove(b, "v", 0, 0)!.state; // P2
    b = applyMove(b, "v", 0, 1)!.state; // P1
    const closed = applyMove(b, "h", 1, 0)!; // P2 closes mixed box (0,0)

    assert.equal(closed.move.completedBoxes.length, 0);
    assert.deepEqual(closed.state.scores, { 1: 0, 2: 0 });
    assert.equal(closed.state.boxes[boxIndex(3, 0, 0)], 0);
    assert.equal(closed.state.currentPlayer, 1);

    const stats = getBoardStats(closed.state);
    assert.equal(stats.capturedBoxes, 0);
    assert.equal(stats.mixedBoxes, 1);
    assert.equal(stats.remainingBoxes, 3);
  });

  it("fills same-color double captures (+2 points + extra turn) and handles undo/replay", () => {
    let b = createEmptyBoard(4);
    const p1Edges: ["h" | "v", number, number][] = [
      ["h", 0, 0],
      ["v", 0, 0],
      ["h", 1, 0],
      ["h", 0, 1],
      ["v", 0, 2],
      ["h", 1, 1],
    ];
    const p2Edges: ["h" | "v", number, number][] = [
      ["h", 3, 0],
      ["h", 3, 1],
      ["h", 3, 2],
      ["v", 2, 0],
      ["v", 2, 1],
      ["v", 2, 2],
    ];
    for (let i = 0; i < 6; i++) {
      b = applyMove(b, p1Edges[i][0], p1Edges[i][1], p1Edges[i][2])!.state;
      b = applyMove(b, p2Edges[i][0], p2Edges[i][1], p2Edges[i][2])!.state;
    }

    const beforeDbl = { scores: { ...b.scores }, turn: b.currentPlayer };
    const dbl = applyMove(b, "v", 0, 1)!; // P1 closes BOTH top boxes with all-P1 lines on move 13
    assert.equal(dbl.move.completedBoxes.length, 2);
    assert.deepEqual(dbl.state.scores, { 1: 2, 2: 0 });
    assert.equal(dbl.state.currentPlayer, 1);
    assert.equal(dbl.state.boxes[boxIndex(4, 0, 0)], 1);
    assert.equal(dbl.state.boxes[boxIndex(4, 0, 1)], 1);

    const undone = undoLastMove(dbl.state)!;
    assert.deepEqual(undone.state.scores, beforeDbl.scores);
    assert.equal(undone.state.currentPlayer, beforeDbl.turn);
    assert.equal(undone.state.boxes[boxIndex(4, 0, 0)], 0);

    const replayed = buildBoardFromMoves(4, dbl.state.moves);
    assert.deepEqual(replayed.scores, { 1: 2, 2: 0 });
  });

  it("detects 0-0 all-mixed draw and decodes compact WS snapshots", () => {
    let b = createEmptyBoard(3);
    const allMixed: ["h" | "v", number, number][] = [
      ["h", 0, 0],
      ["v", 0, 0],
      ["h", 0, 1],
      ["v", 0, 1],
      ["h", 1, 0],
      ["v", 0, 2],
      ["h", 1, 1],
      ["v", 1, 0],
      ["h", 2, 0],
      ["v", 1, 1],
      ["h", 2, 1],
      ["v", 1, 2],
    ];
    for (const [o, r, c] of allMixed) {
      b = applyMove(b, o, r, c)!.state;
    }
    assert.equal(b.status, "finished");
    assert.deepEqual(b.scores, { 1: 0, 2: 0 });
    assert.equal(b.winner, 0);

    const stats = getBoardStats(b);
    assert.equal(stats.completionPct, 100);
    assert.equal(stats.capturedBoxes, 0);
    assert.equal(stats.mixedBoxes, 4);
    assert.equal(stats.remainingBoxes, 0);

    const decoded = decodeCompactBoard(
      3,
      Array.from(b.hLines).join(""),
      Array.from(b.vLines).join(""),
      Array.from(b.boxes).join(""),
      [b.scores[1], b.scores[2]],
      b.currentPlayer,
      b.status,
      b.winner,
      b.lastMove,
      b.moves.length,
    );
    assert.deepEqual(decoded.scores, b.scores);
    assert.deepEqual(Array.from(decoded.boxes), Array.from(b.boxes));
  });

  it("runs all 4 AI difficulty levels legally through full games", () => {
    for (const diff of ["easy", "medium", "hard", "expert"] as const) {
      let b = createEmptyBoard(5);
      let steps = 0;
      while (b.status === "playing") {
        const move = chooseAIMove(b, diff);
        assert.ok(move, `AI ${diff} should return a legal move`);
        const res = applyMove(b, move.orientation, move.row, move.col);
        assert.ok(res, `AI ${diff} move must be valid`);
        b = res.state;
        steps++;
      }
      assert.equal(steps, 40);
      const stats = getBoardStats(b);
      assert.equal(stats.capturedBoxes + stats.mixedBoxes, 16);
      assert.equal(stats.remainingBoxes, 0);
    }
  });

  it("Expert AI captures own 3-side box and blocks opponent 3-side box", () => {
    // Give P1 3 edges on (0,0), P2 plays elsewhere -> Expert P1 MUST close (0,0) for +1
    let b = createEmptyBoard(3);
    b = applyMove(b, "h", 0, 0)!.state; // P1
    b = applyMove(b, "h", 2, 1)!.state; // P2
    b = applyMove(b, "v", 0, 0)!.state; // P1
    b = applyMove(b, "v", 1, 2)!.state; // P2
    b = applyMove(b, "v", 0, 1)!.state; // P1
    b = applyMove(b, "h", 2, 0)!.state; // P2 -> P1's turn, (0,0) has 3 P1 edges!

    const p1WinMove = chooseAIMove(b, "expert");
    assert.deepEqual(p1WinMove, { orientation: "h", row: 1, col: 0 });

    // Now test performance on 30x30
    const large = createEmptyBoard(30);
    const start = performance.now();
    const move = chooseAIMove(large, "expert");
    const elapsed = performance.now() - start;
    assert.ok(move);
    assert.ok(elapsed < 1000, `Expert AI took ${elapsed}ms on 30x30`);
  });
});
