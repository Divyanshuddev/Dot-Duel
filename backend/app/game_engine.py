"""Pure Python, UI-independent Dots & Boxes game engine.

Board representation for an N x N dot grid (3 <= N <= 30):
- Horizontal lines: N * (N - 1), indexed row * (N - 1) + col
- Vertical lines:   (N - 1) * N, indexed row * N + col
- Boxes:            (N - 1)^2,   indexed row * (N - 1) + col
- box_edge_counts:  (N - 1)^2 incremental side counts for O(1) move validation
"""

from __future__ import annotations

import random
import time
from dataclasses import dataclass, field
from typing import Literal

MIN_BOARD_SIZE = 3
MAX_BOARD_SIZE = 30

Orientation = Literal["h", "v"]
PlayerId = Literal[1, 2]
GameStatus = Literal["playing", "finished"]


class InvalidMoveError(ValueError):
    """Raised when an illegal move or invalid board configuration is attempted."""

    def __init__(self, message: str, code: str = "invalid_move") -> None:
        super().__init__(message)
        self.code = code


@dataclass(frozen=True, slots=True)
class MoveRecord:
    """Immutable record of one validated line draw."""

    index: int
    orientation: Orientation
    row: int
    col: int
    player: PlayerId
    completed_boxes: tuple[tuple[int, int], ...]
    next_player: PlayerId
    timestamp: float
    auto_move: bool = False

    def to_dict(self) -> dict[str, object]:
        return {
            "index": self.index,
            "orientation": self.orientation,
            "row": self.row,
            "col": self.col,
            "player": self.player,
            "completedBoxes": [[r, c] for r, c in self.completed_boxes],
            "nextPlayer": self.next_player,
            "timestamp": round(self.timestamp, 3),
            "autoMove": self.auto_move,
        }


@dataclass(slots=True)
class GameEngine:
    """Authoritative O(1)-per-move Dots & Boxes engine."""

    size: int
    h_lines: list[int] = field(init=False)
    v_lines: list[int] = field(init=False)
    boxes: list[int] = field(init=False)
    box_edge_counts: list[int] = field(init=False)
    scores: dict[int, int] = field(init=False)
    current_player: PlayerId = field(default=1, init=False)
    status: GameStatus = field(default="playing", init=False)
    winner: int | None = field(default=None, init=False)
    moves: list[MoveRecord] = field(default_factory=list, init=False)
    started_at: float = field(default_factory=time.time, init=False)
    finished_at: float | None = field(default=None, init=False)

    def __post_init__(self) -> None:
        if not isinstance(self.size, int) or isinstance(self.size, bool):
            raise InvalidMoveError("Board size must be an integer.", "invalid_board_size")
        if self.size < MIN_BOARD_SIZE or self.size > MAX_BOARD_SIZE:
            raise InvalidMoveError(
                f"Board size must be between {MIN_BOARD_SIZE} and {MAX_BOARD_SIZE}.",
                "invalid_board_size",
            )
        b = self.size - 1
        self.h_lines = [0] * (self.size * b)
        self.v_lines = [0] * (b * self.size)
        self.boxes = [0] * (b * b)
        self.box_edge_counts = [0] * (b * b)
        self.scores = {1: 0, 2: 0}

    @property
    def boxes_per_side(self) -> int:
        return self.size - 1

    @property
    def total_lines(self) -> int:
        return 2 * self.size * (self.size - 1)

    @property
    def total_boxes(self) -> int:
        b = self.size - 1
        return b * b

    @property
    def moves_count(self) -> int:
        return len(self.moves)

    @property
    def remaining_moves(self) -> int:
        return self.total_lines - len(self.moves)

    @property
    def remaining_boxes(self) -> int:
        return self.total_boxes - (self.scores[1] + self.scores[2])

    @property
    def last_move(self) -> MoveRecord | None:
        return self.moves[-1] if self.moves else None

    @property
    def duration_seconds(self) -> int:
        end = self.finished_at if self.finished_at is not None else time.time()
        return max(0, int(end - self.started_at))

    def h_index(self, row: int, col: int) -> int:
        return row * (self.size - 1) + col

    def v_index(self, row: int, col: int) -> int:
        return row * self.size + col

    def box_index(self, row: int, col: int) -> int:
        return row * (self.size - 1) + col

    def _validate_edge_coords(self, orientation: str, row: int, col: int) -> None:
        if orientation not in ("h", "v"):
            raise InvalidMoveError(
                "Line orientation must be 'h' (horizontal) or 'v' (vertical). Diagonal moves are prohibited.",
                "invalid_orientation",
            )
        if not (isinstance(row, int) and isinstance(col, int)) or isinstance(row, bool) or isinstance(col, bool):
            raise InvalidMoveError("Edge coordinates must be integers.", "out_of_bounds")
        b = self.size - 1
        if orientation == "h":
            if not (0 <= row < self.size and 0 <= col < b):
                raise InvalidMoveError("Horizontal line out of bounds.", "out_of_bounds")
        else:
            if not (0 <= row < b and 0 <= col < self.size):
                raise InvalidMoveError("Vertical line out of bounds.", "out_of_bounds")

    def adjacent_boxes(self, orientation: Orientation, row: int, col: int) -> list[tuple[int, int]]:
        """Return the 1 or 2 boxes sharing the specified edge."""
        b = self.size - 1
        adj: list[tuple[int, int]] = []
        if orientation == "h":
            if row > 0:
                adj.append((row - 1, col))
            if row < b:
                adj.append((row, col))
        else:
            if col > 0:
                adj.append((row, col - 1))
            if col < b:
                adj.append((row, col))
        return adj

    def is_line_drawn(self, orientation: Orientation, row: int, col: int) -> bool:
        self._validate_edge_coords(orientation, row, col)
        if orientation == "h":
            return self.h_lines[self.h_index(row, col)] != 0
        return self.v_lines[self.v_index(row, col)] != 0

    def box_uniform_owner(self, br: int, bc: int) -> int:
        """Return 1 or 2 iff all 4 sides of box (br, bc) belong to the same player, else 0."""
        top = self.h_lines[self.h_index(br, bc)]
        if top == 0:
            return 0
        bottom = self.h_lines[self.h_index(br + 1, bc)]
        left = self.v_lines[self.v_index(br, bc)]
        right = self.v_lines[self.v_index(br, bc + 1)]
        if top == bottom == left == right:
            return top
        return 0

    def apply_move(
        self,
        orientation: Orientation,
        row: int,
        col: int,
        player: int | None = None,
        timestamp: float | None = None,
        auto_move: bool = False,
    ) -> MoveRecord:
        """Validate and apply a move, updating only adjacent boxes in O(1).

        Same-color scoring rule: a completed square is filled and awards +1 point
        (plus an extra turn) ONLY when all 4 sides belong to the same player.
        Mixed-color closed squares stay unfilled and award 0 points.
        """
        if self.status != "playing":
            raise InvalidMoveError("The game has already finished.", "game_finished")

        if player is not None and player != self.current_player:
            raise InvalidMoveError(
                f"It is Player {self.current_player}'s turn.",
                "wrong_turn",
            )

        self._validate_edge_coords(orientation, row, col)

        mover: PlayerId = self.current_player
        if orientation == "h":
            idx = self.h_index(row, col)
            if self.h_lines[idx] != 0:
                raise InvalidMoveError("That horizontal line has already been drawn.", "line_already_drawn")
            self.h_lines[idx] = mover
        else:
            idx = self.v_index(row, col)
            if self.v_lines[idx] != 0:
                raise InvalidMoveError("That vertical line has already been drawn.", "line_already_drawn")
            self.v_lines[idx] = mover

        completed: list[tuple[int, int]] = []
        for br, bc in self.adjacent_boxes(orientation, row, col):
            b_idx = self.box_index(br, bc)
            self.box_edge_counts[b_idx] += 1
            if self.box_edge_counts[b_idx] == 4 and self.box_uniform_owner(br, bc) == mover:
                self.boxes[b_idx] = mover
                self.scores[mover] += 1
                completed.append((br, bc))

        next_player: PlayerId = mover if completed else (2 if mover == 1 else 1)
        ts = timestamp if timestamp is not None else time.time()

        record = MoveRecord(
            index=len(self.moves),
            orientation=orientation,
            row=row,
            col=col,
            player=mover,
            completed_boxes=tuple(completed),
            next_player=next_player,
            timestamp=ts,
            auto_move=auto_move,
        )
        self.moves.append(record)
        self.current_player = next_player

        if len(self.moves) == self.total_lines:
            self.status = "finished"
            self.finished_at = ts
            if self.scores[1] > self.scores[2]:
                self.winner = 1
            elif self.scores[2] > self.scores[1]:
                self.winner = 2
            else:
                self.winner = 0

        return record

    def undo_last_move(self) -> MoveRecord | None:
        """Undo the most recent move in O(1) time."""
        if not self.moves:
            return None

        move = self.moves.pop()
        if move.orientation == "h":
            self.h_lines[self.h_index(move.row, move.col)] = 0
        else:
            self.v_lines[self.v_index(move.row, move.col)] = 0

        for br, bc in self.adjacent_boxes(move.orientation, move.row, move.col):
            b_idx = self.box_index(br, bc)
            self.box_edge_counts[b_idx] -= 1

        for br, bc in move.completed_boxes:
            b_idx = self.box_index(br, bc)
            self.boxes[b_idx] = 0
            self.scores[move.player] -= 1

        self.current_player = move.player
        self.status = "playing"
        self.winner = None
        self.finished_at = None
        return move

    def get_valid_moves(self) -> list[tuple[Orientation, int, int]]:
        """Return all remaining undrawn horizontal and vertical edges."""
        b = self.size - 1
        valid: list[tuple[Orientation, int, int]] = []
        for r in range(self.size):
            row_offset = r * b
            for c in range(b):
                if self.h_lines[row_offset + c] == 0:
                    valid.append(("h", r, c))
        for r in range(b):
            row_offset = r * self.size
            for c in range(self.size):
                if self.v_lines[row_offset + c] == 0:
                    valid.append(("v", r, c))
        return valid

    def _box_existing_owner_status(self, br: int, bc: int) -> int:
        """Return 0 if empty, 1/2 if all drawn edges belong to that player, or -1 if mixed."""
        owners = (
            self.h_lines[self.h_index(br, bc)],
            self.h_lines[self.h_index(br + 1, bc)],
            self.v_lines[self.v_index(br, bc)],
            self.v_lines[self.v_index(br, bc + 1)],
        )
        found = 0
        for o in owners:
            if o == 0:
                continue
            if found == 0:
                found = o
            elif found != o:
                return -1
        return found

    def pick_timeout_move(self) -> tuple[Orientation, int, int] | None:
        """Pick a fair valid move when an online turn timer expires."""
        valid = self.get_valid_moves()
        if not valid:
            return None
        mover = self.current_player
        opponent = 2 if mover == 1 else 1
        capture_own: list[tuple[Orientation, int, int]] = []
        block_opp: list[tuple[Orientation, int, int]] = []
        safe: list[tuple[Orientation, int, int]] = []
        for ori, r, c in valid:
            adj = self.adjacent_boxes(ori, r, c)
            can_score = False
            can_block = False
            creates_opp_chance = False
            for br, bc in adj:
                cnt = self.box_edge_counts[self.box_index(br, bc)]
                st = self._box_existing_owner_status(br, bc)
                if cnt == 3 and st == mover:
                    can_score = True
                elif cnt == 3 and st == opponent:
                    can_block = True
                elif cnt == 2 and st == opponent:
                    creates_opp_chance = True
            if can_score:
                capture_own.append((ori, r, c))
            elif can_block:
                block_opp.append((ori, r, c))
            elif not creates_opp_chance:
                safe.append((ori, r, c))
        if capture_own:
            return random.choice(capture_own)
        if block_opp:
            return random.choice(block_opp)
        if safe:
            return random.choice(safe)
        return random.choice(valid)

    def reset(self) -> None:
        """Reset board cleanly for a rematch of the same size."""
        b = self.size - 1
        self.h_lines = [0] * (self.size * b)
        self.v_lines = [0] * (b * self.size)
        self.boxes = [0] * (b * b)
        self.box_edge_counts = [0] * (b * b)
        self.scores = {1: 0, 2: 0}
        self.current_player = 1
        self.status = "playing"
        self.winner = None
        self.moves.clear()
        self.started_at = time.time()
        self.finished_at = None

    def to_compact_state(self) -> dict[str, object]:
        """Serialize the complete board compactly for WebSocket sync and reconnect."""
        return {
            "size": self.size,
            "hLines": "".join(str(x) for x in self.h_lines),
            "vLines": "".join(str(x) for x in self.v_lines),
            "boxes": "".join(str(x) for x in self.boxes),
            "scores": [self.scores[1], self.scores[2]],
            "currentPlayer": self.current_player,
            "status": self.status,
            "winner": self.winner,
            "movesCount": len(self.moves),
            "totalLines": self.total_lines,
            "totalBoxes": self.total_boxes,
            "lastMove": self.last_move.to_dict() if self.last_move else None,
            "startedAt": round(self.started_at, 3),
            "durationSeconds": self.duration_seconds,
        }

    def export_moves(self) -> list[dict[str, object]]:
        """Export complete move history for persistence and replay."""
        return [m.to_dict() for m in self.moves]

    @classmethod
    def from_moves(cls, size: int, moves: list[dict[str, object]]) -> GameEngine:
        """Reconstruct board state deterministically by replaying moves."""
        engine = cls(size=size)
        for m in moves:
            engine.apply_move(
                orientation=m["orientation"],  # type: ignore[arg-type]
                row=int(m["row"]),  # type: ignore[arg-type]
                col=int(m["col"]),  # type: ignore[arg-type]
                player=int(m["player"]) if "player" in m else None,  # type: ignore[arg-type]
                timestamp=float(m["timestamp"]) if "timestamp" in m else None,  # type: ignore[arg-type]
                auto_move=bool(m.get("autoMove", False)),
            )
        return engine
