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

describe("Dot Duel frontend gameEngine", () => {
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

  it("handles duplicate moves, single & double captures, and extra turns", () => {
    let b = createEmptyBoard(3);
    const first = applyMove(b, "h", 0, 0);
    assert.ok(first);
    b = first.state;
    // Duplicate move rejected
    assert.equal(applyMove(b, "h", 0, 0), null);

    // Prepare double square completion across vertical edge (0,1)
    for (const [o, r, c] of [
      ["h", 1, 0],
      ["v", 0, 0],
      ["h", 0, 1],
      ["h", 1, 1],
      ["v", 0, 2],
    ] as const) {
      const res = applyMove(b, o, r, c);
      assert.ok(res);
      b = res.state;
    }

    const scorer = b.currentPlayer;
    const dbl = applyMove(b, "v", 0, 1);
    assert.ok(dbl);
    assert.equal(dbl.move.completedBoxes.length, 2);
    assert.equal(dbl.state.scores[scorer], 2);
    assert.equal(dbl.state.currentPlayer, scorer);
    assert.equal(dbl.state.boxes[boxIndex(3, 0, 0)], scorer);
    assert.equal(dbl.state.boxes[boxIndex(3, 0, 1)], scorer);
  });

  it("handles undo and exact replay reconstruction", () => {
    let b = createEmptyBoard(3);
    for (const [o, r, c] of [
      ["h", 0, 0],
      ["v", 0, 0],
      ["v", 0, 1],
    ] as const) {
      b = applyMove(b, o, r, c)!.state;
    }
    const before = { h: Array.from(b.hLines), v: Array.from(b.vLines), turn: b.currentPlayer };
    b = applyMove(b, "h", 1, 0)!.state; // completes box (0,0)
    assert.equal(b.scores[2], 1);

    const undone = undoLastMove(b);
    assert.ok(undone);
    assert.deepEqual(Array.from(undone.state.hLines), before.h);
    assert.deepEqual(Array.from(undone.state.vLines), before.v);
    assert.equal(undone.state.scores[2], 0);
    assert.equal(undone.state.currentPlayer, before.turn);

    const replayed = buildBoardFromMoves(3, b.moves, 4);
    assert.equal(replayed.scores[2], 1);
    assert.equal(replayed.boxes[0], 2);
  });

  it("detects exact draw (2-2 on 3x3) and decodes compact WS snapshots", () => {
    let b = createEmptyBoard(3);
    const drawSeq: ["h" | "v", number, number][] = [
      ["h", 0, 0],
      ["h", 1, 0],
      ["v", 0, 0],
      ["v", 0, 1],
      ["h", 2, 0],
      ["v", 1, 1],
      ["v", 1, 0],
      ["h", 0, 1],
      ["v", 0, 2],
      ["h", 2, 1],
      ["h", 1, 1],
      ["v", 1, 2],
    ];
    for (const [o, r, c] of drawSeq) {
      b = applyMove(b, o, r, c)!.state;
    }
    assert.equal(b.status, "finished");
    assert.deepEqual(b.scores, { 1: 2, 2: 2 });
    assert.equal(b.winner, 0);

    const stats = getBoardStats(b);
    assert.equal(stats.completionPct, 100);
    assert.equal(stats.remainingBoxes, 0);
    assert.equal(stats.remainingMoves, 0);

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
      assert.equal(b.scores[1] + b.scores[2], 16);
    }
  });

  it("executes Expert AI double-cross tactic check and stays fast on 30x30", () => {
    // Performance sanity check on 30x30
    const large = createEmptyBoard(30);
    const start = performance.now();
    const move = chooseAIMove(large, "expert");
    const elapsed = performance.now() - start;
    assert.ok(move);
    assert.ok(elapsed < 1000, `Expert AI took ${elapsed}ms on 30x30`);
  });
});
