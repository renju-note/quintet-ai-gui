//! A games database read from a RIF file (RenjuNet's XML format, plain or
//! gzip-compressed) that the user opens: its games searched by players,
//! tournament, year, rule and result, and by position, with the moves
//! played next in that position. Wasm-compatible; the file is read by
//! the host and handed over as bytes.

mod position;
mod rif;

use std::collections::HashMap;

use quintet::board::Point;
use serde::{Deserialize, Serialize};

use crate::game::Game;
use crate::protocol::PointDto;
use position::{Hashes, PositionIndex};

const SIZE: u8 = 15;
const POINTS: usize = SIZE as usize * SIZE as usize;

fn point_code(p: Point) -> u8 {
    p.0 * SIZE + p.1
}

fn code_point(code: u8) -> Point {
    Point(code / SIZE, code % SIZE)
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum GameResult {
    Black,
    White,
    Draw,
    Unknown,
}

struct Player {
    /// `Name Surname`.
    display: String,
    /// What a player query is looked for in: both orders of the names and
    /// the native name, lowercased.
    search: String,
    /// What a suggestion is looked for in: `search` without the country.
    names: String,
    /// The country's abbreviation, or empty.
    country: String,
    /// The games played.
    games: usize,
}

struct Tournament {
    name: String,
    search: String,
    year: u16,
    /// `YYYY-MM-DD`, or empty.
    start: String,
    /// The games played.
    games: usize,
}

struct Rule {
    id: u32,
    name: String,
    category: u32,
}

struct GameEntry {
    id: u32,
    tournament: u32,
    round: String,
    rule: u32,
    black: u32,
    white: u32,
    result: GameResult,
    opening: u32,
    alt: String,
    swap: String,
    btime: Option<u16>,
    wtime: Option<u16>,
    info: String,
    moves_start: u32,
    moves_len: u16,
}

pub struct Database {
    date: String,
    players: HashMap<u32, Player>,
    tournaments: HashMap<u32, Tournament>,
    rules: Vec<Rule>,
    openings: HashMap<u32, String>,
    games: Vec<GameEntry>,
    moves: Vec<u8>,
    /// The games, newest first: the order of every result.
    order: Vec<u32>,
    /// Each game's place in `order`.
    rank: Vec<u32>,
    index: PositionIndex,
    truncated: usize,
    skipped: usize,
}

/// What the database holds, once opened.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DatabaseInfoDto {
    /// The file's own date.
    pub date: String,
    pub games: usize,
    pub players: usize,
    pub tournaments: usize,
    /// The positions indexed, every game's after each of its moves.
    pub positions: usize,
    /// Games cut short at a point played twice.
    pub truncated: usize,
    /// Games left out: without an id, or with moves that are not moves.
    pub skipped: usize,
    pub rules: Vec<DatabaseRuleDto>,
    /// The years games were played in, oldest first.
    pub years: Vec<u16>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DatabaseRuleDto {
    pub id: u32,
    pub name: String,
    /// RenjuNet's: 1 for Renju's opening rules, 2 for Gomoku's.
    pub category: u32,
    pub games: usize,
}

/// A search: every condition given must hold; an empty one always does.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct DatabaseQueryDto {
    /// The games that reach this position, in any order of moves and any
    /// orientation of the board.
    pub position: Option<Vec<PointDto>>,
    /// Part of Black's name, in any case.
    pub black: String,
    /// Part of White's name.
    pub white: String,
    /// `black` and `white` may be either colour (the other's then the
    /// other colour): a player's games, or two players' games together.
    pub ignore_colors: bool,
    /// Part of the tournament's name.
    pub tournament: String,
    pub year_from: Option<u16>,
    pub year_to: Option<u16>,
    /// Any of these rules; empty for any rule.
    pub rules: Vec<u32>,
    pub result: Option<GameResult>,
    /// Any of these results; empty for any.
    pub results: Vec<GameResult>,
    /// Players who each played the game, in either colour.
    pub player_ids: Vec<u32>,
    /// Players who each played the game with Black.
    pub black_ids: Vec<u32>,
    /// Players who each played the game with White.
    pub white_ids: Vec<u32>,
    /// Any of these tournaments; empty for any.
    pub tournament_ids: Vec<u32>,
    /// Words each found in a player's or the tournament's name, in any case.
    pub keywords: Vec<String>,
    /// The page of games wanted.
    pub offset: usize,
    pub limit: usize,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DatabaseSearchDto {
    /// The games found.
    pub total: usize,
    pub black_wins: usize,
    pub white_wins: usize,
    pub draws: usize,
    /// The page asked for, newest first.
    pub games: Vec<DatabaseGameRowDto>,
    /// With a position: the moves played next in it, most played first,
    /// in the position's orientation.
    pub next_moves: Vec<DatabaseNextMoveDto>,
    /// With a position: the games found that end in it.
    pub ended: usize,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DatabaseNextMoveDto {
    pub point: PointDto,
    pub games: usize,
    pub black_wins: usize,
    pub white_wins: usize,
    pub draws: usize,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DatabaseGameRowDto {
    /// The game's place in the database, to ask for it.
    pub index: u32,
    /// RenjuNet's id.
    pub id: u32,
    pub black: String,
    pub white: String,
    pub tournament: String,
    pub round: String,
    /// The tournament's start date, or its year.
    pub date: String,
    pub rule: String,
    pub result: GameResult,
    pub moves: usize,
    /// With a position: the move this game played next in it, in the
    /// position's orientation.
    pub next: Option<PointDto>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SuggestionKind {
    Player,
    Event,
}

/// A player or a tournament whose name holds what was typed.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DatabaseSuggestionDto {
    pub kind: SuggestionKind,
    pub id: u32,
    pub name: String,
    /// A player's country (its abbreviation), or a tournament's year.
    pub detail: String,
    pub games: usize,
}

/// One game, its moves ready for the board.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DatabaseGameDto {
    /// Its row, with `next` in the game's own orientation.
    pub row: DatabaseGameRowDto,
    /// What the game is called on screen.
    pub label: String,
    /// Its moves, in the game's own orientation as recorded; up to its
    /// first illegal move, if it has one.
    pub moves: Vec<PointDto>,
    /// Where to show it: the ply of the position asked with, if the game
    /// reaches it in any orientation, else the end.
    pub ply: usize,
    /// The first illegal move's number, when the moves stop before it.
    pub illegal_at: Option<usize>,
    pub opening: String,
    /// RenjuNet's `alt`: the 5th moves offered, or their number.
    pub alt: String,
    /// RenjuNet's `swap`: the swaps of the opening.
    pub swap: String,
    /// The time used, in minutes.
    pub black_time: Option<u16>,
    pub white_time: Option<u16>,
    pub info: String,
}

impl Database {
    /// Reads a RIF file's bytes, gzip-compressed or not.
    pub fn load(bytes: &[u8]) -> Result<Self, String> {
        let xml = rif::decompress(bytes)?;
        let parsed = rif::parse(&String::from_utf8_lossy(&xml))?;
        drop(xml);
        Ok(Self::from_rif(parsed))
    }

    fn from_rif(r: rif::Rif) -> Self {
        let mut players = r
            .players
            .into_iter()
            .map(|(id, p)| {
                let display = format!("{} {}", p.name, p.surname).trim().to_string();
                let mut search = format!("{display}\n{} {}", p.surname, p.name);
                if !p.native_name.is_empty() {
                    search.push('\n');
                    search.push_str(&p.native_name);
                }
                let names = search.to_lowercase();
                if let Some(c) = r.countries.get(&p.country).filter(|c| !c.is_empty()) {
                    search.push('\n');
                    search.push_str(c);
                }
                let search = search.to_lowercase();
                let country = r.countries.get(&p.country).cloned().unwrap_or_default();
                (
                    id,
                    Player {
                        display,
                        search,
                        names,
                        country,
                        games: 0,
                    },
                )
            })
            .collect::<HashMap<_, _>>();
        let mut tournaments = r
            .tournaments
            .into_iter()
            .map(|(id, t)| {
                let search = t.name.to_lowercase();
                (
                    id,
                    Tournament {
                        name: t.name,
                        search,
                        year: t.year,
                        start: t.start,
                        games: 0,
                    },
                )
            })
            .collect::<HashMap<_, _>>();
        let games: Vec<GameEntry> = r
            .games
            .into_iter()
            .map(|g| GameEntry {
                id: g.id,
                tournament: g.tournament,
                round: g.round,
                rule: g.rule,
                black: g.black,
                white: g.white,
                result: g.result,
                opening: g.opening,
                alt: g.alt,
                swap: g.swap,
                btime: g.btime,
                wtime: g.wtime,
                info: g.info,
                moves_start: g.moves_start,
                moves_len: g.moves_len,
            })
            .collect();
        for g in &games {
            for id in [g.black, g.white] {
                if let Some(p) = players.get_mut(&id) {
                    p.games += 1;
                }
            }
            if let Some(t) = tournaments.get_mut(&g.tournament) {
                t.games += 1;
            }
        }
        let mut order: Vec<u32> = (0..games.len() as u32).collect();
        order.sort_by(|&a, &b| {
            let (ga, gb) = (&games[a as usize], &games[b as usize]);
            let date = |g: &GameEntry| {
                tournaments
                    .get(&g.tournament)
                    .map(|t: &Tournament| (t.year, t.start.as_str()))
                    .unwrap_or((0, ""))
            };
            date(gb).cmp(&date(ga)).then(gb.id.cmp(&ga.id))
        });
        let mut rank = vec![0; games.len()];
        for (i, &g) in order.iter().enumerate() {
            rank[g as usize] = i as u32;
        }
        let moves = r.moves;
        let index = PositionIndex::build(games.iter().map(|g| {
            &moves[g.moves_start as usize..g.moves_start as usize + g.moves_len as usize]
        }));
        let rules = r
            .rules
            .into_iter()
            .map(|r| Rule {
                id: r.id,
                name: r.name,
                category: r.category,
            })
            .collect();
        Self {
            date: r.date,
            players,
            tournaments,
            rules,
            openings: r.openings,
            games,
            moves,
            order,
            rank,
            index,
            truncated: r.truncated,
            skipped: r.skipped,
        }
    }

    pub fn info(&self) -> DatabaseInfoDto {
        let mut counts: HashMap<u32, usize> = HashMap::new();
        for g in &self.games {
            *counts.entry(g.rule).or_default() += 1;
        }
        let mut years: Vec<u16> = self
            .tournaments
            .values()
            .filter(|t| t.games > 0 && t.year > 0)
            .map(|t| t.year)
            .collect();
        years.sort_unstable();
        years.dedup();
        DatabaseInfoDto {
            date: self.date.clone(),
            games: self.games.len(),
            players: self.players.len(),
            tournaments: self.tournaments.len(),
            positions: self.index.len(),
            truncated: self.truncated,
            skipped: self.skipped,
            rules: self
                .rules
                .iter()
                .map(|r| DatabaseRuleDto {
                    id: r.id,
                    name: r.name.clone(),
                    category: r.category,
                    games: counts.get(&r.id).copied().unwrap_or(0),
                })
                .collect(),
            years,
        }
    }

    /// Up to `limit` players and up to `limit` tournaments whose names
    /// hold `text`: the players, those whose names start with it first,
    /// then those with a word that does, each most played first; then the
    /// tournaments, newest first.
    pub fn suggest(&self, text: &str, limit: usize) -> Vec<DatabaseSuggestionDto> {
        let text = text.trim().to_lowercase();
        if text.is_empty() {
            return vec![];
        }
        let mut players: Vec<(u8, u32, &Player)> = self
            .players
            .iter()
            .filter(|(_, p)| p.games > 0)
            .filter_map(|(&id, p)| Some((match_rank(&p.names, &text)?, id, p)))
            .collect();
        players.sort_by(|(ra, ia, a), (rb, ib, b)| {
            ra.cmp(rb)
                .then(b.games.cmp(&a.games))
                .then(a.display.cmp(&b.display))
                .then(ia.cmp(ib))
        });
        let mut tournaments: Vec<(u32, &Tournament)> = self
            .tournaments
            .iter()
            .filter(|(_, t)| t.games > 0 && t.search.contains(&text))
            .map(|(&id, t)| (id, t))
            .collect();
        tournaments.sort_by(|(ia, a), (ib, b)| {
            (b.year, &b.start)
                .cmp(&(a.year, &a.start))
                .then(a.name.cmp(&b.name))
                .then(ia.cmp(ib))
        });
        let players = players
            .into_iter()
            .take(limit)
            .map(|(_, id, p)| DatabaseSuggestionDto {
                kind: SuggestionKind::Player,
                id,
                name: p.display.clone(),
                detail: p.country.clone(),
                games: p.games,
            });
        let tournaments =
            tournaments
                .into_iter()
                .take(limit)
                .map(|(id, t)| DatabaseSuggestionDto {
                    kind: SuggestionKind::Event,
                    id,
                    name: t.name.clone(),
                    detail: if !t.start.is_empty() {
                        t.start.clone()
                    } else if t.year > 0 {
                        t.year.to_string()
                    } else {
                        String::new()
                    },
                    games: t.games,
                });
        players.chain(tournaments).collect()
    }

    fn game_moves(&self, g: &GameEntry) -> &[u8] {
        let start = g.moves_start as usize;
        &self.moves[start..start + g.moves_len as usize]
    }

    pub fn search(&self, q: &DatabaseQueryDto) -> Result<DatabaseSearchDto, String> {
        let filter = Filter::new(self, q);
        let target = q.position.as_deref().map(position_hashes).transpose()?;
        // The games found, newest first, each with the symmetry that takes
        // it to the position asked for.
        let found: Vec<(u32, usize)> = match &target {
            Some(t) if t.stones > 0 => {
                let mut hits: Vec<(u32, usize)> = self
                    .index
                    .candidates(t.canonical())
                    .filter(|&g| filter.matches(&self.games[g as usize]))
                    .filter_map(|g| {
                        let moves = self.game_moves(&self.games[g as usize]);
                        position::orientation(moves, t).map(|s| (g, s))
                    })
                    .collect();
                hits.sort_by_key(|&(g, _)| self.rank[g as usize]);
                // Two of a game's positions may share the index's key.
                hits.dedup_by_key(|&mut (g, _)| g);
                hits
            }
            _ => self
                .order
                .iter()
                .filter(|&&g| filter.matches(&self.games[g as usize]))
                .map(|&g| (g, 0))
                .collect(),
        };
        let stones = target.map_or(0, |t| t.stones);
        // A next move stands with the moves the position's own symmetries
        // make the same.
        let symmetries = position::stabilizer(&position_codes(q.position.as_deref()));
        let next_of = |g: u32, s: usize| -> Option<u8> {
            let moves = self.game_moves(&self.games[g as usize]);
            moves.get(stones).map(|&m| {
                let m = position::transform(s, m);
                position::representative(&symmetries, m, stones % 2 == 0).1
            })
        };

        let mut out = DatabaseSearchDto {
            total: found.len(),
            black_wins: 0,
            white_wins: 0,
            draws: 0,
            games: vec![],
            next_moves: vec![],
            ended: 0,
        };
        let mut next: HashMap<u8, DatabaseNextMoveDto> = HashMap::new();
        for &(g, s) in &found {
            let result = self.games[g as usize].result;
            tally(
                result,
                &mut out.black_wins,
                &mut out.white_wins,
                &mut out.draws,
            );
            if target.is_none() {
                continue;
            }
            match next_of(g, s) {
                None => out.ended += 1,
                Some(m) => {
                    let e = next.entry(m).or_insert_with(|| DatabaseNextMoveDto {
                        point: code_point(m).into(),
                        games: 0,
                        black_wins: 0,
                        white_wins: 0,
                        draws: 0,
                    });
                    e.games += 1;
                    tally(result, &mut e.black_wins, &mut e.white_wins, &mut e.draws);
                }
            }
        }
        out.next_moves = next.into_values().collect();
        out.next_moves.sort_by(|a, b| {
            b.games
                .cmp(&a.games)
                .then((a.point.x, a.point.y).cmp(&(b.point.x, b.point.y)))
        });
        let limit = if q.limit == 0 { 100 } else { q.limit };
        out.games = found
            .iter()
            .skip(q.offset)
            .take(limit)
            .map(|&(g, s)| {
                let mut row = self.row(g);
                if target.is_some() {
                    row.next = next_of(g, s).map(|m| code_point(m).into());
                }
                row
            })
            .collect();
        Ok(out)
    }

    fn row(&self, index: u32) -> DatabaseGameRowDto {
        let g = &self.games[index as usize];
        let t = self.tournaments.get(&g.tournament);
        let date = match t {
            Some(t) if !t.start.is_empty() => t.start.clone(),
            Some(t) if t.year > 0 => t.year.to_string(),
            _ => String::new(),
        };
        DatabaseGameRowDto {
            index,
            id: g.id,
            black: self.player_name(g.black),
            white: self.player_name(g.white),
            tournament: t.map(|t| t.name.clone()).unwrap_or_default(),
            round: g.round.clone(),
            date,
            rule: self
                .rules
                .iter()
                .find(|r| r.id == g.rule)
                .map(|r| r.name.clone())
                .unwrap_or_default(),
            result: g.result,
            moves: g.moves_len as usize,
            next: None,
        }
    }

    fn player_name(&self, id: u32) -> String {
        self.players
            .get(&id)
            .map(|p| p.display.clone())
            .unwrap_or_else(|| format!("#{id}"))
    }

    /// The game at `index`, in its own orientation as recorded; shown at
    /// the ply of `position` if it reaches that position.
    pub fn game(
        &self,
        index: u32,
        position: Option<&[PointDto]>,
    ) -> Result<DatabaseGameDto, String> {
        let g = self
            .games
            .get(index as usize)
            .ok_or_else(|| format!("no game {index} in the database"))?;
        let moves = self.game_moves(g);
        let target = position.map(position_hashes).transpose()?;
        let reached = target
            .as_ref()
            .filter(|t| position::orientation(moves, t).is_some());
        let ply = reached.map_or(moves.len(), |t| t.stones);
        let points: Vec<Point> = moves.iter().map(|&m| code_point(m)).collect();
        // Up to the first move the rules refuse: Black's forbidden moves in
        // a game of Gomoku's rules, or a move after a five.
        let mut game = Game::new();
        let mut illegal_at = None;
        for (i, &p) in points.iter().enumerate() {
            if game.is_over() || !game.is_legal(p) {
                illegal_at = Some(i + 1);
                break;
            }
            game.play(p);
        }
        let legal = illegal_at.map_or(points.len(), |i| i - 1);
        let mut row = self.row(index);
        row.next = points
            .get(ply)
            .filter(|_| reached.is_some())
            .map(|&p| p.into());
        let label = format!(
            "{} vs {}, {}{}",
            row.black,
            row.white,
            row.tournament,
            if row.round.is_empty() {
                String::new()
            } else {
                format!(" ({})", row.round)
            }
        );
        Ok(DatabaseGameDto {
            label,
            moves: points[..legal].iter().map(|&p| p.into()).collect(),
            ply: ply.min(legal),
            illegal_at,
            opening: self.openings.get(&g.opening).cloned().unwrap_or_default(),
            alt: g.alt.clone(),
            swap: g.swap.clone(),
            black_time: g.btime,
            white_time: g.wtime,
            info: g.info.clone(),
            row,
        })
    }
}

fn tally(r: GameResult, black: &mut usize, white: &mut usize, draws: &mut usize) {
    match r {
        GameResult::Black => *black += 1,
        GameResult::White => *white += 1,
        GameResult::Draw => *draws += 1,
        GameResult::Unknown => {}
    }
}

/// The hashes of the position after `moves`, which must be a position.
fn position_hashes(moves: &[PointDto]) -> Result<Hashes, String> {
    let mut played = [false; POINTS];
    let mut h = Hashes::default();
    for m in moves {
        if m.x >= SIZE || m.y >= SIZE {
            return Err(format!("{} is off the board", m.notation()));
        }
        let c = point_code(m.to_point());
        if std::mem::replace(&mut played[c as usize], true) {
            return Err(format!("{} is played twice", m.notation()));
        }
        h.play(c);
    }
    Ok(h)
}

/// The point codes of `moves`, a position checked by [`position_hashes`].
fn position_codes(moves: Option<&[PointDto]>) -> Vec<u8> {
    moves
        .unwrap_or_default()
        .iter()
        .map(|m| point_code(m.to_point()))
        .collect()
}

/// How well `text` is found in `search`, a name's lines lowercased: 0 at
/// the start of a line, 1 at the start of a word, 2 elsewhere; `None` if
/// not at all.
fn match_rank(search: &str, text: &str) -> Option<u8> {
    let mut best = None;
    for (i, _) in search.match_indices(text) {
        let before = search[..i].chars().next_back();
        let rank = match before {
            None | Some('\n') => 0,
            Some(c) if !c.is_alphanumeric() => 1,
            _ => 2,
        };
        best = Some(best.map_or(rank, |b: u8| b.min(rank)));
        if rank == 0 {
            break;
        }
    }
    best
}

/// A query's conditions on a game's players, tournament, rule and
/// result, with the players and tournaments that match worked out once.
struct Filter<'a> {
    q: &'a DatabaseQueryDto,
    black: Option<Vec<bool>>,
    white: Option<Vec<bool>>,
    tournaments: Option<HashMap<u32, bool>>,
    /// For each keyword: the players and the tournaments it is found in.
    keywords: Vec<(Vec<bool>, HashMap<u32, bool>)>,
    year: Option<(u16, u16)>,
    db: &'a Database,
}

impl<'a> Filter<'a> {
    fn new(db: &'a Database, q: &'a DatabaseQueryDto) -> Self {
        let max_id = db.players.keys().max().copied().unwrap_or(0) as usize;
        let players = |text: &str| {
            let text = text.trim().to_lowercase();
            (!text.is_empty()).then(|| {
                let mut ids = vec![false; max_id + 1];
                for (&id, p) in &db.players {
                    ids[id as usize] = p.search.contains(&text);
                }
                ids
            })
        };
        let tournament = q.tournament.trim().to_lowercase();
        let tournaments = (!tournament.is_empty()).then(|| {
            db.tournaments
                .iter()
                .map(|(&id, t)| (id, t.search.contains(&tournament)))
                .collect()
        });
        let keywords = q
            .keywords
            .iter()
            .map(|k| k.trim().to_lowercase())
            .filter(|k| !k.is_empty())
            .map(|k| {
                let mut ids = vec![false; max_id + 1];
                for (&id, p) in &db.players {
                    ids[id as usize] = p.search.contains(&k);
                }
                let ts = db
                    .tournaments
                    .iter()
                    .map(|(&id, t)| (id, t.search.contains(&k)))
                    .collect();
                (ids, ts)
            })
            .collect();
        let year = (q.year_from.is_some() || q.year_to.is_some())
            .then(|| (q.year_from.unwrap_or(0), q.year_to.unwrap_or(u16::MAX)));
        Self {
            q,
            black: players(&q.black),
            white: players(&q.white),
            tournaments,
            keywords,
            year,
            db,
        }
    }

    fn matches(&self, g: &GameEntry) -> bool {
        let is = |set: &Option<Vec<bool>>, id: u32| {
            set.as_ref()
                .is_none_or(|s| s.get(id as usize).copied().unwrap_or(false))
        };
        let players = if self.q.ignore_colors {
            (is(&self.black, g.black) && is(&self.white, g.white))
                || (is(&self.black, g.white) && is(&self.white, g.black))
        } else {
            is(&self.black, g.black) && is(&self.white, g.white)
        };
        if !players {
            return false;
        }
        let q = self.q;
        if !q
            .player_ids
            .iter()
            .all(|&id| g.black == id || g.white == id)
            || !q.black_ids.iter().all(|&id| g.black == id)
            || !q.white_ids.iter().all(|&id| g.white == id)
        {
            return false;
        }
        if !q.tournament_ids.is_empty() && !q.tournament_ids.contains(&g.tournament) {
            return false;
        }
        let found = |(ps, ts): &(Vec<bool>, HashMap<u32, bool>)| {
            let player = |id: u32| ps.get(id as usize).copied().unwrap_or(false);
            player(g.black) || player(g.white) || ts.get(&g.tournament).copied().unwrap_or(false)
        };
        if !self.keywords.iter().all(found) {
            return false;
        }
        if !self.q.rules.is_empty() && !self.q.rules.contains(&g.rule) {
            return false;
        }
        if self.q.result.is_some_and(|r| r != g.result) {
            return false;
        }
        if !self.q.results.is_empty() && !self.q.results.contains(&g.result) {
            return false;
        }
        if let Some(ts) = &self.tournaments
            && !ts.get(&g.tournament).copied().unwrap_or(false)
        {
            return false;
        }
        if let Some((from, to)) = self.year {
            let year = self.db.tournaments.get(&g.tournament).map_or(0, |t| t.year);
            if year < from || year > to {
                return false;
            }
        }
        true
    }
}

#[cfg(test)]
mod tests;
