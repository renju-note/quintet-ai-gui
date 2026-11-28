//! An external piskvork engine (Rapfi, say), asked for a move like our own.
//!
//! The child process is kept alive between searches; each search sends the
//! whole position (`BOARD ... DONE`) and reads lines until the move comes.
//! What the engine prints while it thinks is turned into progress, so that
//! its thinking can be shown next to ours:
//!
//! - Rapfi's `MESSAGE Depth d-s | Eval v | Time t | pv...` lines, one per
//!   completed depth, become [`Progress::Iteration`] (Rapfi's move labels
//!   number the rows from the top, as piskvork's `x,y`, our engine's from
//!   the bottom; the nodes are the last detail block's `TOTALNODES`), and
//!   the last of them gives the value it settled on. With [`External::set_multipv`] above 1 it is
//!   asked for that many principal variations (`YXNBEST`), as our engine's
//!   `multipv`, and its detail blocks (`INFO show_detail 2`: `INFO PV k`
//!   ... `INFO PV DONE`, one per variation) become [`Progress::RootMove`],
//!   their node split unknown (all zero).
//! - The root report of a KataGomo build that prints one (`MESSAGE KG MOVE
//!   ...` lines, then `MESSAGE KG ROOT ...`, every half second) becomes a
//!   [`Progress::RootMove`] per searched move (visits as nodes, all of them
//!   the tree's, its winrate as a value) and a [`Progress::Iteration`] for the most visited.
//!
//! A stop sends `STOP` (Rapfi and engines like it answer with their move;
//! a plain piskvork engine ignores it and is waited for).
//!
//! An engine that answers `QAI HELLO` (ours, the bundled sidecar) speaks
//! the `QAI` extension instead (`quintet_ai_protocol::qai`): it is given
//! every parameter it offers and the node cap before each search, and its
//! `MESSAGE QAI` lines are its root analysis, root moves, iterations and
//! result as they are.

use crate::process::{EngineProcess, NoLine};
use quintet::board::{Board, Player, Point, Points};
use quintet_ai_app_core::{
    EngineParamDto, NodeSplitDto, ParamOverrides, PointDto, RootAnalysisDto, RootMoveDto,
    SearchResultDto,
};
use quintet_ai_protocol::qai::{self, Hello, QaiMessage};
use quintet_ai_protocol::value::{self, Value, mate_in, mated_in};
use quintet_ai_protocol::{BOARD_SIZE, Coord, board_lines};
use std::time::{Duration, Instant};

/// What an engine reports while it searches.
#[derive(Debug, Clone, PartialEq)]
pub enum Event {
    /// What the root found before the tree search (`QAI` engines).
    Root(RootAnalysisDto, u64),
    /// One root move's latest value (Rapfi, KataGomo).
    RootMove(RootMoveDto),
    /// Every root move so far (`QAI` engines).
    RootMoves(Vec<RootMoveDto>),
    /// A completed iteration, with the engine's elapsed time when it says.
    Iteration(SearchResultDto, Option<u64>),
}

/// The limits and parameters of one search.
pub struct Request<'a> {
    pub board: &'a Board,
    pub turn: Player,
    /// `None`: no time limit (a day for engines that need one).
    pub time: Option<Duration>,
    /// 0: no cap. Only `QAI` engines take it.
    pub max_nodes: u64,
    /// The changed parameters; only `QAI` engines take them.
    pub params: &'a ParamOverrides,
}

pub struct External {
    process: EngineProcess,
    /// Rapfi answers `ABOUT` with `name="Rapfi"`; only it knows `YXNBEST`.
    rapfi: bool,
    multipv: u32,
    /// The engine's answer to `QAI HELLO`, when it speaks the extension.
    pub hello: Option<Hello>,
}

impl External {
    /// Spawns `command` and sends `START 15`, waiting up to 30 s for its `OK`
    /// (KataGomo on CoreML compiles its network on its first start: about
    /// 8 s on an M1).
    pub fn connect(command: &str) -> Result<Self, String> {
        let mut process = EngineProcess::spawn(command).map_err(|e| format!("{command}: {e}"))?;
        process.send("START 15")?;
        process.wait_ok(Duration::from_secs(30))?;
        process.send("INFO rule 4")?;
        process.send("INFO max_memory 0")?;
        process.send("INFO game_type 1")?;
        // Rapfi's root moves (an INFO other engines skip).
        process.send("INFO show_detail 2")?;
        let hello = say_hello(&mut process)?;
        let rapfi = hello.is_none() && is_rapfi(&mut process);
        Ok(Self {
            process,
            rapfi,
            multipv: 0,
            hello,
        })
    }

    /// The number of root moves to search exactly, as our engine's
    /// `multipv` (0 or 1: the best alone). Only Rapfi takes it.
    pub fn set_multipv(&mut self, multipv: u32) {
        self.multipv = multipv;
    }

    /// Asks for a move in the position, reporting the engine's thinking as
    /// it comes.
    pub fn search(
        &mut self,
        request: &Request<'_>,
        stop: &dyn Fn() -> bool,
        progress: &mut dyn FnMut(Event),
    ) -> Result<SearchResultDto, String> {
        self.process.wait_until_ready();
        let time = request.time;
        match &self.hello {
            Some(hello) => {
                let params = hello.params.clone();
                self.send_qai_position(request, &params)?
            }
            None => self.send_position(request.board, request.turn, time)?,
        }
        let deadline = Instant::now() + time.unwrap_or(DAY) + Duration::from_secs(60);
        let mut reader = Reader {
            rapfi: self.rapfi,
            detail_moves: self.rapfi && self.multipv > 1,
            ..Reader::default()
        };
        let mut stopped = false;
        loop {
            if !stopped && stop() {
                stopped = true;
                self.process.send("STOP")?;
            }
            match self.process.read_line(Duration::from_millis(50)) {
                Ok(line) => {
                    let mut pass = |p: Progress<'_>| {
                        if let Some(e) = p.event() {
                            progress(e)
                        }
                    };
                    if let Some(result) = reader.line(&line, &mut pass) {
                        return result.map_err(|msg| format!("{}: {msg}", self.name()));
                    }
                }
                Err(NoLine::Timeout) => {
                    if Instant::now() > deadline {
                        return Err(format!("{}: no move in time", self.name()));
                    }
                }
                Err(NoLine::Died) => return Err(format!("{}: died", self.name())),
            }
        }
    }

    pub fn name(&self) -> &str {
        &self.process.name
    }

    /// For a `QAI` engine: every parameter it offers (the changed ones and
    /// the defaults), the clock as the extension reads it, then the
    /// position, always as `BOARD`.
    fn send_qai_position(
        &mut self,
        request: &Request<'_>,
        offered: &[EngineParamDto],
    ) -> Result<(), String> {
        let p = &mut self.process;
        for param in offered {
            let value = request
                .params
                .get(&param.name)
                .copied()
                .unwrap_or(param.default_value);
            p.send(&qai::param_info(&param.name, value))?;
        }
        let turn_ms = request.time.map_or(0, |t| t.as_millis().max(1));
        p.send(&format!("INFO timeout_turn {turn_ms}"))?;
        p.send(&format!("INFO max_node {}", request.max_nodes))?;
        p.send("BOARD")?;
        for line in board_lines(request.board, request.turn) {
            p.send(&line)?;
        }
        p.send("DONE")
    }

    /// The clock, then the position: `BEGIN` on an empty board, else
    /// `BOARD`; for Rapfi with `multipv` above 1, `YXBOARD` and `YXNBEST`.
    fn send_position(
        &mut self,
        board: &Board,
        turn: Player,
        time: Option<Duration>,
    ) -> Result<(), String> {
        let time = time.unwrap_or(DAY);
        let p = &mut self.process;
        p.send(&format!("INFO timeout_turn {}", time.as_millis()))?;
        p.send(&format!("INFO timeout_match {}", DAY.as_millis()))?;
        p.send(&format!("INFO time_left {}", DAY.as_millis()))?;
        let nbest = self.rapfi && self.multipv > 1;
        if board.empty_points().count() == 225 && !nbest {
            return p.send("BEGIN");
        }
        p.send(if nbest { "YXBOARD" } else { "BOARD" })?;
        for line in board_lines(board, turn) {
            p.send(&line)?;
        }
        p.send("DONE")?;
        if nbest {
            p.send(&format!("YXNBEST {}", self.multipv))?;
        }
        Ok(())
    }
}

const DAY: Duration = Duration::from_secs(24 * 3600);

/// The engine's results as Rapfi's and KataGomo's lines give them, before
/// they become the frontend's types.
#[derive(Debug, Clone, PartialEq)]
struct SearchResult {
    best: Option<Point>,
    pv: Vec<Point>,
    nodes: u64,
    split: NodeSplit,
    depth: u32,
    value: Option<Value>,
}

impl SearchResult {
    fn to_dto(&self) -> SearchResultDto {
        SearchResultDto {
            best: self.best.map(PointDto::from),
            pv: self.pv.iter().copied().map(PointDto::from).collect(),
            nodes: self.nodes,
            split: self.split,
            depth: self.depth,
            value: self.value,
            win_rate: self.value.map(value::win_rate),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
struct RootMove {
    point: Point,
    depth: u32,
    value: Value,
    upper_bound: bool,
    nodes: u64,
    split: NodeSplit,
}

impl RootMove {
    fn to_dto(self) -> RootMoveDto {
        RootMoveDto {
            point: self.point.into(),
            depth: self.depth,
            value: self.value,
            win_rate: value::win_rate(self.value),
            upper_bound: self.upper_bound,
            nodes: self.nodes,
            split: self.split,
        }
    }
}

type NodeSplit = NodeSplitDto;

/// What a reader passes on as the lines come.
enum Progress<'a> {
    RootMove(&'a RootMove),
    Iteration(&'a SearchResult),
    Qai(QaiMessage),
}

impl Progress<'_> {
    fn event(self) -> Option<Event> {
        Some(match self {
            Progress::RootMove(m) => Event::RootMove(m.to_dto()),
            Progress::Iteration(r) => Event::Iteration(r.to_dto(), None),
            Progress::Qai(QaiMessage::Root {
                analysis,
                elapsed_ms,
            }) => Event::Root(analysis, elapsed_ms),
            Progress::Qai(QaiMessage::RootMoves { moves }) => Event::RootMoves(moves),
            Progress::Qai(QaiMessage::Iteration { result, elapsed_ms }) => {
                Event::Iteration(result, Some(elapsed_ms))
            }
            Progress::Qai(_) => return None,
        })
    }
}

/// Sends `QAI HELLO`, then `ABOUT`: an engine that speaks the extension
/// answers the first; any other answers `ABOUT` (and perhaps `UNKNOWN`
/// first) without it.
fn say_hello(process: &mut EngineProcess) -> Result<Option<Hello>, String> {
    process.send(qai::HELLO)?;
    process.send("ABOUT")?;
    let deadline = Instant::now() + Duration::from_secs(5);
    while Instant::now() < deadline {
        match process.read_line(Duration::from_millis(100)) {
            Ok(line) => match QaiMessage::parse(&line) {
                Some(Ok(QaiMessage::Hello(hello))) => {
                    if hello.protocol != qai::VERSION {
                        return Err(format!(
                            "{} speaks version {} of the QAI extension, this GUI {}",
                            hello.name,
                            hello.protocol,
                            qai::VERSION
                        ));
                    }
                    // Its answer to ABOUT follows.
                    let _ = process.read_line(Duration::from_secs(1));
                    return Ok(Some(hello));
                }
                Some(_) => {}
                None if line.contains("name=") => return Ok(None),
                None => {}
            },
            Err(NoLine::Timeout) => {}
            Err(NoLine::Died) => return Err(format!("{} died", process.name)),
        }
    }
    Ok(None)
}

/// What one search's lines have said so far.
#[derive(Default)]
struct Reader {
    /// Whether the engine is Rapfi, whose depth lines number the rows from
    /// the top (ours, from the bottom).
    rapfi: bool,
    /// Whether Rapfi's detail blocks become root moves: only when it reads
    /// several PVs. With one, each depth's block is the best move alone,
    /// and moves that were best at shallower depths would stay behind with
    /// their old values.
    detail_moves: bool,
    /// The last iteration: the result unless the move says otherwise.
    last: Option<SearchResult>,
    /// Rapfi's closing node counts.
    counts: Option<RapfiNodes>,
    /// Rapfi's detail block being read: `INFO key value` lines.
    detail: Vec<(String, String)>,
    /// The search's nodes so far, from the last detail block's
    /// `TOTALNODES`: Rapfi's depth lines do not say.
    total_nodes: u64,
    /// KataGomo's root report being read.
    kg_moves: Vec<(RootMove, Vec<Point>)>,
    /// A `QAI` engine's result, printed just before its move.
    qai_result: Option<SearchResultDto>,
}

impl Reader {
    /// Takes one line: the result once the move (or an error) comes.
    fn line(
        &mut self,
        line: &str,
        progress: &mut dyn FnMut(Progress<'_>),
    ) -> Option<Result<SearchResultDto, String>> {
        if let Ok(c) = Coord::parse(line) {
            let best = c.to_point();
            return Some(Ok(match self.qai_result.take() {
                Some(r) if r.best == Some(best.into()) => r,
                _ => self.result(best).to_dto(),
            }));
        }
        if let Some(message) = QaiMessage::parse(line) {
            match message {
                Ok(QaiMessage::Result { result, .. }) => self.qai_result = Some(result),
                Ok(m) => progress(Progress::Qai(m)),
                Err(e) => return Some(Err(e)),
            }
            return None;
        }
        if let Some(msg) = line.strip_prefix("ERROR") {
            return Some(Err(msg.trim().to_string()));
        }
        if let Some(c) = parse_node_line(line) {
            self.counts = Some(c);
        }
        if let Some(rest) = line.strip_prefix("INFO ") {
            self.detail_line(rest, progress);
        } else if let Some(msg) = line.strip_prefix("MESSAGE") {
            let msg = msg.trim();
            if let Some(mut r) = parse_depth_line(msg, self.rapfi) {
                r.nodes = self.total_nodes;
                progress(Progress::Iteration(&r));
                self.last = Some(r);
            } else if let Some(kg) = msg.strip_prefix("KG ") {
                self.katagomo_line(kg, progress);
            }
        }
        None
    }

    fn result(&mut self, best: Point) -> SearchResult {
        let mut result = self.last.take().unwrap_or(SearchResult {
            best: None,
            pv: vec![],
            nodes: 0,
            split: Default::default(),
            depth: 0,
            value: None,
        });
        // The engine may play something other than the line it last printed.
        if result.pv.first() != Some(&best) {
            result.pv = vec![best];
        }
        result.best = Some(best);
        if let Some(c) = self.counts {
            (result.nodes, result.split) = c.split();
        }
        result
    }

    /// Rapfi's `INFO PV k`, its fields, then `INFO PV DONE`: one root move.
    fn detail_line(&mut self, rest: &str, progress: &mut dyn FnMut(Progress<'_>)) {
        let (key, value) = rest.split_once(' ').unwrap_or((rest, ""));
        match (key, value.trim()) {
            ("PV", "DONE") => {
                if let Some(m) = rapfi_root_move(&self.detail).filter(|_| self.detail_moves) {
                    progress(Progress::RootMove(&m));
                }
                self.detail.clear();
            }
            ("PV", _) => self.detail.clear(),
            ("TOTALNODES", n) => {
                self.total_nodes = n.parse().unwrap_or(self.total_nodes);
            }
            (key, value) => self.detail.push((key.to_string(), value.to_string())),
        }
    }

    /// KataGomo's `MOVE x,y visits n winrate w prior p pv ...` lines, then
    /// `ROOT visits n winrate w`.
    fn katagomo_line(&mut self, kg: &str, progress: &mut dyn FnMut(Progress<'_>)) {
        if let Some(rest) = kg.strip_prefix("MOVE ") {
            if let Some(m) = parse_kg_move(rest) {
                self.kg_moves.push(m);
            }
            return;
        }
        let Some(rest) = kg.strip_prefix("ROOT ") else {
            return;
        };
        let moves = std::mem::take(&mut self.kg_moves);
        for (m, _) in &moves {
            progress(Progress::RootMove(m));
        }
        let fields = kg_fields(rest);
        let best = moves.iter().max_by_key(|(m, _)| m.nodes);
        let pv = best.map(|(_, pv)| pv.clone()).unwrap_or_default();
        let r = SearchResult {
            best: pv.first().copied(),
            depth: pv.len() as u32,
            pv,
            nodes: fields.visits.unwrap_or(0),
            split: NodeSplit {
                tree: fields.visits.unwrap_or(0),
                ..Default::default()
            },
            value: fields.winrate.map(value::from_win_rate),
        };
        progress(Progress::Iteration(&r));
        self.last = Some(r);
    }
}

/// Sends `ABOUT` and reads its answer (the first line that is not a
/// `MESSAGE`): is it Rapfi?
fn is_rapfi(process: &mut EngineProcess) -> bool {
    if process.send("ABOUT").is_err() {
        return false;
    }
    let deadline = Instant::now() + Duration::from_secs(5);
    while Instant::now() < deadline {
        match process.read_line(Duration::from_millis(100)) {
            Ok(line) if line.starts_with("MESSAGE") => {}
            Ok(line) => return line.contains("name=\"Rapfi\""),
            Err(NoLine::Timeout) => {}
            Err(NoLine::Died) => return false,
        }
    }
    false
}

/// A root move from Rapfi's detail block: its first move, depth, value and
/// nodes (exact: Rapfi prints the block only for a finished PV).
fn rapfi_root_move(detail: &[(String, String)]) -> Option<RootMove> {
    let get = |key: &str| {
        detail
            .iter()
            .find(|(k, _)| k == key)
            .map(|(_, v)| v.as_str())
    };
    let point = Coord::parse(get("BESTLINE")?.split_whitespace().next()?)
        .ok()?
        .to_point();
    Some(RootMove {
        point,
        depth: get("DEPTH").and_then(|d| d.parse().ok()).unwrap_or(0),
        value: rapfi_value(get("EVAL")?.parse().ok()?),
        upper_bound: false,
        nodes: get("NODES").and_then(|n| n.parse().ok()).unwrap_or(0),
        split: Default::default(),
    })
}

/// Rapfi's raw value (its mates are `30000 - plies`, as ours) on our scale.
fn rapfi_value(v: i32) -> Value {
    const RAPFI_MATE: i32 = 30_000;
    const RAPFI_MATE_IN_MAX_PLY: i32 = RAPFI_MATE - 500;
    if v >= RAPFI_MATE_IN_MAX_PLY {
        mate_in((RAPFI_MATE - v) as u32)
    } else if v <= -RAPFI_MATE_IN_MAX_PLY {
        mated_in((RAPFI_MATE + v) as u32)
    } else {
        v.clamp(-value::EVAL_MAX, value::EVAL_MAX)
    }
}

#[derive(Default)]
struct KgFields {
    visits: Option<u64>,
    winrate: Option<f64>,
}

/// `x,y visits n winrate w prior p pv x,y ...`: the move (its visits as
/// nodes, its winrate as a value; the depth is its PV's length) and its PV.
fn parse_kg_move(rest: &str) -> Option<(RootMove, Vec<Point>)> {
    let (first, rest) = rest.split_once(' ')?;
    let point = Coord::parse(first).ok()?.to_point();
    let fields = kg_fields(rest);
    let pv: Vec<Point> = rest
        .split_once(" pv")
        .map(|(_, pv)| {
            pv.split_whitespace()
                .filter_map(|c| Coord::parse(c).ok())
                .map(|c| c.to_point())
                .collect()
        })
        .unwrap_or_default();
    let m = RootMove {
        point,
        depth: pv.len() as u32,
        value: value::from_win_rate(fields.winrate?),
        upper_bound: false,
        nodes: fields.visits?,
        // MCTS visits are tree nodes: there is no quiescence search.
        split: NodeSplit {
            tree: fields.visits?,
            ..Default::default()
        },
    };
    Some((m, pv))
}

/// `visits n winrate w ...`, up to the PV.
fn kg_fields(rest: &str) -> KgFields {
    let words: Vec<&str> = rest.split_whitespace().take_while(|w| *w != "pv").collect();
    let mut f = KgFields::default();
    for pair in words.chunks(2) {
        match pair {
            ["visits", n] => f.visits = n.parse().ok(),
            ["winrate", w] => f.winrate = w.parse().ok(),
            _ => {}
        }
    }
    f
}

/// Rapfi's `Depth 7-6 | Eval -139 | Time 2ms | H10 G12 G9`, its rows
/// numbered from the top when `rows_from_top` (Rapfi's own lines; ours,
/// `piskvork::search_line`, are in quintet's notation).
fn parse_depth_line(msg: &str, rows_from_top: bool) -> Option<SearchResult> {
    let msg = msg.strip_prefix("[Pondering] ").unwrap_or(msg);
    let mut fields = msg.split('|').map(str::trim);
    let depth = fields
        .next()?
        .strip_prefix("Depth ")?
        .split('-')
        .next()?
        .parse::<u32>()
        .ok()?;
    let value = parse_value(fields.next()?.strip_prefix("Eval ")?)?;
    let _time = fields.next()?;
    let pv: Vec<Point> = fields
        .next()
        .map(|s| s.split_whitespace().collect::<Vec<_>>().join(","))
        .filter(|s| !s.is_empty())
        .and_then(|s| s.parse::<Points>().ok())
        .map(|p| {
            p.0.into_iter()
                .map(|p| match rows_from_top {
                    true => Point(p.0, BOARD_SIZE - 1 - p.1),
                    false => p,
                })
                .collect()
        })
        .unwrap_or_default();
    Some(SearchResult {
        best: pv.first().copied(),
        pv,
        nodes: 0,
        split: Default::default(),
        depth,
        value: Some(value),
    })
}

/// The exact node counts of the closing line of a Rapfi build that prints
/// them.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct RapfiNodes {
    /// All nodes, as Rapfi counts them: a leaf twice, once in `search`
    /// and once in the quiescence search.
    nodes: u64,
    /// Of `nodes`, the VCF quiescence search's (`vcfsearch`, `vcfdefend`),
    /// the tree's leaves included.
    qnodes: u64,
    /// Of `nodes`, `search`'s nodes at depth 0 or below, which go on into
    /// the quiescence search: the leaves `qnodes` counts again. `None`
    /// from a build of the patch before it counted them.
    leaves: Option<u64>,
}

impl RapfiNodes {
    /// The nodes and their split as we count them: each leaf once, in the
    /// quiescence search, so that `tree` is the inner nodes alone.
    /// Without the leaves, `tree` still holds them, as Rapfi counts.
    fn split(self) -> (u64, NodeSplit) {
        let leaves = self.leaves.unwrap_or(0);
        let nodes = self.nodes.saturating_sub(leaves);
        let split = NodeSplit {
            tree: nodes.saturating_sub(self.qnodes),
            quiescence: self.qnodes,
            mate: 0,
            leaves,
        };
        (nodes, split)
    }
}

/// [`RapfiNodes`] from the closing line:
/// `... | Nodes 200051 | QNodes 67982 | Leaves 41003 | ...`.
fn parse_node_line(line: &str) -> Option<RapfiNodes> {
    let field = |key: &str| {
        line.split('|')
            .find_map(|f| f.trim().strip_prefix(key))
            .and_then(|n| n.trim().parse::<u64>().ok())
    };
    Some(RapfiNodes {
        nodes: field("Nodes ")?,
        qnodes: field("QNodes ")?,
        leaves: field("Leaves "),
    })
}

/// Rapfi's value text: an integer, or `+M5` / `-M4` for mates in plies,
/// mapped onto our mate scale.
fn parse_value(s: &str) -> Option<Value> {
    if let Some(n) = s.strip_prefix("+M") {
        return n.parse::<u32>().ok().map(mate_in);
    }
    if let Some(n) = s.strip_prefix("-M") {
        return n.parse::<u32>().ok().map(mated_in);
    }
    s.parse::<Value>()
        .ok()
        .map(|v| v.clamp(-value::EVAL_MAX, value::EVAL_MAX))
}

#[cfg(test)]
mod tests {
    #[test]
    fn rapfi_node_counts() {
        let old = "MESSAGE Speed 769K | Depth 20-27 | Eval 2162 | Node 200K | Nodes 200051 | QNodes 67982 | Time 260ms";
        let c = super::parse_node_line(old).unwrap();
        assert_eq!((c.nodes, c.qnodes, c.leaves), (200051, 67982, None));
        assert_eq!(c.split().0, 200051);
        let line = "MESSAGE Speed 769K | Depth 20-27 | Eval 2162 | Node 200K | Nodes 200051 | QNodes 67982 | Leaves 41003 | Time 260ms";
        let (nodes, split) = super::parse_node_line(line).unwrap().split();
        assert_eq!(nodes, 200051 - 41003);
        assert_eq!(split.tree, 200051 - 41003 - 67982);
        assert_eq!((split.quiescence, split.leaves), (67982, 41003));
        assert_eq!(super::parse_node_line("MESSAGE Depth 7-6 | Eval 1"), None);
    }

    use super::*;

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

    #[test]
    fn parses_rapfi_depth_lines() {
        let line = "Depth 7-6 | Eval -139 | Time 2ms | H10 G12 G9 J12 I12";
        let r = parse_depth_line(line, true).unwrap();
        assert_eq!(r.depth, 7);
        assert_eq!(r.value, Some(-139));
        assert_eq!(r.best, Some("H6".parse().unwrap()));
        assert_eq!(r.pv.len(), 5);
        let ours = parse_depth_line(line, false).unwrap();
        assert_eq!(ours.best, Some("H10".parse().unwrap()));

        let r =
            parse_depth_line("[Pondering] Depth 12-20 | Eval +M5 | Time 1.2s | H8", true).unwrap();
        assert_eq!(r.value, Some(mate_in(5)));
        assert!(parse_depth_line("Speed 455K | Depth 7-6 | Eval -139", true).is_none());
        assert!(parse_depth_line("OptiTime 352ms | MaxTime 470ms", true).is_none());
    }

    #[test]
    fn rapfi_detail_blocks_are_root_moves_when_it_reads_several() {
        let lines = [
            "INFO PV 0",
            "INFO NUMPV 2",
            "INFO DEPTH 6",
            "INFO NODES 84",
            "INFO TOTALNODES 170",
            "INFO EVAL -57",
            "INFO BESTLINE 6,4 10,8 11,9",
            "INFO PV DONE",
            "INFO PV 1",
            "INFO DEPTH 6",
            "INFO NODES 83",
            "INFO EVAL 29995",
            "INFO BESTLINE 10,8 8,7",
            "INFO PV DONE",
            "MESSAGE Depth 6-13 | Eval -57 | Time 1ms | G5 K9",
            "6,4",
        ];
        let mut reader = Reader {
            rapfi: true,
            detail_moves: true,
            ..Reader::default()
        };
        let (moves, iterations, result) = read(&mut reader, &lines);
        assert_eq!(moves.len(), 2);
        assert_eq!(moves[0].point, Coord::parse("6,4").unwrap().to_point());
        assert_eq!(
            (moves[0].depth, moves[0].value, moves[0].nodes),
            (6, -57, 84)
        );
        assert_eq!(moves[1].value, mate_in(5));
        assert_eq!(iterations.len(), 1);
        let best = Coord::parse("6,4").unwrap().to_point();
        assert_eq!((iterations[0].best, iterations[0].nodes), (Some(best), 170));
        assert_eq!(result.unwrap().value, Some(-57));

        let (moves, _, _) = read(&mut Reader::default(), &lines);
        assert!(moves.is_empty());
    }

    #[test]
    fn katagomo_reports_are_root_moves_and_an_iteration() {
        let lines = [
            "MESSAGE KG MOVE 7,6 visits 91 winrate 0.25 prior 0.38 pv 7,6 9,6 8,5",
            "MESSAGE KG MOVE 8,7 visits 12 winrate 0.5 prior 0.38 pv 8,7",
            "MESSAGE KG ROOT visits 104 winrate 0.27",
            "7,6",
        ];
        let (moves, iterations, result) = read(&mut Reader::default(), &lines);
        assert_eq!(moves.len(), 2);
        assert_eq!((moves[0].nodes, moves[0].depth), (91, 3));
        assert_eq!(moves[0].split.tree, 91);
        assert_eq!(moves[0].value, value::from_win_rate(0.25));
        assert_eq!(moves[1].value, 0);
        let best = Coord::parse("7,6").unwrap().to_point();
        assert_eq!(iterations.len(), 1);
        assert_eq!(
            (
                iterations[0].best,
                iterations[0].nodes,
                iterations[0].pv.len()
            ),
            (Some(best), 104, 3)
        );
        let result = result.unwrap();
        assert_eq!((result.best, result.nodes), (Some(best.into()), 104));
        assert_eq!(result.value, Some(value::from_win_rate(0.27)));
    }

    #[test]
    fn qai_lines_are_passed_on_and_give_the_result() {
        let result = SearchResultDto {
            nodes: 77,
            ..SearchResultDto::bare(Coord::parse("7,7").unwrap().to_point())
        };
        let lines = [
            QaiMessage::RootMoves { moves: vec![] }.line(),
            QaiMessage::Iteration {
                result: result.clone(),
                elapsed_ms: 3,
            }
            .line(),
            QaiMessage::Result {
                result: result.clone(),
                elapsed_ms: 4,
            }
            .line(),
            "7,7".to_string(),
        ];
        let mut reader = Reader::default();
        let mut events = vec![];
        let mut got = None;
        for line in &lines {
            if let Some(r) = reader.line(line, &mut |p| events.extend(p.event())) {
                got = Some(r.unwrap());
            }
        }
        assert_eq!(
            events,
            [
                Event::RootMoves(vec![]),
                Event::Iteration(result.clone(), Some(3))
            ]
        );
        assert_eq!(got, Some(result));
    }

    /// Drives the engine `QUINTET_AI_ENGINE` names (the sidecar), if set:
    /// `QUINTET_AI_ENGINE=$PWD/target/release/quintet-ai cargo test -p quintet-ai-tauri`.
    #[test]
    fn the_sidecar_searches_and_stops() {
        let Ok(command) = std::env::var("QUINTET_AI_ENGINE") else {
            return;
        };
        let mut engine = External::connect(&command).unwrap();
        let hello = engine.hello.clone().expect("the sidecar speaks QAI");
        assert!(hello.params.iter().any(|p| p.name == "multipv"));
        let board: Board = "H8,I9,J10".parse().unwrap();
        let params = ParamOverrides::from([("multipv".to_string(), 225)]);
        let request = Request {
            board: &board,
            turn: Player::White,
            time: None,
            max_nodes: 0,
            params: &params,
        };
        let start = Instant::now();
        let stop = || start.elapsed() > Duration::from_millis(500);
        let mut events = vec![];
        let result = engine
            .search(&request, &stop, &mut |e| events.push(e))
            .unwrap();
        assert!(start.elapsed() < Duration::from_secs(5));
        assert!(result.best.is_some() && result.nodes > 0);
        assert!(matches!(events[0], Event::Root(..)));
        assert!(
            events
                .iter()
                .any(|e| matches!(e, Event::RootMoves(m) if m.len() > 1))
        );
    }

    /// Collects what a reader reports from `lines`, and its result.
    fn read(
        reader: &mut Reader,
        lines: &[&str],
    ) -> (Vec<RootMove>, Vec<SearchResult>, Option<SearchResultDto>) {
        let (mut moves, mut iterations) = (vec![], vec![]);
        let mut result = None;
        for line in lines {
            if let Some(r) = reader.line(line, &mut |p| match p {
                Progress::RootMove(m) => moves.push(*m),
                Progress::Iteration(r) => iterations.push(r.clone()),
                _ => {}
            }) {
                result = Some(r.unwrap());
            }
        }
        (moves, iterations, result)
    }
}
