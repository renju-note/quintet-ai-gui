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

/// A non-empty move list: moves such as `H8` or `h8`, separated by commas,
/// whitespace, or nothing at all (`h8i9j8`), since each move starts with
/// its column letter.
fn parse_moves(s: &str) -> Option<Vec<Point>> {
    let mut tokens: Vec<String> = Vec::new();
    let mut separated = true;
    for c in s.chars() {
        if c == ',' || c.is_whitespace() {
            separated = true;
        } else if c.is_ascii_alphabetic() {
            tokens.push(c.to_string());
            separated = false;
        } else if c.is_ascii_digit() && !separated {
            tokens.last_mut()?.push(c);
        } else {
            return None;
        }
    }
    if tokens.is_empty() {
        return None;
    }
    tokens
        .iter()
        .map(|t| {
            // A column letter and a one- or two-digit row: `Point`'s own
            // parser ignores anything past that.
            if !(2..=3).contains(&t.len()) {
                return None;
            }
            t.parse::<Point>().ok()
        })
        .collect()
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

    #[test]
    fn lowercase_and_unseparated_moves() {
        let records = parse("h8i9j8k8k10i7 H11, i11");
        assert_eq!(records.len(), 1);
        let pts: Vec<Point> = records[0].moves.iter().map(|p| p.to_point()).collect();
        assert_eq!(format(&pts), "H8,I9,J8,K8,K10,I7,H11,I11");
    }

    #[test]
    fn long_unseparated_game() {
        let text = "h8i9j8k8k10i7i6j9h9i10h11i11i8h7f8g8g7e9g10j7l7h12i12f9h13j11j13k14g13i13e10f11k6m9g11g9l9k11l10l8m11n12k12j12g14g12n10k13h10j10k9h14g15l14m15i14j14j5h4i5j6l6g5f6g6h6d9d12f12d10d5g4e13d14d13f13c8d7o10m10m8n9c5f3";
        let records = parse(text);
        assert_eq!(records.len(), 1);
        let pts: Vec<Point> = records[0].moves.iter().map(|p| p.to_point()).collect();
        assert_eq!(pts.len(), 84);
        assert_eq!(format(&pts).replace(',', "").to_lowercase(), text);
    }

    #[test]
    fn rejects_non_moves() {
        for s in ["black", "12", "h", "h123", "p8", "h16", "h 8", "h8-i9"] {
            assert_eq!(parse_moves(s), None, "{s}");
        }
    }

    #[test]
    fn tsv_labels_stay_labels() {
        let records = parse("3\tblack\twin\th8i9j8");
        assert_eq!(records[0].label, "3 black win");
        assert_eq!(records[0].moves.len(), 3);
    }
}
