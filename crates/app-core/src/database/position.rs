//! Finding the games that reach a position, whatever the order of their
//! moves and however the board is turned or mirrored.
//!
//! Every position of every game is hashed (Zobrist) under each of the
//! board's 8 symmetries; the smallest of the 8 names the position whatever
//! its orientation. The index keeps the top 32 bits of that name with the
//! game: a lookup gives the games that may reach the position, and
//! replaying each of them up to it confirms it and tells in which
//! orientation the game reaches it.

use super::{POINTS, SIZE};

/// The board's symmetries: the identity first.
pub const SYMMETRIES: usize = 8;

/// The point code (`x * 15 + y`) that symmetry `s` takes `code` to.
pub fn transform(s: usize, code: u8) -> u8 {
    TRANSFORMS[s][code as usize]
}

const TRANSFORMS: [[u8; POINTS]; SYMMETRIES] = {
    let mut t = [[0u8; POINTS]; SYMMETRIES];
    let n = SIZE - 1;
    let mut s = 0;
    while s < SYMMETRIES {
        let mut code = 0;
        while code < POINTS {
            let x = (code / SIZE as usize) as u8;
            let y = (code % SIZE as usize) as u8;
            let (tx, ty) = match s {
                0 => (x, y),
                1 => (n - x, y),
                2 => (x, n - y),
                3 => (n - x, n - y),
                4 => (y, x),
                5 => (n - y, x),
                6 => (y, n - x),
                _ => (n - y, n - x),
            };
            t[s][code] = tx * SIZE + ty;
            code += 1;
        }
        s += 1;
    }
    t
};

/// The symmetries that leave the position after `moves` as it is, each
/// stone on a stone of its own colour: the identity first.
pub fn stabilizer(moves: &[u8]) -> Vec<usize> {
    let mut board = [0u8; POINTS];
    for (i, &m) in moves.iter().enumerate() {
        board[m as usize] = 1 + (i % 2) as u8;
    }
    (0..SYMMETRIES)
        .filter(|&s| {
            moves
                .iter()
                .enumerate()
                .all(|(i, &m)| board[transform(s, m) as usize] == 1 + (i % 2) as u8)
        })
        .collect()
}

/// Of the points the `symmetries` of a position take the move `code` to,
/// which are the same move, the one that stands for them all, with the
/// symmetry that takes `code` there: Black's move lowest on the board,
/// White's highest, and then rightmost.
pub fn representative(symmetries: &[usize], code: u8, black: bool) -> (usize, u8) {
    let key = |c: u8| {
        let (x, y) = (c / SIZE, c % SIZE);
        (if black { SIZE - 1 - y } else { y }, x)
    };
    symmetries
        .iter()
        .map(|&s| (s, transform(s, code)))
        .max_by_key(|&(_, c)| key(c))
        .unwrap_or((0, code))
}

/// Random keys: one for each colour and point.
const ZOBRIST: [[u64; POINTS]; 2] = {
    let mut z = [[0u64; POINTS]; 2];
    let mut state: u64 = 0x5155_494e_5445_5421;
    let mut i = 0;
    while i < 2 * POINTS {
        // splitmix64
        state = state.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let mut v = state;
        v = (v ^ (v >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        v = (v ^ (v >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        v ^= v >> 31;
        z[i / POINTS][i % POINTS] = v;
        i += 1;
    }
    z
};

/// The hashes of a position as moves are played on it, under each
/// symmetry: `hashes[s]` is the hash of the position turned by `s`.
#[derive(Clone, Copy, Default)]
pub struct Hashes {
    pub hashes: [u64; SYMMETRIES],
    pub stones: usize,
}

impl Hashes {
    /// Plays `code`: Black's move when the stones are even.
    pub fn play(&mut self, code: u8) {
        let colour = self.stones % 2;
        for s in 0..SYMMETRIES {
            self.hashes[s] ^= ZOBRIST[colour][transform(s, code) as usize];
        }
        self.stones += 1;
    }

    pub fn of(moves: &[u8]) -> Self {
        let mut h = Self::default();
        for &m in moves {
            h.play(m);
        }
        h
    }

    /// The position's name whatever its orientation.
    pub fn canonical(&self) -> u64 {
        *self.hashes.iter().min().unwrap()
    }

    /// The position as it stands, unturned.
    pub fn plain(&self) -> u64 {
        self.hashes[0]
    }
}

/// Every position of every game, by its name's top 32 bits.
pub struct PositionIndex {
    /// `key << 32 | game`, sorted.
    entries: Vec<u64>,
}

impl PositionIndex {
    /// Indexes each game's positions after its first move on: the empty
    /// board is every game's.
    pub fn build<'a>(games: impl Iterator<Item = &'a [u8]>) -> Self {
        let mut entries = Vec::new();
        for (g, moves) in games.enumerate() {
            let mut h = Hashes::default();
            for &m in moves {
                h.play(m);
                entries.push(key(h.canonical()) << 32 | g as u64);
            }
        }
        entries.sort_unstable();
        Self { entries }
    }

    /// The games that may reach a position named `canonical`, each once:
    /// a game reaches a position at most once.
    pub fn candidates(&self, canonical: u64) -> impl Iterator<Item = u32> + '_ {
        let k = key(canonical) << 32;
        let lo = self.entries.partition_point(|&e| e < k);
        let hi = self.entries.partition_point(|&e| e < k + (1 << 32));
        self.entries[lo..hi].iter().map(|&e| e as u32)
    }

    #[allow(clippy::len_without_is_empty)]
    pub fn len(&self) -> usize {
        self.entries.len()
    }
}

fn key(canonical: u64) -> u64 {
    canonical >> 32
}

/// The symmetry that takes the position after `game`'s first
/// `target.stones` moves to the position `target`, if it is that position.
pub fn orientation(game: &[u8], target: &Hashes) -> Option<usize> {
    if game.len() < target.stones {
        return None;
    }
    let h = Hashes::of(&game[..target.stones]);
    (0..SYMMETRIES).find(|&s| h.hashes[s] == target.plain())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_symmetries_a_position_keeps() {
        assert_eq!(stabilizer(&[]), (0..SYMMETRIES).collect::<Vec<_>>());
        assert_eq!(stabilizer(&[code("h8")]).len(), 8);
        // Mirrored left to right only.
        assert_eq!(stabilizer(&[code("h8"), code("h9")]), vec![0, 1]);
        // The colours count: h8 h9 and h9 h8 are not the same position.
        assert_eq!(
            stabilizer(&[code("h8"), code("h9"), code("h7")]),
            vec![0, 1]
        );
        assert_eq!(
            stabilizer(&[code("h8"), code("g8"), code("i8")]),
            vec![0, 2]
        );
    }

    #[test]
    fn the_move_that_stands_for_the_same_moves() {
        let all: Vec<usize> = (0..SYMMETRIES).collect();
        let rep = |m: &str, black| {
            let (s, c) = representative(&all, code(m), black);
            assert_eq!(transform(s, code(m)), c);
            c
        };
        // White: the top, then the right.
        for m in ["h9", "i8", "h7", "g8"] {
            assert_eq!(rep(m, false), code("h9"));
        }
        for m in ["g7", "i9", "g9", "i7"] {
            assert_eq!(rep(m, false), code("i9"));
        }
        // Black: the bottom, then the right.
        for m in ["j10", "f6", "f10", "j6"] {
            assert_eq!(rep(m, true), code("j6"));
        }
        for m in ["g10", "i10", "f9", "j9", "f7", "j7", "g6", "i6"] {
            assert_eq!(rep(m, true), code("i6"));
        }
        // Only the symmetries given.
        assert_eq!(representative(&[0, 1], code("g8"), false).1, code("i8"));
        assert_eq!(representative(&[0], code("g8"), false).1, code("g8"));
    }

    fn code(s: &str) -> u8 {
        super::super::point_code(s.parse().unwrap())
    }

    fn codes(s: &str) -> Vec<u8> {
        s.split_whitespace().map(code).collect()
    }

    #[test]
    fn symmetries_are_the_board_s_eight() {
        let h8 = code("h8");
        for s in 0..SYMMETRIES {
            assert_eq!(transform(s, h8), h8, "the centre stays");
        }
        let images: std::collections::HashSet<u8> =
            (0..SYMMETRIES).map(|s| transform(s, code("i10"))).collect();
        assert_eq!(images.len(), 8);
        assert_eq!(transform(0, code("a1")), code("a1"));
        assert_eq!(transform(1, code("a1")), code("o1"));
        assert_eq!(transform(2, code("a1")), code("a15"));
    }

    #[test]
    fn transpositions_and_turns_name_one_position() {
        let a = Hashes::of(&codes("h8 h9 j10 i9"));
        let transposed = Hashes::of(&codes("j10 i9 h8 h9"));
        assert_eq!(a.plain(), transposed.plain());
        let turned: Vec<u8> = codes("h8 h9 j10 i9")
            .iter()
            .map(|&c| transform(5, c))
            .collect();
        let turned = Hashes::of(&turned);
        assert_ne!(a.plain(), turned.plain());
        assert_eq!(a.canonical(), turned.canonical());
        // Colours count: the same points, Black's and White's swapped.
        assert_ne!(a.plain(), Hashes::of(&codes("h9 h8 i9 j10")).plain());
    }

    #[test]
    fn finds_games_and_their_orientation() {
        let g0 = codes("h8 h9 j10 i9 k11");
        let g1: Vec<u8> = g0.iter().map(|&c| transform(3, c)).collect();
        let g2 = codes("h8 i9 j10");
        let index = PositionIndex::build([&g0[..], &g1[..], &g2[..]].into_iter());
        let target = Hashes::of(&codes("h8 h9 j10 i9"));
        let found: Vec<u32> = index.candidates(target.canonical()).collect();
        assert!(found.contains(&0) && found.contains(&1));
        assert_eq!(orientation(&g0, &target), Some(0));
        let s = orientation(&g1, &target).unwrap();
        // The game's next move, turned to the target's orientation.
        assert_eq!(transform(s, g1[4]), code("k11"));
        assert_eq!(orientation(&g2, &target), None);
    }
}
