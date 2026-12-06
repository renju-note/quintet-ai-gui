//! The position on screen: a move list with undo / redo, and the rule facts
//! the board view needs (whose turn, is it over, which points are
//! forbidden, where the opponent's four must be blocked). The rules are
//! quintet's.

use crate::protocol::{GameSnapshotDto, OutcomeDto, PlayerDto, PointDto, StoneDto};
use quintet::board::{Board, ForbiddenKind, Player, Point, RowKind};

/// How a finished game ended.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Outcome {
    Win(Player),
    Draw,
}

pub struct Game {
    board: Board,
    /// Moves played, Black first.
    moves: Vec<Point>,
    /// Moves taken back, most recent last, for redo.
    undone: Vec<Point>,
    /// Black's forbidden points in the current position (empty when it
    /// is White's turn or the game is over).
    forbiddens: Vec<(ForbiddenKind, Point)>,
    /// See [`Self::four_block`].
    four_block: Option<Point>,
    outcome: Option<Outcome>,
}

impl Default for Game {
    fn default() -> Self {
        Self::new()
    }
}

impl Game {
    /// Replaces the game with `moves` played from the empty board. Stops at
    /// the first illegal move and reports it.
    pub fn from_moves(moves: &[Point]) -> Result<Self, String> {
        let mut game = Self::new();
        for (i, &p) in moves.iter().enumerate() {
            if game.outcome.is_some() {
                return Err(format!("move {}: the game is already over", i + 1));
            }
            if !game.is_legal(p) {
                return Err(format!("move {}: {p} is not legal", i + 1));
            }
            game.play(p);
        }
        Ok(game)
    }

    pub fn new() -> Self {
        let mut game = Self {
            board: Board::new(),
            moves: vec![],
            undone: vec![],
            forbiddens: vec![],
            four_block: None,
            outcome: None,
        };
        game.refresh();
        game
    }

    pub fn board(&self) -> &Board {
        &self.board
    }

    pub fn moves(&self) -> &[Point] {
        &self.moves
    }

    pub fn outcome(&self) -> Option<Outcome> {
        self.outcome
    }

    pub fn forbiddens(&self) -> &[(ForbiddenKind, Point)] {
        &self.forbiddens
    }

    /// The move that blocks the opponent's four: the side to move's only
    /// move, when the opponent has one point to make a five, the side to
    /// move has none and may play there.
    pub fn four_block(&self) -> Option<Point> {
        self.four_block
    }

    pub fn is_legal(&self, p: Point) -> bool {
        let r = self.turn();
        !self.is_over()
            && self.board.stone(p).is_none()
            && (r.is_white() || self.board.forbidden_strict(p).is_none())
    }

    pub fn is_over(&self) -> bool {
        self.outcome.is_some()
    }

    /// Plays `p` for the side to move. The caller checks [`Self::is_legal`].
    pub fn play(&mut self, p: Point) {
        self.board.put(self.turn(), p);
        self.moves.push(p);
        self.undone.clear();
        self.refresh();
    }

    /// Moves to just after move `ply` (0 is the empty board), through
    /// undo and redo, so the rest of the game stays available.
    pub fn goto(&mut self, ply: usize) {
        while self.ply() > ply && self.can_undo() {
            self.undo();
        }
        while self.ply() < ply && self.can_redo() {
            self.redo();
        }
    }

    pub fn undo_all(&mut self) {
        while self.can_undo() {
            self.undo();
        }
    }

    pub fn undo(&mut self) {
        if let Some(p) = self.moves.pop() {
            self.board.remove(p);
            self.undone.push(p);
            self.refresh();
        }
    }

    pub fn redo_all(&mut self) {
        while self.can_redo() {
            self.redo();
        }
    }

    pub fn redo(&mut self) {
        if let Some(p) = self.undone.pop() {
            self.board.put(self.turn(), p);
            self.moves.push(p);
            self.refresh();
        }
    }

    /// Builds a serialisable snapshot of the current position for the UI.
    pub fn snapshot(&self) -> GameSnapshotDto {
        let stones = self
            .moves
            .iter()
            .enumerate()
            .map(|(i, &point)| StoneDto {
                point: PointDto::from(point),
                player: if i % 2 == 0 {
                    PlayerDto::Black
                } else {
                    PlayerDto::White
                },
                move_number: i + 1,
            })
            .collect();
        GameSnapshotDto {
            stones,
            moves: self.moves.iter().copied().map(PointDto::from).collect(),
            all_moves: self.all_moves().into_iter().map(PointDto::from).collect(),
            ply: self.ply(),
            turn: PlayerDto::from(self.turn()),
            last_move: self.last_move().map(PointDto::from),
            forbiddens: self
                .forbiddens
                .iter()
                .map(|&(_, p)| PointDto::from(p))
                .collect(),
            four_block: self.four_block.map(PointDto::from),
            outcome: self.outcome.map(OutcomeDto::from),
            can_undo: self.can_undo(),
            can_redo: self.can_redo(),
        }
    }

    /// The whole game, including the moves taken back (the redo stack).
    pub fn all_moves(&self) -> Vec<Point> {
        self.moves
            .iter()
            .chain(self.undone.iter().rev())
            .copied()
            .collect()
    }

    pub fn last_move(&self) -> Option<Point> {
        self.moves.last().copied()
    }

    pub fn ply(&self) -> usize {
        self.moves.len()
    }

    pub fn can_undo(&self) -> bool {
        !self.moves.is_empty()
    }

    pub fn can_redo(&self) -> bool {
        !self.undone.is_empty()
    }

    pub fn turn(&self) -> Player {
        if self.moves.len().is_multiple_of(2) {
            Player::Black
        } else {
            Player::White
        }
    }

    fn refresh(&mut self) {
        self.outcome = outcome(&self.board);
        self.forbiddens = if self.outcome.is_none() && self.turn().is_black() {
            self.board.forbidden_points()
        } else {
            vec![]
        };
        self.four_block = if self.outcome.is_none() {
            four_block(&self.board, self.turn()).filter(|&p| self.is_legal(p))
        } else {
            None
        };
    }
}

/// The opponent's only five point, when `r` has none of its own.
fn four_block(board: &Board, r: Player) -> Option<Point> {
    if board.rows(r, RowKind::Four).next().is_some() {
        return None;
    }
    let mut eyes = board
        .rows(r.opponent(), RowKind::Four)
        .flat_map(|row| row.eyes());
    let first = eyes.next()?;
    eyes.all(|p| p == first).then_some(first)
}

/// The outcome of a position after a move: a five wins for either colour,
/// an overline wins for White (for Black it is a forbidden move, never
/// played), and a full board is a draw.
fn outcome(board: &Board) -> Option<Outcome> {
    let has = |r: Player, kind: RowKind| board.rows(r, kind).next().is_some();
    if has(Player::Black, RowKind::Five) {
        Some(Outcome::Win(Player::Black))
    } else if has(Player::White, RowKind::Five) || has(Player::White, RowKind::Overlined) {
        Some(Outcome::Win(Player::White))
    } else if board.empty_points().next().is_none() {
        Some(Outcome::Draw)
    } else {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn play_undo_redo() {
        let mut g = Game::new();
        assert_eq!(g.turn(), Player::Black);
        g.play(p("H8"));
        g.play(p("H9"));
        assert_eq!(g.turn(), Player::Black);
        g.undo();
        assert_eq!(g.turn(), Player::White);
        assert_eq!(g.board().stone(p("H9")), None);
        g.redo();
        assert_eq!(g.board().stone(p("H9")), Some(Player::White));
        assert!(!g.can_redo());
        g.undo_all();
        assert_eq!(g.ply(), 0);
        g.redo_all();
        assert_eq!(g.ply(), 2);
        g.goto(1);
        assert_eq!(g.ply(), 1);
        assert_eq!(g.all_moves(), [p("H8"), p("H9")]);
        g.goto(5);
        assert_eq!(g.ply(), 2);
    }

    #[test]
    fn five_ends_the_game() {
        let g = Game::from_moves(&["H8", "H9", "I8", "I9", "J8", "J9", "K8", "K9", "L8"].map(p))
            .unwrap();
        assert_eq!(g.outcome(), Some(Outcome::Win(Player::Black)));
        assert!(!g.is_legal(p("A1")));
    }

    #[test]
    fn forbidden_points_are_listed_for_black() {
        let g =
            Game::from_moves(&["I8", "A1", "J8", "A2", "H9", "A3", "H10", "A4"].map(p)).unwrap();
        assert_eq!(g.turn(), Player::Black);
        assert!(g.forbiddens().iter().any(|&(_, q)| q == p("H8")));
        assert!(!g.is_legal(p("H8")));
    }

    #[test]
    fn four_block_is_the_opponents_only_five_point() {
        // Black's four H8-K8, closed at L8 by White.
        let mut g = Game::from_moves(&["H8", "L8", "I8", "A1", "J8", "A2", "K8"].map(p)).unwrap();
        assert_eq!(g.four_block(), Some(p("G8")));
        assert_eq!(g.snapshot().four_block, Some(p("G8").into()));
        // Blocked: no four is left.
        g.play(p("G8"));
        assert_eq!(g.four_block(), None);
    }

    #[test]
    fn no_four_block_without_a_single_four() {
        // The empty board, and a straight four (two five points).
        assert_eq!(Game::new().four_block(), None);
        let g = Game::from_moves(&["H8", "A1", "I8", "A2", "J8", "A3", "K8"].map(p)).unwrap();
        assert_eq!(g.four_block(), None);
    }

    #[test]
    fn no_four_block_when_the_side_to_move_has_a_five() {
        // White's four A1-A4 and Black's four H8-K8, closed at L8: White
        // makes a five rather than block.
        let g = Game::from_moves(
            &[
                "H8", "L8", "I8", "A1", "J8", "A2", "N1", "A3", "N3", "A4", "K8",
            ]
            .map(p),
        )
        .unwrap();
        assert_eq!(g.turn(), Player::White);
        assert_eq!(g.four_block(), None);
    }

    #[test]
    fn from_moves_rejects_illegal_moves() {
        assert!(Game::from_moves(&["H8", "H8"].map(p)).is_err());
    }

    fn p(s: &str) -> Point {
        s.parse().unwrap()
    }
}
