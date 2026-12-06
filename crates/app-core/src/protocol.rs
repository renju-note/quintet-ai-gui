//! Wire DTOs exchanged between the React frontend and either the Tauri v2
//! backend (Native) or the Web Workers (Wasm). The engine's own types come
//! from `quintet_ai_protocol`, as the `QAI` extension carries them.

pub use quintet_ai_protocol::dto::*;
use serde::{Deserialize, Serialize};

use crate::game::Outcome;
use crate::mate::MateQueryDto;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum OutcomeDto {
    Win { winner: PlayerDto },
    Draw,
}

impl From<Outcome> for OutcomeDto {
    fn from(o: Outcome) -> Self {
        match o {
            Outcome::Win(p) => OutcomeDto::Win {
                winner: PlayerDto::from(p),
            },
            Outcome::Draw => OutcomeDto::Draw,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoneDto {
    pub point: PointDto,
    pub player: PlayerDto,
    pub move_number: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameSnapshotDto {
    pub stones: Vec<StoneDto>,
    pub moves: Vec<PointDto>,
    pub all_moves: Vec<PointDto>,
    pub ply: usize,
    pub turn: PlayerDto,
    pub last_move: Option<PointDto>,
    pub forbiddens: Vec<PointDto>,
    /// The side to move's only move, blocking the opponent's four
    /// ([`crate::game::Game::four_block`]).
    pub four_block: Option<PointDto>,
    pub outcome: Option<OutcomeDto>,
    pub can_undo: bool,
    pub can_redo: bool,
}

/// Streaming event emitted during a search or a mate query.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum EngineReportDto {
    Failed {
        id: u64,
        error: String,
    },
    Root {
        id: u64,
        analysis: RootAnalysisDto,
        #[serde(rename = "elapsedMs")]
        elapsed_ms: u64,
    },
    RootMoves {
        id: u64,
        moves: Vec<RootMoveDto>,
    },
    Progress {
        id: u64,
        result: SearchResultDto,
        #[serde(rename = "elapsedMs")]
        elapsed_ms: u64,
    },
    Done {
        id: u64,
        result: SearchResultDto,
        #[serde(rename = "elapsedMs")]
        elapsed_ms: u64,
    },
    /// The answer of a direct call of quintet's solver ([`crate::mate`]),
    /// with the query it answers.
    Mate {
        id: u64,
        query: MateQueryDto,
        answer: MateAnswerDto,
        nodes: u64,
        #[serde(rename = "elapsedMs")]
        elapsed_ms: u64,
    },
}
