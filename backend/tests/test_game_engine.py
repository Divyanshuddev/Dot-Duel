"""Unit tests for the pure Python Dots & Boxes game engine (same-color square scoring)."""

from __future__ import annotations

import pytest

from app.game_engine import GameEngine, InvalidMoveError


@pytest.mark.parametrize(
    ("size", "expected_boxes", "expected_lines"),
    [
        (3, 4, 12),
        (5, 16, 40),
        (10, 81, 180),
        (15, 196, 420),
        (20, 361, 760),
        (30, 841, 1740),
    ],
)
def test_board_dimensions_and_formulas(size: int, expected_boxes: int, expected_lines: int) -> None:
    engine = GameEngine(size=size)
    assert engine.total_boxes == expected_boxes
    assert engine.total_lines == expected_lines
    assert len(engine.h_lines) == size * (size - 1)
    assert len(engine.v_lines) == (size - 1) * size
    assert len(engine.boxes) == expected_boxes
    assert len(engine.get_valid_moves()) == expected_lines


@pytest.mark.parametrize("bad_size", [0, 1, 2, 31, 100, -5])
def test_invalid_board_sizes_rejected(bad_size: int) -> None:
    with pytest.raises(InvalidMoveError) as exc:
        GameEngine(size=bad_size)
    assert exc.value.code == "invalid_board_size"


def test_horizontal_vertical_and_turn_switching() -> None:
    engine = GameEngine(size=3)
    m1 = engine.apply_move("h", 0, 0)
    assert m1.player == 1
    assert m1.completed_boxes == ()
    assert m1.next_player == 2
    assert engine.current_player == 2

    m2 = engine.apply_move("v", 0, 0)
    assert m2.player == 2
    assert m2.completed_boxes == ()
    assert m2.next_player == 1
    assert engine.current_player == 1


def test_invalid_and_duplicate_moves_rejected() -> None:
    engine = GameEngine(size=3)
    engine.apply_move("h", 0, 0)

    with pytest.raises(InvalidMoveError) as dup:
        engine.apply_move("h", 0, 0)
    assert dup.value.code == "line_already_drawn"

    with pytest.raises(InvalidMoveError) as diag:
        engine.apply_move("d", 0, 0)  # type: ignore[arg-type]
    assert diag.value.code == "invalid_orientation"

    with pytest.raises(InvalidMoveError) as oob:
        engine.apply_move("h", 0, 2)  # max h col is N-2 = 1
    assert oob.value.code == "out_of_bounds"

    with pytest.raises(InvalidMoveError) as wrong_turn:
        engine.apply_move("h", 1, 0, player=1)
    assert wrong_turn.value.code == "wrong_turn"


def test_mixed_color_square_stays_unfilled_with_zero_points_and_no_extra_turn() -> None:
    engine = GameEngine(size=3)
    engine.apply_move("h", 0, 0)  # P1
    engine.apply_move("v", 0, 0)  # P2
    engine.apply_move("v", 0, 1)  # P1
    m4 = engine.apply_move("h", 1, 0)  # P2 closes box (0,0) with mixed edges (P1 & P2)

    assert m4.player == 2
    assert m4.completed_boxes == ()
    assert m4.next_player == 1
    assert engine.current_player == 1
    assert engine.scores == {1: 0, 2: 0}
    assert engine.boxes[engine.box_index(0, 0)] == 0
    assert engine.box_edge_counts[engine.box_index(0, 0)] == 4


def test_same_color_single_square_fills_awards_point_and_extra_turn() -> None:
    engine = GameEngine(size=3)
    # Give P1 all 4 sides of box (0,0); P2 plays elsewhere
    engine.apply_move("h", 0, 0)  # P1
    engine.apply_move("h", 2, 1)  # P2 (unrelated box (1,1))
    engine.apply_move("v", 0, 0)  # P1
    engine.apply_move("v", 1, 2)  # P2
    engine.apply_move("v", 0, 1)  # P1
    engine.apply_move("h", 2, 0)  # P2
    m7 = engine.apply_move("h", 1, 0)  # P1 closes box (0,0) with ALL P1 lines!

    assert m7.player == 1
    assert m7.completed_boxes == ((0, 0),)
    assert m7.next_player == 1
    assert engine.current_player == 1
    assert engine.scores == {1: 1, 2: 0}
    assert engine.boxes[engine.box_index(0, 0)] == 1


def test_same_color_double_square_awards_two_points_and_extra_turn() -> None:
    engine = GameEngine(size=3)
    # P1 plays the 5 bottom edges (moves 1,3,5,7,9,11? Wait: 5 bottom + 7 top = 12 total -> P2 gets 7 edges on even moves!)
    p1_edges = [("h", 2, 0), ("h", 2, 1), ("v", 1, 0), ("v", 1, 1), ("v", 1, 2)]
    p2_edges = [("h", 0, 0), ("v", 0, 0), ("h", 1, 0), ("h", 0, 1), ("v", 0, 2), ("h", 1, 1)]
    for i in range(5):
        engine.apply_move(*p1_edges[i])  # P1
        engine.apply_move(*p2_edges[i])  # P2
    # Wait: move 11 is P1 — make P1 play (h,1,1) instead? No, bottom needs 5 edges; use 4x4 so P1 has an extra edge!
    engine = GameEngine(size=4)
    # On 4x4 (24 lines): give P1 7 edges around (0,0) and (0,1), P2 plays 6 unrelated edges in row 2
    p1_seq = [("h", 0, 0), ("v", 0, 0), ("h", 1, 0), ("h", 0, 1), ("v", 0, 2), ("h", 1, 1)]
    p2_seq = [("h", 3, 0), ("h", 3, 1), ("h", 3, 2), ("v", 2, 0), ("v", 2, 1), ("v", 2, 2)]
    for i in range(6):
        engine.apply_move(*p1_seq[i])  # P1
        engine.apply_move(*p2_seq[i])  # P2
    # Now it is P1's turn (move 13), and (v,0,1) closes BOTH (0,0) and (0,1) with ALL P1 edges!
    m = engine.apply_move("v", 0, 1)

    assert set(m.completed_boxes) == {(0, 0), (0, 1)}
    assert m.next_player == 1
    assert engine.current_player == 1
    assert engine.scores == {1: 2, 2: 0}
    assert engine.boxes[engine.box_index(0, 0)] == 1
    assert engine.boxes[engine.box_index(0, 1)] == 1


def test_complete_game_winner_detection_and_replay() -> None:
    engine = GameEngine(size=3)
    while engine.status == "playing":
        chosen = engine.get_valid_moves()[0]
        engine.apply_move(*chosen)

    assert engine.status == "finished"
    assert engine.moves_count == 12
    assert engine.scores[1] + engine.scores[2] <= 4
    expected_winner = 1 if engine.scores[1] > engine.scores[2] else (2 if engine.scores[2] > engine.scores[1] else 0)
    assert engine.winner == expected_winner

    replayed = GameEngine.from_moves(3, engine.export_moves())
    assert replayed.to_compact_state()["hLines"] == engine.to_compact_state()["hLines"]
    assert replayed.to_compact_state()["vLines"] == engine.to_compact_state()["vLines"]
    assert replayed.to_compact_state()["boxes"] == engine.to_compact_state()["boxes"]
    assert replayed.scores == engine.scores
    assert replayed.winner == engine.winner


def test_draw_detection_when_all_boxes_mixed() -> None:
    engine = GameEngine(size=3)
    # Alternating simple order yields 0-0 draw (every box contains both P1 and P2 lines)
    all_mixed = [
        ("h", 0, 0),  # P1
        ("v", 0, 0),  # P2
        ("h", 0, 1),  # P1
        ("v", 0, 1),  # P2
        ("h", 1, 0),  # P1
        ("v", 0, 2),  # P2
        ("h", 1, 1),  # P1
        ("v", 1, 0),  # P2
        ("h", 2, 0),  # P1
        ("v", 1, 1),  # P2
        ("h", 2, 1),  # P1
        ("v", 1, 2),  # P2
    ]
    for ori, r, c in all_mixed:
        engine.apply_move(ori, r, c)
    assert engine.status == "finished"
    assert engine.scores == {1: 0, 2: 0}
    assert engine.winner == 0
    assert all(owner == 0 for owner in engine.boxes)


def test_undo_restores_exact_previous_state_for_same_color_and_mixed() -> None:
    engine = GameEngine(size=3)
    # Same-color box capture for P1 + undo
    engine.apply_move("h", 0, 0)  # P1
    engine.apply_move("h", 2, 1)  # P2
    engine.apply_move("v", 0, 0)  # P1
    engine.apply_move("v", 1, 2)  # P2
    engine.apply_move("v", 0, 1)  # P1
    engine.apply_move("h", 2, 0)  # P2
    snap_before = engine.to_compact_state()

    engine.apply_move("h", 1, 0)  # P1 completes box (0,0)
    assert engine.scores == {1: 1, 2: 0}
    assert engine.current_player == 1

    undone = engine.undo_last_move()
    assert undone is not None
    assert undone.completed_boxes == ((0, 0),)
    snap_after = engine.to_compact_state()
    assert snap_after["hLines"] == snap_before["hLines"]
    assert snap_after["vLines"] == snap_before["vLines"]
    assert snap_after["boxes"] == snap_before["boxes"]
    assert snap_after["scores"] == [0, 0]
    assert snap_after["currentPlayer"] == 1
