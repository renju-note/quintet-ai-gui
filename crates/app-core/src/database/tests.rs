use super::*;

const RIF: &str = r#"<?xml version="1.0"?>
<database version="1.0" date="2026-01-02">
<!-- RenjuNet &copy; 2001 -->
<countries>
<country id="1" name="Japan" abbr="JPN" reversed="1" />
<country id="2" name="Estonia" abbr="EST" reversed="0" />
</countries>
<rules>
<rule id="1" name="Classic" category="1">
<info>- The first player puts one of the 26 openings.</info>
</rule>
<rule id="11" name="Gomoku - Swap 2" category="2">
<info>x</info>
</rule>
</rules>
<openings>
<opening id="16" abbr="d3" name="direct 3" />
<opening id="27" abbr="" name="others" />
</openings>
<players>
<player id="1" disp_id="1" name="Taro" surname="Yamada" country="1" city="1" gender="1" native_name="山田太郎" />
<player id="2" disp_id="2" name="Ando" surname="O&apos;Meritee" country="2" city="1" gender="1" />
<player id="3" disp_id="3" name="Hanako" surname="Sato" country="1" city="1" gender="2" />
</players>
<tournaments>
<tournament id="10" name="Old Cup &amp; Open" country="1" city="1" year="2001" month="1" start="2001-01-05" end="2001-01-06" rule="1" rated="1" />
<tournament id="20" name="New Cup" country="2" city="1" year="2020" month="5" start="2020-05-01" end="2020-05-02" rule="1" rated="1" />
</tournaments>
<games>
<game id="1" publisher="1" tournament="10" round="1" rule="1" black="1" white="2" bresult="1" opening="16" alt="i8" swap="R">
<move>h8 h9 j10 i9 k11</move>
</game>
<game id="2" publisher="1" tournament="20" round="2" rule="1" black="2" white="1" bresult="0" btime="30" wtime="25" opening="16" alt="10" swap="-">
<move>h8 g7 f6 g9 e5</move>
<info>time</info>
</game>
<game id="3" publisher="1" tournament="20" round="3" rule="11" black="3" white="1" bresult="0.5" opening="27" alt="" swap="">
<move>j10 i9 h8 h9 l12</move>
</game>
<game id="4" publisher="1" tournament="10" round="4" rule="1" black="1" white="3" bresult="1" opening="27" alt="-" swap="">
<move />
</game>
<game id="5" publisher="1" tournament="10" round="5" rule="1" black="1" white="3" bresult="1" opening="27" alt="-" swap="">
<move>h8 h8 h9</move>
</game>
<game id="6" publisher="1" tournament="10" round="6" rule="1" black="1" white="3" bresult="1" opening="27" alt="-" swap="">
<move>h8 z99</move>
</game>
</games>
</database>
"#;

fn db() -> Database {
    Database::load(RIF.as_bytes()).unwrap()
}

fn pts(s: &str) -> Vec<PointDto> {
    s.split_whitespace()
        .map(|m| PointDto::from(m.parse::<Point>().unwrap()))
        .collect()
}

fn notation(p: &PointDto) -> String {
    p.notation().to_lowercase()
}

fn ids(r: &DatabaseSearchDto) -> Vec<u32> {
    r.games.iter().map(|g| g.id).collect()
}

#[test]
fn reads_the_lists_and_games() {
    let info = db().info();
    assert_eq!(info.date, "2026-01-02");
    assert_eq!((info.games, info.players, info.tournaments), (5, 3, 2));
    assert_eq!((info.truncated, info.skipped), (1, 1));
    // Every game's position after each of its moves: 5 + 5 + 5 + 0 + 1.
    assert_eq!(info.positions, 16);
    assert_eq!(info.years, vec![2001, 2020]);
    let classic = info.rules.iter().find(|r| r.id == 1).unwrap();
    assert_eq!(
        (classic.name.as_str(), classic.category, classic.games),
        ("Classic", 1, 4)
    );
}

#[test]
fn reads_gzip_too() {
    use std::io::Write;
    let mut gz = flate2::write::GzEncoder::new(Vec::new(), flate2::Compression::default());
    gz.write_all(RIF.as_bytes()).unwrap();
    let bytes = gz.finish().unwrap();
    assert_eq!(Database::load(&bytes).unwrap().info().games, 5);
}

#[test]
fn lists_every_game_newest_first() {
    let r = db().search(&DatabaseQueryDto::default()).unwrap();
    assert_eq!(ids(&r), vec![3, 2, 5, 4, 1]);
    assert_eq!((r.total, r.black_wins, r.white_wins, r.draws), (5, 3, 1, 1));
    assert!(r.next_moves.is_empty());
    let g = &r.games[1];
    assert_eq!(
        (g.black.as_str(), g.white.as_str()),
        ("Ando O'Meritee", "Taro Yamada")
    );
    assert_eq!(
        (g.tournament.as_str(), g.date.as_str()),
        ("New Cup", "2020-05-01")
    );
    assert_eq!(
        (g.rule.as_str(), g.result, g.moves),
        ("Classic", GameResult::White, 5)
    );
}

#[test]
fn filters_by_players() {
    let d = db();
    let q = |black: &str, white: &str, ignore_colors: bool| {
        ids(&d
            .search(&DatabaseQueryDto {
                black: black.into(),
                white: white.into(),
                ignore_colors,
                ..Default::default()
            })
            .unwrap())
    };
    assert_eq!(q("yamada", "", false), vec![5, 4, 1]);
    // Surname first, the native name, the country.
    assert_eq!(q("YAMADA TARO", "", false), vec![5, 4, 1]);
    assert_eq!(q("山田", "", false), vec![5, 4, 1]);
    assert_eq!(q("est", "", false), vec![2]);
    assert_eq!(q("yamada", "", true), vec![3, 2, 5, 4, 1]);
    assert_eq!(q("yamada", "meritee", true), vec![2, 1]);
    assert_eq!(q("meritee", "yamada", false), vec![2]);
}

#[test]
fn filters_by_player_and_tournament_ids() {
    let d = db();
    let q = |q: DatabaseQueryDto| ids(&d.search(&q).unwrap());
    let all = |player_ids: Vec<u32>| DatabaseQueryDto {
        player_ids,
        ..Default::default()
    };
    assert_eq!(q(all(vec![1])), vec![3, 2, 5, 4, 1]);
    assert_eq!(q(all(vec![1, 2])), vec![2, 1]);
    assert_eq!(q(all(vec![2, 3])), Vec::<u32>::new());
    assert_eq!(
        q(DatabaseQueryDto {
            black_ids: vec![2],
            white_ids: vec![1],
            ..Default::default()
        }),
        vec![2]
    );
    assert_eq!(
        q(DatabaseQueryDto {
            white_ids: vec![1],
            tournament_ids: vec![20],
            ..Default::default()
        }),
        vec![3, 2]
    );
    // Any of the tournaments.
    assert_eq!(
        q(DatabaseQueryDto {
            tournament_ids: vec![10, 20],
            black_ids: vec![3],
            ..Default::default()
        }),
        vec![3]
    );
}

#[test]
fn filters_by_any_of_the_results() {
    let d = db();
    let q = |results: Vec<GameResult>| {
        ids(&d
            .search(&DatabaseQueryDto {
                results,
                ..Default::default()
            })
            .unwrap())
    };
    assert_eq!(q(vec![GameResult::Black]), vec![5, 4, 1]);
    assert_eq!(q(vec![GameResult::White, GameResult::Draw]), vec![3, 2]);
    assert_eq!(q(vec![]), vec![3, 2, 5, 4, 1]);
}

#[test]
fn filters_by_keywords() {
    let d = db();
    let q = |keywords: &[&str]| {
        ids(&d
            .search(&DatabaseQueryDto {
                keywords: keywords.iter().map(|k| k.to_string()).collect(),
                ..Default::default()
            })
            .unwrap())
    };
    // A player's name, or the tournament's.
    assert_eq!(q(&["SATO"]), vec![3, 5, 4]);
    assert_eq!(q(&["old cup"]), vec![5, 4, 1]);
    // Each keyword must be found.
    assert_eq!(q(&["sato", "new"]), vec![3]);
    assert_eq!(q(&["  "]), vec![3, 2, 5, 4, 1]);
}

#[test]
fn suggests_players_and_tournaments() {
    let d = db();
    let names = |text: &str| {
        d.suggest(text, 10)
            .into_iter()
            .map(|s| (s.kind, s.name, s.games))
            .collect::<Vec<_>>()
    };
    use SuggestionKind::{Event, Player};
    // Players at a name's start before at a word's, then elsewhere, each
    // most played first; then tournaments, newest first.
    assert_eq!(
        names("o"),
        vec![
            (Player, "Ando O'Meritee".into(), 2),
            (Player, "Taro Yamada".into(), 5),
            (Player, "Hanako Sato".into(), 3),
            (Event, "Old Cup & Open".into(), 3),
        ]
    );
    assert_eq!(
        names("cup"),
        vec![
            (Event, "New Cup".into(), 2),
            (Event, "Old Cup & Open".into(), 3),
        ]
    );
    // Either order of the names; the native name.
    assert_eq!(names("yamada t"), vec![(Player, "Taro Yamada".into(), 5)]);
    assert_eq!(names("山田"), vec![(Player, "Taro Yamada".into(), 5)]);
    // Not by country.
    assert!(names("jpn").is_empty());
    assert!(names(" ").is_empty());
    // Up to `limit` of each.
    assert_eq!(
        d.suggest("a", 1)
            .into_iter()
            .map(|s| s.kind)
            .collect::<Vec<_>>(),
        vec![Player]
    );
    assert_eq!(d.suggest("cup", 1).len(), 1);
    let s = &d.suggest("new", 1)[0];
    assert_eq!((s.id, s.detail.as_str()), (20, "2020-05-01"));
    let s = &d.suggest("taro", 1)[0];
    assert_eq!((s.id, s.detail.as_str()), (1, "JPN"));
}

#[test]
fn filters_by_tournament_year_rule_and_result() {
    let d = db();
    let q = |q: DatabaseQueryDto| ids(&d.search(&q).unwrap());
    assert_eq!(
        q(DatabaseQueryDto {
            tournament: "old cup &".into(),
            ..Default::default()
        }),
        vec![5, 4, 1]
    );
    assert_eq!(
        q(DatabaseQueryDto {
            year_from: Some(2010),
            ..Default::default()
        }),
        vec![3, 2]
    );
    assert_eq!(
        q(DatabaseQueryDto {
            year_to: Some(2010),
            ..Default::default()
        }),
        vec![5, 4, 1]
    );
    assert_eq!(
        q(DatabaseQueryDto {
            rules: vec![11],
            ..Default::default()
        }),
        vec![3]
    );
    assert_eq!(
        q(DatabaseQueryDto {
            result: Some(GameResult::Draw),
            ..Default::default()
        }),
        vec![3]
    );
}

#[test]
fn pages() {
    let r = db()
        .search(&DatabaseQueryDto {
            offset: 1,
            limit: 2,
            ..Default::default()
        })
        .unwrap();
    assert_eq!(r.total, 5);
    assert_eq!(ids(&r), vec![2, 5]);
}

#[test]
fn finds_a_position_in_any_order_and_orientation() {
    let d = db();
    // Game 1 as played; game 3 by another order; game 2 turned.
    let r = d
        .search(&DatabaseQueryDto {
            position: Some(pts("h8 h9 j10 i9")),
            ..Default::default()
        })
        .unwrap();
    assert_eq!(ids(&r), vec![3, 1]);
    assert_eq!(r.games[0].next.as_ref().map(notation), Some("l12".into()));
    assert_eq!(r.games[1].next.as_ref().map(notation), Some("k11".into()));
    let next: Vec<(String, usize)> = r
        .next_moves
        .iter()
        .map(|m| (notation(&m.point), m.games))
        .collect();
    assert_eq!(next, vec![("k11".into(), 1), ("l12".into(), 1)]);

    // Game 2 (h8 g7 f6 g9 e5) mirrored left to right.
    let r = d
        .search(&DatabaseQueryDto {
            position: Some(pts("h8 i7 j6 i9")),
            ..Default::default()
        })
        .unwrap();
    assert_eq!(ids(&r), vec![2]);
    assert_eq!(r.games[0].next.as_ref().map(notation), Some("k5".into()));
    assert_eq!((r.white_wins, r.next_moves[0].white_wins), (1, 1));

    // Positions with the other colours to move are other positions.
    let r = d
        .search(&DatabaseQueryDto {
            position: Some(pts("h9 h8 i9 j10")),
            ..Default::default()
        })
        .unwrap();
    assert_eq!(r.total, 0);
}

#[test]
fn position_and_metadata_together() {
    let r = db()
        .search(&DatabaseQueryDto {
            position: Some(pts("h8")),
            rules: vec![1],
            ..Default::default()
        })
        .unwrap();
    // Game 5 is cut to h8 and ends there; game 3 is Gomoku's.
    assert_eq!(ids(&r), vec![2, 5, 1]);
    assert_eq!(r.ended, 1);
    let next: Vec<(String, usize)> = r
        .next_moves
        .iter()
        .map(|m| (notation(&m.point), m.games))
        .collect();
    // White's moves after h8 stand at the top, then the right, of the
    // moves the position's symmetries make the same: h9 for h9, and i9
    // for g7.
    assert_eq!(next, vec![("h9".into(), 1), ("i9".into(), 1)]);
    let next: Vec<(u32, String)> = r
        .games
        .iter()
        .map(|g| (g.id, g.next.as_ref().map(notation).unwrap_or_default()))
        .collect();
    assert_eq!(
        next,
        vec![(2, "i9".into()), (5, String::new()), (1, "h9".into())]
    );
}

#[test]
fn symmetric_next_moves_come_together() {
    // Black's moves stand at the bottom, then the right: game 3's j10 as
    // j6.
    let r = db()
        .search(&DatabaseQueryDto {
            position: Some(vec![]),
            ..Default::default()
        })
        .unwrap();
    let next: Vec<(String, usize)> = r
        .next_moves
        .iter()
        .map(|m| (notation(&m.point), m.games))
        .collect();
    assert_eq!(next, vec![("h8".into(), 3), ("j6".into(), 1)]);
}

#[test]
fn a_game_keeps_its_own_orientation() {
    let d = db();
    let index = d.search(&DatabaseQueryDto::default()).unwrap().games[1].index;
    // Game 2 is h8 g7 f6 ...: shown as recorded, even where the search
    // would stand g7 as i9.
    let g = d.game(index, Some(&pts("h8"))).unwrap();
    let moves: Vec<String> = g.moves.iter().map(notation).collect();
    assert_eq!(&moves[..3], ["h8", "g7", "f6"]);
    assert_eq!(g.ply, 1);
    assert_eq!(g.row.next.as_ref().map(notation), Some("g7".into()));
}

#[test]
fn the_empty_position_is_every_game() {
    let r = db()
        .search(&DatabaseQueryDto {
            position: Some(vec![]),
            ..Default::default()
        })
        .unwrap();
    assert_eq!(r.total, 5);
    assert_eq!(r.ended, 1);
    assert_eq!(r.next_moves.len(), 2);
}

#[test]
fn bad_positions_are_errors() {
    let d = db();
    let q = |p| DatabaseQueryDto {
        position: Some(p),
        ..Default::default()
    };
    assert!(d.search(&q(pts("h8 h8"))).is_err());
    assert!(d.search(&q(vec![PointDto { x: 15, y: 0 }])).is_err());
}

#[test]
fn a_game_reached_turned_is_shown_at_the_position() {
    let d = db();
    let row = d.search(&DatabaseQueryDto::default()).unwrap().games[1].clone();
    assert_eq!(row.id, 2);
    let g = d.game(row.index, Some(&pts("h8 i7 j6 i9"))).unwrap();
    let moves: Vec<String> = g.moves.iter().map(notation).collect();
    assert_eq!(moves, vec!["h8", "g7", "f6", "g9", "e5"]);
    assert_eq!(g.ply, 4);
    assert_eq!(g.row.next.as_ref().map(notation), Some("e5".into()));
    assert_eq!(g.illegal_at, None);
    assert_eq!(g.label, "Ando O'Meritee vs Taro Yamada, New Cup (2)");
    assert_eq!((g.opening.as_str(), g.info.as_str()), ("d3", "time"));
    assert_eq!((g.black_time, g.white_time), (Some(30), Some(25)));

    let plain = d.game(row.index, None).unwrap();
    assert_eq!(
        plain.moves.iter().map(notation).collect::<Vec<_>>()[1],
        "g7"
    );
    assert_eq!(plain.ply, 5);
    assert!(d.game(99, None).is_err());
}

#[test]
fn a_game_stops_before_an_illegal_move() {
    // Black's f8 g8 and h6 h7 (White's moves out of the way) make h8 a
    // forbidden double three.
    let rif = RIF.replace(
        "<move>h8 g7 f6 g9 e5</move>",
        "<move>f8 a1 g8 a3 h6 a5 h7 a7 h8 b1</move>",
    );
    let d = Database::load(rif.as_bytes()).unwrap();
    let index = d.search(&DatabaseQueryDto::default()).unwrap().games[1].index;
    let g = d.game(index, None).unwrap();
    assert_eq!(g.moves.len(), 8);
    assert_eq!(g.illegal_at, Some(9));
}

/// Reads a real RIF file: `RIF_FILE=path cargo test -p quintet-ai-app-core
/// --release real_file -- --ignored --nocapture`.
#[test]
#[ignore]
fn real_file() {
    let path = std::env::var("RIF_FILE").expect("RIF_FILE");
    let bytes = std::fs::read(path).unwrap();
    let t = std::time::Instant::now();
    let d = Database::load(&bytes).unwrap();
    println!("load: {:?}", t.elapsed());
    println!(
        "{:?}",
        DatabaseInfoDto {
            rules: vec![],
            ..d.info()
        }
    );
    for p in ["h8", "h8 h9 j10", "h8 h9 j10 i9 i8", "h8 i9 j8 i8 i10"] {
        let t = std::time::Instant::now();
        let r = d
            .search(&DatabaseQueryDto {
                position: Some(pts(p)),
                ..Default::default()
            })
            .unwrap();
        println!(
            "{p}: {} games ({}+{}={}) {:?}, next {:?}",
            r.total,
            r.black_wins,
            r.white_wins,
            r.draws,
            t.elapsed(),
            r.next_moves
                .iter()
                .take(5)
                .map(|m| (notation(&m.point), m.games))
                .collect::<Vec<_>>()
        );
    }
    let t = std::time::Instant::now();
    let r = d
        .search(&DatabaseQueryDto {
            black: "sushkov".into(),
            ignore_colors: true,
            ..Default::default()
        })
        .unwrap();
    println!(
        "sushkov: {} games {:?} {:?}",
        r.total,
        t.elapsed(),
        r.games.first()
    );
}
