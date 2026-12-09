//! The Mate tab: one direct call of quintet's mate solver
//! ([`quintet::mate::solve_path_with_budget`]) on the GUI's position, with
//! quintet's knobs exposed as they are; `shortest` and dropping the path's
//! redundant fours are the caller's choice.
//!
//! Nothing of an engine is in between: the answer is the one quintet gives
//! for these limits, on a fresh solver.

use quintet::board::Board;
use quintet::mate::{
    NodeBudget, PathOptions, SolveLimits, SolveMode, solve_attack_with_budget,
    solve_path_with_budget,
};
use serde::{Deserialize, Serialize};

use crate::protocol::{MateAnswerDto, PlayerDto, PointDto};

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
    /// `None` for no node limit.
    pub max_nodes: Option<u64>,
    /// `None` for no time limit; the caller turns it into `stop`.
    pub time_ms: Option<u64>,
    /// Report the mate proven at the smallest limit (quintet's
    /// [`PathOptions::shortest`]), at the cost of further searches.
    pub shortest: bool,
    /// Drop the attacker's fours the mate does not need from the path
    /// (quintet's [`PathOptions::drop_redundant_four`]).
    #[serde(default)]
    pub drop_redundant_four: bool,
    /// Only the mates that start with this attacker's move (quintet's
    /// `solve_attack`); `None` for any. The path then starts with it.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub first: Option<PointDto>,
}

impl MateQueryDto {
    fn limits(&self) -> SolveLimits {
        SolveLimits::new(self.limit).with_threat_limit(self.threat_limit)
    }

    fn path_options(&self) -> PathOptions {
        PathOptions::new()
            .with_shortest(self.shortest)
            .with_drop_redundant_four(self.drop_redundant_four)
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
    let mode = query.mode.to_mode();
    let attacker = query.attacker.to_player();
    let outcome = match query.first {
        Some(first) => solve_attack_with_budget(
            mode,
            board,
            attacker,
            first.to_point(),
            query.limits(),
            query.path_options(),
            &mut budget,
        ),
        None => solve_path_with_budget(
            mode,
            board,
            attacker,
            query.limits(),
            query.path_options(),
            &mut budget,
        ),
    };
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
    fn shortest_reports_the_mate_at_the_smallest_limit() {
        // A VCF of three moves that DFS finds first, and a straight four.
        let board: Board = "F10,G9,G10,G11,H5,H8,J10,K5,L5/D7,D9,D10,E11,I8,J6,J11,L4,L7"
            .parse()
            .unwrap();
        let mut q = query(SolveModeDto::Vcf, PlayerDto::Black, 5);
        let length = |q: &MateQueryDto| match solve(&board, q, &|| false).0 {
            MateAnswerDto::Found { path, .. } => path.len(),
            answer => panic!("expected a VCF, got {answer:?}"),
        };
        assert_eq!(length(&q), 3);
        q.shortest = true;
        assert_eq!(length(&q), 1);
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
            max_nodes: None,
            time_ms: None,
            shortest: false,
            drop_redundant_four: true,
            first: None,
        }
    }

    #[test]
    fn solves_from_a_given_first_move() {
        // Black's three G8-I8: F8 and J8 make open fours, H10 nothing.
        let board: Board = "G8,A1,H8,A2,I8,O15".parse().unwrap();
        let mut q = query(SolveModeDto::VctDfpns, PlayerDto::Black, 3);
        let at = |s: &str| PointDto::from(s.parse::<quintet::board::Point>().unwrap());
        q.first = Some(at("J8"));
        let MateAnswerDto::Found { path, .. } = solve(&board, &q, &|| false).0 else {
            panic!("expected a mate from J8");
        };
        assert_eq!(path, vec![at("J8")]);
        q.first = Some(at("H10"));
        assert_eq!(solve(&board, &q, &|| false).0, MateAnswerDto::None);
    }
}
