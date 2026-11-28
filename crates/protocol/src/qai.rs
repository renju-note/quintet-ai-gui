//! The `QAI` extension of the piskvork protocol: what a GUI needs from an
//! engine beyond its move, in one kind of line, `MESSAGE QAI <json>`.
//!
//! A manager that never sends `QAI HELLO` sees nothing of it, and other
//! engines answer `QAI HELLO` with `UNKNOWN` or `ERROR` (or not at all).
//!
//! - `QAI HELLO`: the engine answers [`QaiMessage::Hello`] (its name and
//!   version, the extension's version, the parameters and presets it
//!   offers) and from then on reports its searches.
//! - The clock, after `QAI HELLO`: `INFO timeout_turn` is the time the
//!   search itself takes (no share is kept back), and 0 is no time limit;
//!   `INFO max_node` caps the nodes, 0 for no cap.
//! - `INFO qai.<name> <value>` ([`param_info`]): a search parameter, for the
//!   searches that follow. A manager sends every parameter the engine
//!   offers before each search, so that none is left from the last one.
//! - While it searches, the engine prints [`QaiMessage::Root`],
//!   [`QaiMessage::RootMoves`] and [`QaiMessage::Iteration`], and just
//!   before its move, [`QaiMessage::Result`].
//! - `STOP` ends a search: the engine plays its best move so far.

use crate::dto::{EngineParamDto, PresetDto, RootAnalysisDto, RootMoveDto, SearchResultDto};
use serde::{Deserialize, Serialize};

/// The extension's version: a manager refuses an engine whose major
/// version differs.
pub const VERSION: u32 = 1;

/// The command that turns the extension on.
pub const HELLO: &str = "QAI HELLO";

const PREFIX: &str = "MESSAGE QAI ";
const PARAM_PREFIX: &str = "qai.";

/// The engine's answer to `QAI HELLO`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Hello {
    /// The extension's version ([`VERSION`]).
    pub protocol: u32,
    pub name: String,
    pub version: String,
    /// The parameters `INFO qai.<name>` takes, in the order to show them.
    pub params: Vec<EngineParamDto>,
    /// The time controls the engine suggests, the default first.
    pub presets: Vec<PresetDto>,
}

/// One `MESSAGE QAI` line.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum QaiMessage {
    Hello(Hello),
    /// What the root found before the tree search.
    Root {
        analysis: RootAnalysisDto,
        elapsed_ms: u64,
    },
    /// Every root move searched so far in this search, with its latest value.
    RootMoves {
        moves: Vec<RootMoveDto>,
    },
    /// A completed iteration.
    Iteration {
        result: SearchResultDto,
        elapsed_ms: u64,
    },
    /// The search's result, printed just before the move.
    Result {
        result: SearchResultDto,
        elapsed_ms: u64,
    },
}

impl QaiMessage {
    /// The line that carries the message.
    pub fn line(&self) -> String {
        let json = serde_json::to_string(self).expect("the messages serialise");
        format!("{PREFIX}{json}")
    }

    /// The message a line carries: `None` for a line that is not one.
    pub fn parse(line: &str) -> Option<Result<Self, String>> {
        let json = line.trim().strip_prefix(PREFIX)?;
        Some(serde_json::from_str(json).map_err(|e| format!("bad QAI message: {e}")))
    }
}

/// `INFO qai.<name> <value>`.
pub fn param_info(name: &str, value: u64) -> String {
    format!("INFO {PARAM_PREFIX}{name} {value}")
}

/// The parameter an `INFO` key names, if it is one of the extension's.
pub fn param_name(info_key: &str) -> Option<&str> {
    info_key.strip_prefix(PARAM_PREFIX)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::dto::{NodeSplitDto, PointDto};

    #[test]
    fn messages_round_trip() {
        let result = SearchResultDto {
            best: Some(PointDto { x: 7, y: 7 }),
            pv: vec![PointDto { x: 7, y: 7 }],
            nodes: 12,
            split: NodeSplitDto::default(),
            depth: 3,
            value: Some(-40),
            win_rate: Some(0.46),
        };
        let m = QaiMessage::Iteration {
            result,
            elapsed_ms: 5,
        };
        let line = m.line();
        assert!(line.starts_with("MESSAGE QAI {\"type\":\"iteration\""));
        assert!(line.contains("\"elapsedMs\":5"));
        assert_eq!(QaiMessage::parse(&line), Some(Ok(m)));
        assert_eq!(QaiMessage::parse("MESSAGE Depth 3-3 | Eval 1"), None);
        assert!(matches!(QaiMessage::parse("MESSAGE QAI {}"), Some(Err(_))));
    }

    #[test]
    fn param_keys() {
        assert_eq!(param_info("lmr", 16), "INFO qai.lmr 16");
        assert_eq!(param_name("qai.lmr"), Some("lmr"));
        assert_eq!(param_name("timeout_turn"), None);
    }
}
