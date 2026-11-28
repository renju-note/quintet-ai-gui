//! Reading move lists out of text: pasted games, record files, and the
//! match tool's TSV output. Wasm-compatible.

use crate::protocol::PointDto;
use quintet::board::{Point, Points};
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Record {
    /// What describes the game: the other TSV fields (game number, colour,
    /// result, reason), or the line number.
    pub label: String,
    pub moves: Vec<PointDto>,
}

/// The games in `text`, in order.
pub fn parse(text: &str) -> Vec<Record> {
    text.lines()
        .enumerate()
        .filter_map(|(i, line)| {
            let line = line.trim();
            if line.is_empty() {
                return None;
            }
            let fields: Vec<&str> = line.split('\t').collect();
            let (best, moves) = fields
                .iter()
                .enumerate()
                .filter_map(|(j, f)| parse_moves(f).map(|m| (j, m)))
                .max_by_key(|(_, m)| m.len())?;
            let mut label = fields
                .iter()
                .enumerate()
                .filter(|&(j, f)| j != best && !f.is_empty() && parse_moves(f).is_none())
                .map(|(_, f)| *f)
                .collect::<Vec<_>>()
                .join(" ");
            if label.is_empty() {
                label = format!("line {}", i + 1);
            }
            Some(Record {
                label,
                moves: moves.into_iter().map(PointDto::from).collect(),
            })
        })
        .collect()
}

/// The text that [`parse`] reads back as this game.
pub fn format(moves: &[Point]) -> String {
    Points(moves.to_vec()).to_string()
}

/// A non-empty move list, with commas or whitespace between moves.
fn parse_moves(s: &str) -> Option<Vec<Point>> {
    let normalized = s
        .split([',', ' '])
        .filter(|t| !t.is_empty())
        .collect::<Vec<_>>()
        .join(",");
    if normalized.is_empty() {
        return None;
    }
    normalized.parse::<Points>().ok().map(|p| p.0)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn notation_and_tsv_round_trip() {
        let records = parse("H8,I9,G7");
        assert_eq!(records.len(), 1);
        assert_eq!(records[0].moves.len(), 3);
        let pts: Vec<Point> = records[0].moves.iter().map(|p| p.to_point()).collect();
        assert_eq!(format(&pts), "H8,I9,G7");
    }
}
