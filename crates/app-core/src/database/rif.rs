//! Reading a RIF file: RenjuNet's XML games database, as distributed (a
//! `.rif` file, or one compressed with gzip). Wasm-compatible.
//!
//! The file is a `<database>` of lists, each of elements with attributes
//! only, by id: `<countries>`, `<cities>`, `<rules>`, `<openings>`,
//! `<players>`, `<tournaments>`, and `<games>`, whose `<game>` elements hold
//! a `<move>` text (`h8 h9 j10 ...`) and sometimes an `<info>` text.

use std::collections::HashMap;
use std::io::Read;

use quick_xml::Reader;
use quick_xml::events::{BytesStart, Event};

use super::{GameResult, POINTS, Point, point_code};

pub struct Rif {
    pub date: String,
    pub countries: HashMap<u32, String>,
    pub rules: Vec<RifRule>,
    pub openings: HashMap<u32, String>,
    pub players: HashMap<u32, RifPlayer>,
    pub tournaments: HashMap<u32, RifTournament>,
    pub games: Vec<RifGame>,
    /// Every game's moves, one after another; a game holds its range.
    pub moves: Vec<u8>,
    /// Games whose moves were cut short at a point already played.
    pub truncated: usize,
    /// `<game>` elements left out: without an id, or with a move that is
    /// not one.
    pub skipped: usize,
}

pub struct RifRule {
    pub id: u32,
    pub name: String,
    pub category: u32,
}

pub struct RifPlayer {
    pub name: String,
    pub surname: String,
    pub native_name: String,
    pub country: u32,
}

pub struct RifTournament {
    pub name: String,
    pub year: u16,
    pub start: String,
}

pub struct RifGame {
    pub id: u32,
    pub tournament: u32,
    pub round: String,
    pub rule: u32,
    pub black: u32,
    pub white: u32,
    pub result: GameResult,
    pub opening: u32,
    pub alt: String,
    pub swap: String,
    pub btime: Option<u16>,
    pub wtime: Option<u16>,
    pub info: String,
    /// The range of [`Rif::moves`] that is this game's.
    pub moves_start: u32,
    pub moves_len: u16,
}

/// The bytes of a RIF file, decompressed first if they are gzip's.
pub fn decompress(bytes: &[u8]) -> Result<Vec<u8>, String> {
    if bytes.starts_with(&[0x1f, 0x8b]) {
        let mut out = Vec::with_capacity(bytes.len() * 6);
        flate2::read::MultiGzDecoder::new(bytes)
            .read_to_end(&mut out)
            .map_err(|e| format!("cannot decompress the file: {e}"))?;
        Ok(out)
    } else {
        Ok(bytes.to_vec())
    }
}

/// What a `<game>` element has read so far.
struct PendingGame {
    attrs: HashMap<String, String>,
    moves: String,
    info: String,
}

#[derive(Clone, Copy, PartialEq)]
enum TextTarget {
    None,
    Moves,
    Info,
}

pub fn parse(xml: &str) -> Result<Rif, String> {
    let mut reader = Reader::from_str(xml);
    reader.config_mut().trim_text(false);
    let mut p = Parser {
        rif: Rif {
            date: String::new(),
            countries: HashMap::new(),
            rules: vec![],
            openings: HashMap::new(),
            players: HashMap::new(),
            tournaments: HashMap::new(),
            games: vec![],
            moves: vec![],
            truncated: 0,
            skipped: 0,
        },
        seen_root: false,
        game: None,
        target: TextTarget::None,
    };
    loop {
        let event = reader
            .read_event()
            .map_err(|e| format!("not a RIF file: {e} (at byte {})", reader.error_position()))?;
        match event {
            Event::Start(e) => p.open(&e, false)?,
            Event::Empty(e) => p.open(&e, true)?,
            Event::End(e) => p.close(e.local_name().as_ref()),
            Event::Text(t) => p.text(&t),
            Event::CData(t) => p.text(&t),
            Event::GeneralRef(r) => p.text(&entity(&r)),
            Event::Eof => break,
            _ => {}
        }
    }
    if !p.seen_root {
        return Err("not a RIF file: it has no <database>".into());
    }
    Ok(p.rif)
}

struct Parser {
    rif: Rif,
    seen_root: bool,
    /// The `<game>` being read.
    game: Option<PendingGame>,
    /// Where the text being read goes.
    target: TextTarget,
}

impl Parser {
    fn open(&mut self, e: &BytesStart, empty: bool) -> Result<(), String> {
        let name = e.local_name();
        let name = name.as_ref();
        if !self.seen_root {
            if name != "database" {
                return Err("not a RIF file: it is not a <database>".into());
            }
            self.seen_root = true;
            self.rif.date = attrs(e).remove("date").unwrap_or_default();
            return Ok(());
        }
        let rif = &mut self.rif;
        match name {
            "country" => {
                let mut a = attrs(e);
                if let Some(id) = num(&a, "id") {
                    rif.countries
                        .insert(id, a.remove("abbr").unwrap_or_default());
                }
            }
            "rule" => {
                let mut a = attrs(e);
                if let Some(id) = num(&a, "id") {
                    rif.rules.push(RifRule {
                        id,
                        category: num(&a, "category").unwrap_or(0),
                        name: a.remove("name").unwrap_or_default(),
                    });
                }
            }
            "opening" => {
                let mut a = attrs(e);
                if let Some(id) = num(&a, "id") {
                    let abbr = a.remove("abbr").unwrap_or_default();
                    let label = if abbr.is_empty() {
                        a.remove("name").unwrap_or_default()
                    } else {
                        abbr
                    };
                    rif.openings.insert(id, label);
                }
            }
            "player" => {
                let mut a = attrs(e);
                if let Some(id) = num(&a, "id") {
                    rif.players.insert(
                        id,
                        RifPlayer {
                            country: num(&a, "country").unwrap_or(0),
                            name: a.remove("name").unwrap_or_default(),
                            surname: a.remove("surname").unwrap_or_default(),
                            native_name: a.remove("native_name").unwrap_or_default(),
                        },
                    );
                }
            }
            "tournament" => {
                let mut a = attrs(e);
                if let Some(id) = num(&a, "id") {
                    rif.tournaments.insert(
                        id,
                        RifTournament {
                            year: num(&a, "year").unwrap_or(0) as u16,
                            name: a.remove("name").unwrap_or_default(),
                            start: a.remove("start").unwrap_or_default(),
                        },
                    );
                }
            }
            "game" => {
                let pending = PendingGame {
                    attrs: attrs(e),
                    moves: String::new(),
                    info: String::new(),
                };
                if empty {
                    finish_game(rif, pending);
                } else {
                    self.game = Some(pending);
                }
            }
            "move" if self.game.is_some() && !empty => self.target = TextTarget::Moves,
            "info" if self.game.is_some() && !empty => self.target = TextTarget::Info,
            _ => {}
        }
        Ok(())
    }

    fn close(&mut self, name: &str) {
        match name {
            "move" | "info" => self.target = TextTarget::None,
            "game" => {
                if let Some(pending) = self.game.take() {
                    finish_game(&mut self.rif, pending);
                }
                self.target = TextTarget::None;
            }
            _ => {}
        }
    }

    fn text(&mut self, text: &str) {
        if let Some(g) = &mut self.game {
            match self.target {
                TextTarget::Moves => g.moves.push_str(text),
                TextTarget::Info => g.info.push_str(text),
                TextTarget::None => {}
            }
        }
    }
}

fn finish_game(rif: &mut Rif, g: PendingGame) {
    let a = &g.attrs;
    let Some(id) = num(a, "id") else {
        rif.skipped += 1;
        return;
    };
    let mut points = Vec::new();
    for token in g.moves.split_whitespace() {
        match token.parse::<Point>() {
            // `Point`'s parser reads a column letter and up to two digits.
            Ok(p) if token.len() <= 3 => points.push(p),
            _ => {
                rif.skipped += 1;
                return;
            }
        }
    }
    // Cut the game at a point already played: what follows is no game.
    let mut played = [false; POINTS];
    let mut len = points.len();
    for (i, &p) in points.iter().enumerate() {
        let c = point_code(p) as usize;
        if played[c] {
            len = i;
            rif.truncated += 1;
            break;
        }
        played[c] = true;
    }
    let len = len.min(u16::MAX as usize);
    let start = rif.moves.len() as u32;
    rif.moves
        .extend(points[..len].iter().map(|&p| point_code(p)));
    let result = match a.get("bresult").map(String::as_str) {
        Some("1") => GameResult::Black,
        Some("0") => GameResult::White,
        Some("0.5") => GameResult::Draw,
        _ => GameResult::Unknown,
    };
    rif.games.push(RifGame {
        id,
        tournament: num(a, "tournament").unwrap_or(0),
        round: a.get("round").cloned().unwrap_or_default(),
        rule: num(a, "rule").unwrap_or(0),
        black: num(a, "black").unwrap_or(0),
        white: num(a, "white").unwrap_or(0),
        result,
        opening: num(a, "opening").unwrap_or(0),
        alt: a.get("alt").cloned().unwrap_or_default(),
        swap: a.get("swap").cloned().unwrap_or_default(),
        btime: num(a, "btime").map(|t| t as u16),
        wtime: num(a, "wtime").map(|t| t as u16),
        info: g.info.trim().to_string(),
        moves_start: start,
        moves_len: len as u16,
    });
}

/// The element's attributes, their escapes decoded.
fn attrs(e: &BytesStart) -> HashMap<String, String> {
    e.attributes()
        .with_checks(false)
        .flatten()
        .map(|a| {
            let key = a.key.local_name().as_ref().to_string();
            (key, unescape(&a.value))
        })
        .collect()
}

fn num(a: &HashMap<String, String>, key: &str) -> Option<u32> {
    a.get(key)?.trim().parse().ok()
}

/// Decodes the escapes in `s`: XML's own and `&copy;`, which the file uses
/// too, and numeric ones. An unknown escape stays as it is.
fn unescape(s: &str) -> String {
    if !s.contains('&') {
        return s.to_string();
    }
    let mut out = String::with_capacity(s.len());
    let mut rest = s;
    while let Some(i) = rest.find('&') {
        out.push_str(&rest[..i]);
        rest = &rest[i..];
        match rest.find(';') {
            Some(j) if j <= 10 => {
                out.push_str(&entity(&rest[1..j]));
                rest = &rest[j + 1..];
            }
            _ => {
                out.push('&');
                rest = &rest[1..];
            }
        }
    }
    out.push_str(rest);
    out
}

/// The text of the escape `&name;`.
fn entity(name: &str) -> String {
    let c = match name {
        "amp" => Some('&'),
        "lt" => Some('<'),
        "gt" => Some('>'),
        "apos" => Some('\''),
        "quot" => Some('"'),
        "copy" => Some('©'),
        _ => name
            .strip_prefix("#x")
            .or_else(|| name.strip_prefix("#X"))
            .and_then(|h| u32::from_str_radix(h, 16).ok())
            .or_else(|| name.strip_prefix('#').and_then(|d| d.parse().ok()))
            .and_then(char::from_u32),
    };
    match c {
        Some(c) => c.to_string(),
        None => format!("&{name};"),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unescapes_xml_and_copy() {
        assert_eq!(
            unescape("O&apos;Neil &amp; co &copy; &#65;&#x42;"),
            "O'Neil & co © AB"
        );
        assert_eq!(unescape("a & b &unknown;"), "a & b &unknown;");
    }

    #[test]
    fn rejects_other_xml() {
        assert!(parse("<html><body/></html>").is_err());
        assert!(parse("not xml at all").is_err());
    }
}
