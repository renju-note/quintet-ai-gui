//! What the GUI and the engines it drives agree on: the piskvork (Gomocup)
//! protocol's pieces ([`piskvork`]), its `QAI` extension ([`qai`]), the
//! types its JSON carries ([`dto`]) and the scale of the values in them
//! ([`value`]).
//!
//! The extension keeps an engine a plain piskvork engine: a manager that
//! never sends `QAI HELLO` sees nothing of it.
//!
//! Like quintet, this crate builds for `wasm32-unknown-unknown`: no threads,
//! filesystem, or `std::time`.

pub mod dto;
pub mod piskvork;
pub mod qai;
pub mod value;

pub use dto::{
    EngineParamDto, MateAnswerDto, MateEndDto, MateKindDto, NodeSplitDto, ParamOverrides,
    PlayerDto, PointDto, PresetDto, RootAnalysisDto, RootCandidateDto, RootMoveDto,
    SearchResultDto,
};
pub use piskvork::{BOARD_SIZE, Command, Coord, Owner, Parser, board_lines};
pub use qai::{Hello, QaiMessage};
