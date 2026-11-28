//! The piskvork (Gomocup) protocol's pieces that both sides need:
//! coordinates, the manager's commands, and a position as a `BOARD` block.
//!
//! The protocol is line based: the manager sends one command per line and
//! the engine answers with one line (a move `x,y`, `OK`, `ERROR ...`, ...).
//! Coordinates are 0-based with `x` the column and `y` the row counted from
//! the top; they map to quintet's [`Point`], whose rows count from the
//! bottom, so that boards display the same way in both.
//!
//! Reference: <https://plastovicka.github.io/protocl2en.htm>

use quintet::board::{Board, Player, Point};
use std::fmt;

pub const BOARD_SIZE: u8 = quintet::board::SIZE;

/// A board coordinate in protocol terms (0-based, `y` from the top).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Coord {
    pub x: u8,
    pub y: u8,
}

impl Coord {
    pub fn to_point(self) -> Point {
        Point(self.x, BOARD_SIZE - 1 - self.y)
    }

    pub fn from_point(p: Point) -> Self {
        Self {
            x: p.0,
            y: BOARD_SIZE - 1 - p.1,
        }
    }

    /// Parses `x,y`, rejecting coordinates off the board.
    pub fn parse(s: &str) -> Result<Self, String> {
        let (x, y) = s
            .trim()
            .split_once(',')
            .ok_or_else(|| format!("expected x,y but got {s:?}"))?;
        let parse = |v: &str| {
            v.trim()
                .parse::<u8>()
                .ok()
                .filter(|&n| n < BOARD_SIZE)
                .ok_or_else(|| format!("coordinate out of range: {s:?}"))
        };
        Ok(Self {
            x: parse(x)?,
            y: parse(y)?,
        })
    }
}

impl fmt::Display for Coord {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        write!(f, "{},{}", self.x, self.y)
    }
}

/// Owner of a stone in a `BOARD` block.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Owner {
    Own,
    Opponent,
}

/// A command from the manager.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Command {
    Start(u8),
    Begin,
    Turn(Coord),
    /// A complete `BOARD ... DONE` block.
    Board(Vec<(Coord, Owner)>),
    Info(String, String),
    End,
    About,
    Restart,
    Takeback(Coord),
    /// Stop the search and play the best move so far (not in the
    /// original protocol; Rapfi and others take it). No answer when no
    /// search is running.
    Stop,
    /// A command of the `QAI` extension ([`crate::qai`]): what follows
    /// `QAI`.
    Qai(String),
    Unknown(String),
}

/// Assembles lines into commands. Needed because `BOARD` spans several lines.
#[derive(Debug, Default)]
pub struct Parser {
    board: Option<Vec<(Coord, Owner)>>,
}

impl Parser {
    pub fn new() -> Self {
        Self::default()
    }

    /// Feeds one line. Returns a command when one is complete, an error for
    /// a malformed line, or `Ok(None)` while inside a `BOARD` block.
    pub fn feed(&mut self, line: &str) -> Result<Option<Command>, String> {
        let line = line.trim();
        if let Some(stones) = self.board.as_mut() {
            if line.eq_ignore_ascii_case("DONE") {
                let stones = self.board.take().unwrap();
                return Ok(Some(Command::Board(stones)));
            }
            let mut parts = line.split(',');
            let coord =
                Coord::parse(&[parts.next().unwrap_or(""), parts.next().unwrap_or("")].join(","))?;
            let owner = match parts.next().map(str::trim) {
                Some("1") => Owner::Own,
                Some("2") => Owner::Opponent,
                other => return Err(format!("unknown BOARD field {other:?} in {line:?}")),
            };
            stones.push((coord, owner));
            return Ok(None);
        }
        if line.is_empty() {
            return Ok(None);
        }
        let (name, arg) = match line.split_once(char::is_whitespace) {
            Some((n, a)) => (n, a.trim()),
            None => (line, ""),
        };
        let command = match name.to_ascii_uppercase().as_str() {
            "START" => Command::Start(
                arg.parse::<u8>()
                    .map_err(|_| format!("bad board size {arg:?}"))?,
            ),
            "BEGIN" => Command::Begin,
            "TURN" => Command::Turn(Coord::parse(arg)?),
            "BOARD" => {
                self.board = Some(vec![]);
                return Ok(None);
            }
            "INFO" => {
                let (k, v) = arg.split_once(char::is_whitespace).unwrap_or((arg, ""));
                Command::Info(k.to_string(), v.trim().to_string())
            }
            "END" => Command::End,
            "ABOUT" => Command::About,
            "RESTART" => Command::Restart,
            "TAKEBACK" => Command::Takeback(Coord::parse(arg)?),
            "STOP" => Command::Stop,
            "QAI" => Command::Qai(arg.to_string()),
            _ => Command::Unknown(line.to_string()),
        };
        Ok(Some(command))
    }
}

/// The stones of `board` as the lines of a piskvork `BOARD` command sent
/// to an engine that moves as `turn`: `x,y,1` for its stones, `x,y,2` for
/// the opponent's.
///
/// The stones are listed alternately, Black first. Rapfi takes the first
/// stone it is given as Black's and inserts passes wherever the list does
/// not alternate (`Rapfi/command/gomocup.cpp`, `getPosition`), so a list
/// that starts with White's stones hands it the position with the colours
/// swapped, forbidden moves and all.
pub fn board_lines(board: &Board, turn: Player) -> Vec<String> {
    let blacks: Vec<_> = board.stones(Player::Black).collect();
    let whites: Vec<_> = board.stones(Player::White).collect();
    let owner = |r: Player| if r == turn { 1 } else { 2 };
    let line = |p, r| format!("{},{}", Coord::from_point(p), owner(r));
    let mut out = Vec::with_capacity(blacks.len() + whites.len());
    for i in 0..blacks.len().max(whites.len()) {
        if let Some(&p) = blacks.get(i) {
            out.push(line(p, Player::Black));
        }
        if let Some(&p) = whites.get(i) {
            out.push(line(p, Player::White));
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn coord_round_trip() {
        let c = Coord { x: 7, y: 0 };
        assert_eq!(c.to_point().to_string(), "H15");
        assert_eq!(Coord::from_point(c.to_point()), c);
        assert_eq!(Coord::parse(" 3 , 14 ").unwrap(), Coord { x: 3, y: 14 });
        assert!(Coord::parse("15,0").is_err());
        assert!(Coord::parse("7").is_err());
    }

    #[test]
    fn stop_and_qai_commands() {
        let mut p = Parser::new();
        assert_eq!(p.feed("STOP").unwrap(), Some(Command::Stop));
        assert_eq!(
            p.feed("QAI HELLO").unwrap(),
            Some(Command::Qai("HELLO".into()))
        );
    }

    #[test]
    fn the_board_alternates_from_black() {
        let board: Board = "H8,I9,G7,H9,J8".parse().unwrap();
        // White to move: its stones are the engine's own (1), yet the list
        // still starts with Black's.
        let lines = board_lines(&board, Player::White);
        assert_eq!(lines.len(), 5);
        let owners: Vec<&str> = lines
            .iter()
            .map(|l| l.rsplit(',').next().unwrap())
            .collect();
        assert_eq!(owners, ["2", "1", "2", "1", "2"]);
        let owners: Vec<String> = board_lines(&board, Player::Black)
            .iter()
            .map(|l| l.rsplit(',').next().unwrap().to_string())
            .collect();
        assert_eq!(owners, ["1", "2", "1", "2", "1"]);
    }
}
