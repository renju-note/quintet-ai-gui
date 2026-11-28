//! The scale of the values the extension carries: a value is for the side
//! to move, a winning chance of sigmoid(value / [`EVAL_SCALE`]), and a mate
//! in `n` plies is [`MATE`]` - n` (Rapfi's scale, which external engines'
//! values are mapped onto).

pub type Value = i32;

/// A five on the board: the mate at ply 0.
pub const MATE: Value = 30_000;
/// Values at or above this magnitude are mates.
pub const MATE_BOUND: Value = MATE - 1_000;
/// Values that are not mates stay within this range.
pub const EVAL_MAX: Value = 10_000;
/// win chance = sigmoid(value / `EVAL_SCALE`).
pub const EVAL_SCALE: i32 = 250;

pub const fn mate_in(ply: u32) -> Value {
    MATE - ply as Value
}

pub const fn mated_in(ply: u32) -> Value {
    -MATE + ply as Value
}

pub fn is_mate(v: Value) -> bool {
    v.abs() >= MATE_BOUND
}

/// The winning chance (0 to 1) a value gives the side it is for; a mate is
/// a certain win or loss.
pub fn win_rate(v: Value) -> f64 {
    if v >= MATE_BOUND {
        1.0
    } else if v <= -MATE_BOUND {
        0.0
    } else {
        1.0 / (1.0 + (-(v as f64) / EVAL_SCALE as f64).exp())
    }
}

/// The value whose [`win_rate`] is `p`, clamped into [`EVAL_MAX`]: an
/// external engine's winning chance on this scale.
pub fn from_win_rate(p: f64) -> Value {
    let p = p.clamp(1e-9, 1.0 - 1e-9);
    let v = EVAL_SCALE as f64 * (p / (1.0 - p)).ln();
    (v.round() as Value).clamp(-EVAL_MAX, EVAL_MAX)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn from_win_rate_inverts_win_rate() {
        for v in [-3000, -250, 0, 1, 777, 3000] {
            assert_eq!(from_win_rate(win_rate(v)), v);
        }
        assert_eq!(win_rate(mate_in(5)), 1.0);
        assert_eq!(win_rate(mated_in(5)), 0.0);
    }
}
