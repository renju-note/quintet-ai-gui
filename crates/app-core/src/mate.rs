//! The Mate tab: one direct call of quintet's mate solver
//! ([`quintet::mate::solve_with_budget`]) on the GUI's position, with every
//! knob quintet takes exposed as it is.
//!
//! Nothing of an engine is in between: the answer is the one quintet gives
//! for these limits, on a fresh solver.

use quintet::board::Board;
use quintet::mate::{NodeBudget, SolveLimits, SolveMode, solve_with_budget};
use serde::{Deserialize, Serialize};

use crate::protocol::{MateAnswerDto, PlayerDto};

/// quintet's [`SolveMode`]s that answer a question (the reserved IDDFS
/// codes are left out).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum SolveModeDto {
    Vcf,
    VctDfs,
    VctPns,
    VctDfpns,
    /// df-pn under the node budget only: the depths are ignored.
    VctAuto,
}

impl SolveModeDto {
    pub fn to_mode(self) -> SolveMode {
        match self {
            SolveModeDto::Vcf => SolveMode::VCFDFS,
            SolveModeDto::VctDfs => SolveMode::VCTDFS,
            SolveModeDto::VctPns => SolveMode::VCTPNS,
            SolveModeDto::VctDfpns => SolveMode::VCTDFPNS,
            SolveModeDto::VctAuto => SolveMode::VCTAUTO,
        }
    }
}

/// One question for quintet: [`SolveLimits`] plus who attacks and the
/// budget. An attacker who is not to move attacks after the side to move
/// passes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MateQueryDto {
    pub mode: SolveModeDto,
    pub attacker: PlayerDto,
    /// Attacker moves in the main line.
    pub limit: u8,
    /// Attacker moves in the VCF that tells a threat (VCT only).
    pub threat_limit: u8,
    /// Attacker moves in the defender's counter-VCF (VCT only).
    pub defender_vcf_depth: u8,
    /// `None` for no node limit.
    pub max_nodes: Option<u64>,
    /// `None` for no time limit; the caller turns it into `stop`.
    pub time_ms: Option<u64>,
}

impl MateQueryDto {
    fn limits(&self) -> SolveLimits {
        SolveLimits::new(self.limit)
            .with_threat_limit(self.threat_limit)
            .with_defender_vcf_depth(self.defender_vcf_depth)
    }
}

/// Asks quintet `query` on `board`, stopping when `stop` says so (the
/// caller's deadline or cancel). Returns the answer and the nodes spent.
pub fn solve(board: &Board, query: &MateQueryDto, stop: &dyn Fn() -> bool) -> (MateAnswerDto, u64) {
    let budget = match query.max_nodes {
        Some(n) => NodeBudget::new(n),
        None => NodeBudget::unlimited(),
    };
    let mut budget = budget.with_stop(stop);
    let outcome = solve_with_budget(
        query.mode.to_mode(),
        board,
        query.attacker.to_player(),
        query.limits(),
        &mut budget,
    );
    (MateAnswerDto::from(&outcome), budget.nodes())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::protocol::MateEndDto;

    #[test]
    fn finds_a_vcf_and_its_end() {
        // Black's three G8-I8, with White far away: a four, then an open four.
        let board: Board = "G8,A1,H8,A2,I8,O15".parse().unwrap();
        let q = query(SolveModeDto::Vcf, PlayerDto::Black, 3);
        let (answer, nodes) = solve(&board, &q, &|| false);
        let MateAnswerDto::Found { path, end } = answer else {
            panic!("expected a VCF, got {answer:?}");
        };
        assert!(!path.is_empty());
        assert!(matches!(end, MateEndDto::Fours { .. }));
        assert!(nodes > 0);
    }

    #[test]
    fn tells_none_from_unknown() {
        let board: Board = "H8,I9".parse().unwrap();
        let q = query(SolveModeDto::Vcf, PlayerDto::White, 5);
        assert_eq!(solve(&board, &q, &|| false).0, MateAnswerDto::None);
        let q = query(SolveModeDto::VctDfpns, PlayerDto::Black, 5);
        assert_eq!(solve(&board, &q, &|| true).0, MateAnswerDto::Unknown);
    }

    fn query(mode: SolveModeDto, attacker: PlayerDto, limit: u8) -> MateQueryDto {
        MateQueryDto {
            mode,
            attacker,
            limit,
            threat_limit: 2,
            defender_vcf_depth: 2,
            max_nodes: None,
            time_ms: None,
        }
    }
}
