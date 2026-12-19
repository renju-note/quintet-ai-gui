//! WebAssembly entry points of the GUI's own logic for the browser Web
//! Workers: the rules, records and direct quintet calls of
//! `quintet_ai_app_core`. The engine is another module (`crates/engine-wasm`).
//!
//! All complex types cross the JS boundary as JSON strings matching the
//! `quintet_ai_app_core::protocol` DTOs so that the Web Workers and the
//! Tauri v2 backend share an identical wire format.

use std::cell::RefCell;

use js_sys::Date;
use quintet::board::Point;
use quintet_ai_app_core::database::{Database, DatabaseQueryDto};
use quintet_ai_app_core::game::Game;
use quintet_ai_app_core::mate::{self, MateQueryDto};
use quintet_ai_app_core::protocol::{EngineReportDto, PointDto};
use quintet_ai_app_core::record;
use wasm_bindgen::prelude::*;

/// Parses move text (quintet notation or TSV) into a JSON array of records.
#[wasm_bindgen]
pub fn parse_records(text: &str) -> String {
    serde_json::to_string(&record::parse(text)).unwrap_or_else(|_| "[]".into())
}

/// Formats a JSON array of `PointDto` into quintet notation (`H8,I9,G7`).
#[wasm_bindgen]
pub fn format_moves(moves_json: &str) -> Result<String, JsValue> {
    let pts = parse_points(moves_json)?;
    Ok(record::format(&pts))
}

/// Computes a `GameSnapshotDto` for `all_moves_json` positioned at `ply`.
#[wasm_bindgen]
pub fn game_snapshot(all_moves_json: &str, ply: usize) -> Result<String, JsValue> {
    let pts = parse_points(all_moves_json)?;
    let mut game = Game::from_moves(&pts).map_err(|e| JsValue::from_str(&e))?;
    game.goto(ply);
    serde_json::to_string(&game.snapshot()).map_err(|e| JsValue::from_str(&e.to_string()))
}

/// Validates and plays `(x, y)` on top of `moves_json`, returning the updated
/// `GameSnapshotDto` as JSON or an error message if illegal.
#[wasm_bindgen]
pub fn play_move(moves_json: &str, x: u8, y: u8) -> Result<String, JsValue> {
    let pts = parse_points(moves_json)?;
    let mut game = Game::from_moves(&pts).map_err(|e| JsValue::from_str(&e))?;
    let p = Point(x, y);
    if game.is_over() {
        return Err(JsValue::from_str("the game is over"));
    }
    if !game.is_legal(p) {
        if game.board().stone(p).is_some() {
            return Err(JsValue::from_str(&format!("{p} is occupied")));
        }
        return Err(JsValue::from_str(&format!("{p} is forbidden for Black")));
    }
    game.play(p);
    serde_json::to_string(&game.snapshot()).map_err(|e| JsValue::from_str(&e.to_string()))
}

/// The position after `moves_json` as the lines of a piskvork `BOARD`
/// block for the side to move (JSON array of strings, without `BOARD` and
/// `DONE`).
#[wasm_bindgen]
pub fn board_lines(moves_json: &str) -> Result<String, JsValue> {
    let pts = parse_points(moves_json)?;
    let game = Game::from_moves(&pts).map_err(|e| JsValue::from_str(&e))?;
    let lines = quintet_ai_protocol::board_lines(game.board(), game.turn());
    serde_json::to_string(&lines).map_err(|e| JsValue::from_str(&e.to_string()))
}

/// Asks quintet's mate solver `query_json` (a `MateQueryDto`) on the
/// position after `moves_json` and returns an `EngineReportDto::Mate` JSON
/// string.
#[wasm_bindgen]
pub fn run_mate(job_id: u64, moves_json: &str, query_json: &str) -> Result<String, JsValue> {
    let pts = parse_points(moves_json)?;
    let game = Game::from_moves(&pts).map_err(|e| JsValue::from_str(&e))?;
    let query: MateQueryDto =
        serde_json::from_str(query_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
    let start = Date::now();
    let deadline = query.time_ms.map(|t| start + t as f64);
    let should_stop = move || deadline.is_some_and(|d| Date::now() >= d);
    let (answer, nodes) = mate::solve(game.board(), &query, &should_stop);
    let report = EngineReportDto::Mate {
        id: job_id,
        query,
        answer,
        nodes,
        elapsed_ms: (Date::now() - start).max(0.0) as u64,
    };
    serde_json::to_string(&report).map_err(|e| JsValue::from_str(&e.to_string()))
}

fn parse_points(moves_json: &str) -> Result<Vec<Point>, JsValue> {
    let dtos: Vec<PointDto> =
        serde_json::from_str(moves_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
    Ok(dtos.into_iter().map(PointDto::to_point).collect())
}

thread_local! {
    /// The games database opened in this worker.
    static DATABASE: RefCell<Option<Database>> = const { RefCell::new(None) };
}

/// Opens a RIF file's bytes (gzip-compressed or not) as this worker's games
/// database, in place of any other, and returns its `DatabaseInfoDto` JSON.
#[wasm_bindgen]
pub fn database_load(bytes: &[u8]) -> Result<String, JsValue> {
    // The old database goes first, so that both are never in memory.
    DATABASE.with_borrow_mut(|db| *db = None);
    let db = Database::load(bytes).map_err(|e| JsValue::from_str(&e))?;
    let info = db.info();
    DATABASE.with_borrow_mut(|slot| *slot = Some(db));
    to_json(&info)
}

/// Searches the database with `query_json` (a `DatabaseQueryDto`) and returns
/// a `DatabaseSearchDto` JSON string.
#[wasm_bindgen]
pub fn database_search(query_json: &str) -> Result<String, JsValue> {
    let query: DatabaseQueryDto =
        serde_json::from_str(query_json).map_err(|e| JsValue::from_str(&e.to_string()))?;
    with_database(|db| db.search(&query))
}

/// Up to `limit` players and tournaments whose names hold `text`, as a
/// `DatabaseSuggestionDto` array JSON string.
#[wasm_bindgen]
pub fn database_suggest(text: &str, limit: usize) -> Result<String, JsValue> {
    with_database(|db| Ok(db.suggest(text, limit)))
}

/// The database's game at `index` as a `DatabaseGameDto` JSON string,
/// turned to the orientation of `position_json` (a `PointDto` array) if
/// given.
#[wasm_bindgen]
pub fn database_game(index: u32, position_json: Option<String>) -> Result<String, JsValue> {
    let position: Option<Vec<PointDto>> = position_json
        .map(|p| serde_json::from_str(&p))
        .transpose()
        .map_err(|e| JsValue::from_str(&e.to_string()))?;
    with_database(|db| db.game(index, position.as_deref()))
}

#[wasm_bindgen]
pub fn database_close() {
    DATABASE.with_borrow_mut(|db| *db = None);
}

fn with_database<T: serde::Serialize>(
    f: impl FnOnce(&Database) -> Result<T, String>,
) -> Result<String, JsValue> {
    DATABASE.with_borrow(|db| {
        let db = db
            .as_ref()
            .ok_or_else(|| JsValue::from_str("no database is open"))?;
        to_json(&f(db).map_err(|e| JsValue::from_str(&e))?)
    })
}

fn to_json<T: serde::Serialize>(value: &T) -> Result<String, JsValue> {
    serde_json::to_string(value).map_err(|e| JsValue::from_str(&e.to_string()))
}
