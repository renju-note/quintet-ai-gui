//! Shared GUI domain logic and wire protocol types for both the Web (Wasm)
//! and Tauri v2 (Desktop / Mobile) frontends. Nothing of an engine is here:
//! engines are reached through the piskvork protocol and its `QAI`
//! extension (`quintet_ai_protocol`).
//!
//! Like quintet, this crate stays `wasm32-unknown-unknown` compatible: no
//! threads, filesystem, or `std::time`.

pub mod database;
pub mod game;
pub mod mate;
pub mod protocol;
pub mod record;

pub use game::Game;
pub use mate::{MateQueryDto, SolveModeDto};
pub use protocol::{
    EngineParamDto, EngineReportDto, GameSnapshotDto, MateAnswerDto, MateEndDto, MateKindDto,
    NodeSplitDto, OutcomeDto, ParamOverrides, PlayerDto, PointDto, PresetDto, RootAnalysisDto,
    RootMoveDto, SearchResultDto, StoneDto,
};
pub use record::Record;
