//! The types the extension's JSON carries, which the GUI's frontend reads
//! as they are (camelCase fields).

use quintet::board::{Player, Point};
use quintet::mate::{End, Mate, Outcome};
use serde::{Deserialize, Serialize};
use std::collections::BTreeMap;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PointDto {
    pub x: u8,
    pub y: u8,
}

impl PointDto {
    pub fn notation(self) -> String {
        self.to_point().to_string()
    }

    pub fn to_point(self) -> Point {
        Point(self.x, self.y)
    }
}

impl From<Point> for PointDto {
    fn from(p: Point) -> Self {
        Self { x: p.0, y: p.1 }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum PlayerDto {
    Black,
    White,
}

impl PlayerDto {
    pub fn to_player(self) -> Player {
        match self {
            PlayerDto::Black => Player::Black,
            PlayerDto::White => Player::White,
        }
    }
}

impl From<Player> for PlayerDto {
    fn from(p: Player) -> Self {
        match p {
            Player::Black => PlayerDto::Black,
            Player::White => PlayerDto::White,
        }
    }
}

/// Nodes by kind of work: the tree's inner nodes, the quiescence search
/// (the tree's leaves included, `leaves` of them), and the mate solvers.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NodeSplitDto {
    pub tree: u64,
    pub quiescence: u64,
    pub mate: u64,
    pub leaves: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum MateKindDto {
    Vcf,
    Vct,
}

/// How a mate's line ends: quintet's [`End`].
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum MateEndDto {
    /// Two fours the defender cannot both block.
    Fours {
        first: PointDto,
        second: PointDto,
    },
    /// The defender (Black) must block on a forbidden point.
    Forbidden {
        point: PointDto,
    },
    Unknown,
}

impl From<&End> for MateEndDto {
    fn from(e: &End) -> Self {
        match *e {
            End::Fours(a, b) => MateEndDto::Fours {
                first: a.into(),
                second: b.into(),
            },
            End::Forbidden(p) => MateEndDto::Forbidden { point: p.into() },
            End::Unknown => MateEndDto::Unknown,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "status", rename_all = "camelCase")]
pub enum MateAnswerDto {
    Found {
        path: Vec<PointDto>,
        end: MateEndDto,
    },
    None,
    Unknown,
}

impl MateAnswerDto {
    pub fn found(mate: &Mate) -> Self {
        MateAnswerDto::Found {
            path: mate.path.iter().copied().map(PointDto::from).collect(),
            end: MateEndDto::from(&mate.end),
        }
    }
}

impl From<&Outcome<Mate>> for MateAnswerDto {
    fn from(o: &Outcome<Mate>) -> Self {
        match o {
            Outcome::Proven(mate) => MateAnswerDto::found(mate),
            Outcome::Disproven => MateAnswerDto::None,
            Outcome::Unknown => MateAnswerDto::Unknown,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RootCandidateDto {
    pub point: PointDto,
    pub score: i32,
}

/// What the root found before the tree search: the side to move's mate,
/// the opponent's (a threat), the defences against it and the candidates.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RootAnalysisDto {
    pub mate: MateAnswerDto,
    pub mate_kind: Option<MateKindDto>,
    pub threat: MateAnswerDto,
    pub threat_kind: Option<MateKindDto>,
    pub defences: Vec<PointDto>,
    pub candidates: Vec<RootCandidateDto>,
    pub nodes: u64,
}

/// The value a root move got in an iteration.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RootMoveDto {
    pub point: PointDto,
    pub depth: u32,
    /// For the side to move ([`crate::value`]).
    pub value: i32,
    pub win_rate: f64,
    /// `value` is only an upper bound.
    pub upper_bound: bool,
    pub nodes: u64,
    pub split: NodeSplitDto,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchResultDto {
    pub best: Option<PointDto>,
    pub pv: Vec<PointDto>,
    pub nodes: u64,
    pub split: NodeSplitDto,
    pub depth: u32,
    pub value: Option<i32>,
    pub win_rate: Option<f64>,
}

impl SearchResultDto {
    /// A move and nothing else known about it.
    pub fn bare(best: Point) -> Self {
        Self {
            best: Some(best.into()),
            pv: vec![best.into()],
            nodes: 0,
            split: NodeSplitDto::default(),
            depth: 0,
            value: None,
            win_rate: None,
        }
    }
}

/// A player's changed parameters, by name; the rest keep their defaults.
pub type ParamOverrides = BTreeMap<String, u64>;

/// A search parameter an engine offers to change.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EngineParamDto {
    pub name: String,
    pub group: String,
    pub summary: String,
    pub default_value: u64,
    pub max: u64,
}

/// A time control with the parameters it changes.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PresetDto {
    pub name: String,
    pub label: String,
    pub summary: String,
    /// Full turn duration in milliseconds; 0 for no time limit.
    pub turn_ms: u64,
    /// Share of the turn the engine's search uses.
    pub fraction: f64,
    /// Maximum node budget for the search; 0 for no cap.
    pub max_nodes: u64,
    /// The search parameters the preset changes from their defaults.
    pub params: ParamOverrides,
}
