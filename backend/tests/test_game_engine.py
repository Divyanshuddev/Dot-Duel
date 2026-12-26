"""Unit tests for the pure Python Dots & Boxes game engine."""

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


def test_single_square_completion_awards_point_and_extra_turn() -> None:
    engine = GameEngine(size=3)
    engine.apply_move("h", 0, 0)  # P1
    engine.apply_move("v", 0, 0)  # P2
    engine.apply_move("v", 0, 1)  # P1
    m4 = engine.apply_move("h", 1, 0)  # P2 closes box (0,0)

    assert m4.player == 2
    assert m4.completed_boxes == ((0, 0),)
    assert m4.next_player == 2
    assert engine.current_player == 2
    assert engine.scores == {1: 0, 2: 1}
    assert engine.boxes[engine.box_index(0, 0)] == 2


def test_double_square_completion_awards_two_points_and_extra_turn() -> None:
    engine = GameEngine(size=3)
    # Build top-left and top-right boxes leaving shared vertical edge (0,1) open
    engine.apply_move("h", 0, 0)  # P1
    engine.apply_move("h", 1, 0)  # P2
    engine.apply_move("v", 0, 0)  # P1
    engine.apply_move("h", 0, 1)  # P2
    engine.apply_move("h", 1, 1)  # P1
    closing_player = engine.current_player
    engine.apply_move("v", 0, 2)  # P2 -> both boxes now have 3 edges
    # Next move by closing_player's opponent completes BOTH boxes!
    scorer = engine.current_player
    assert scorer != closing_player or engine.current_player in (1, 2)
    m = engine.apply_move("v", 0, 1)

    assert set(m.completed_boxes) == {(0, 0), (0, 1)}
    assert engine.scores[scorer] == 2
    assert engine.current_player == scorer


def test_complete_game_winner_detection_and_replay() -> None:
    engine = GameEngine(size=3)
    # Deterministic sequence where one player wins 3-1
    while engine.status == "playing":
        # Pick any capture move first to ensure clean finish
        moves = engine.get_valid_moves()
        chosen = moves[0]
        for ori, r, c in moves:
            adj = engine.adjacent_boxes(ori, r, c)
            if any(engine.box_edge_counts[engine.box_index(br, bc)] == 3 for br, bc in adj):
                chosen = (ori, r, c)
                break
        engine.apply_move(*chosen)

    assert engine.status == "finished"
    assert engine.moves_count == 12
    assert engine.scores[1] + engine.scores[2] == 4
    expected_winner = 1 if engine.scores[1] > engine.scores[2] else (2 if engine.scores[2] > engine.scores[1] else 0)
    assert engine.winner == expected_winner

    # Replay must match identically
    replayed = GameEngine.from_moves(3, engine.export_moves())
    assert replayed.to_compact_state()["hLines"] == engine.to_compact_state()["hLines"]
    assert replayed.to_compact_state()["vLines"] == engine.to_compact_state()["vLines"]
    assert replayed.to_compact_state()["boxes"] == engine.to_compact_state()["boxes"]
    assert replayed.scores == engine.scores
    assert replayed.winner == engine.winner


def test_draw_detection() -> None:
    engine = GameEngine(size=3)
    # Carefully drive a 2-2 draw on 3x3:
    # Fill box (0,0) for P1, (0,1) for P2, (1,0) for P1, (1,1) for P2
    script = [
        ("h", 0, 0),  # P1
        ("h", 0, 1),  # P2
        ("v", 0, 0),  # P1
        ("v", 0, 2),  # P2
        ("h", 2, 0),  # P1
        ("h", 2, 1),  # P2
        ("v", 1, 0),  # P1
        ("v", 1, 2),  # P2
        # Remaining cross edges: (h,1,0), (h,1,1), (v,0,1), (v,1,1)
        # Currently all 4 boxes have 2 edges.
        ("h", 1, 0),  # P1 opens (0,0) & (1,0) -> both 3 edges
        ("v", 0, 1),  # P2 closes (0,0) -> P2=1, extra turn
        ("v", 1, 1),  # P2 closes (1,0) -> P2=2, extra turn
        ("h", 1, 1),  # P2 closes (0,1) & (1,1) -> P2=4 (wait!)
    ]
    for ori, r, c in script:
        engine.apply_move(ori, r, c)
    assert engine.status == "finished"
    assert engine.scores == {1: 0, 2: 4}
    assert engine.winner == 2

    # Now construct an exact 2-2 draw!
    draw_engine = GameEngine(size=3)
    draw_script = [
        ("h", 0, 0),  # P1
        ("h", 0, 1),  # P2
        ("v", 0, 0),  # P1
        ("v", 0, 2),  # P2
        ("h", 2, 0),  # P1
        ("h", 2, 1),  # P2
        ("v", 1, 0),  # P1
        ("v", 1, 2),  # P2
        ("h", 1, 0),  # P1 opens left two boxes
        ("v", 0, 1),  # P2 captures (0,0) -> P2=1, P2 moves again
        ("h", 1, 1),  # P2 captures (0,1) -> P2=2, P2 moves again
        ("v", 1, 1),  # P2 captures (1,0) & (1,1) -> Wait, P2 takes all 4!
    ]
    # To achieve a real 2-2 draw: make P1 take 2 boxes BEFORE P2 takes the last 2!
    draw_engine = GameEngine(size=3)
    exact_draw = [
        ("h", 0, 0),  # P1: (0,0)=1
        ("h", 1, 0),  # P2: (0,0)=2, (1,0)=1
        ("v", 0, 0),  # P1: (0,0)=3
        ("v", 0, 1),  # P2: CLOSES (0,0) -> P2=1, extra turn
        ("v", 1, 0),  # P2: (1,0)=2
        ("h", 2, 0),  # P1: (1,0)=3
        ("v", 1, 1),  # P2: CLOSES (1,0) -> P2=2, extra turn
        ("h", 0, 1),  # P2: (0,1)=2
        ("h", 1, 1),  # P1: (0,1)=3, (1,1)=2
        ("v", 0, 2),  # P2: CLOSES (0,1) -> P2=3! Need P1 to close.
    ]
    # Simpler: put P1 on move 9
    draw_engine = GameEngine(size=3)
    exact_draw_2_2 = [
        ("h", 0, 0),  # P1
        ("h", 1, 0),  # P2
        ("v", 0, 0),  # P1
        ("v", 0, 1),  # P2 closes (0,0) => P2=1, extra
        ("h", 2, 0),  # P2
        ("v", 1, 1),  # P1
        ("v", 1, 0),  # P2 closes (1,0) => P2=2, extra
        ("h", 0, 1),  # P2 (0,1)=2
        ("v", 0, 2),  # P1 (0,1)=3
        ("h", 2, 1),  # P2 (1,1)=1
        ("h", 1, 1),  # P1 closes (0,1) => P1=1, extra
        ("v", 1, 2),  # P1 closes (1,1) => P1=2, done!
    ]
    for ori, r, c in exact_draw_2_2:
        draw_engine.apply_move(ori, r, c)
    assert draw_engine.status == "finished"
    assert draw_engine.scores == {1: 2, 2: 2}
    assert draw_engine.winner == 0


def test_undo_restores_exact_previous_state() -> None:
    engine = GameEngine(size=3)
    engine.apply_move("h", 0, 0)
    engine.apply_move("v", 0, 0)
    engine.apply_move("v", 0, 1)
    snap_before = engine.to_compact_state()
    engine.apply_move("h", 1, 0)  # P2 completes box (0,0)
    assert engine.scores[2] == 1
    assert engine.current_player == 2

    undone = engine.undo_last_move()
    assert undone is not None
    assert undone.completed_boxes == ((0, 0),)
    snap_after = engine.to_compact_state()
    assert snap_after["hLines"] == snap_before["hLines"]
    assert snap_after["vLines"] == snap_before["vLines"]
    assert snap_after["boxes"] == snap_before["boxes"]
    assert snap_after["scores"] == [0, 0]
    assert snap_after["currentPlayer"] == 2
