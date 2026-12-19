//! Tauri v2 command bridge for Renju Note (Desktop).
//!
//! The engine is a separate executable, bundled next to this one as a
//! sidecar (`bundle.externalBin`): a piskvork engine that speaks the `QAI`
//! extension, driven like any external engine ([`external`]).

mod external;
mod process;
mod worker;

use quintet_ai_app_core::database::{
    Database, DatabaseGameDto, DatabaseInfoDto, DatabaseQueryDto, DatabaseSearchDto,
    DatabaseSuggestionDto,
};
use quintet_ai_app_core::game::Game;
use quintet_ai_app_core::mate::MateQueryDto;
use quintet_ai_app_core::protocol::{
    EngineParamDto, EngineReportDto, GameSnapshotDto, ParamOverrides, PointDto, PresetDto,
};
use quintet_ai_app_core::record::{self, Record};
use quintet_ai_protocol::Hello;
use serde::{Deserialize, Serialize};
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::State;
use tauri::ipc::Channel;
use worker::{EngineConfig, Job, Limits, Worker};

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StartupArgs {
    pub moves: Option<String>,
    pub open: Option<String>,
    pub external: Option<String>,
    pub preset: Option<String>,
    pub overlay: Option<String>,
}

struct AppState {
    worker: Mutex<Worker>,
    /// The bundled engine's command and its answer to `QAI HELLO`.
    sidecar: String,
    hello: Result<Hello, String>,
    /// The games database the user opened.
    database: Mutex<Option<Arc<Database>>>,
    startup: StartupArgs,
}

/// The sidecar's name, without the target triple Tauri's bundler strips.
const SIDECAR: &str = "quintet-ai-engine";

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let startup = parse_cli_args();
    let sidecar = sidecar_path().to_string_lossy().into_owned();
    let (worker, hello) = Worker::spawn(sidecar.clone());
    let state = AppState {
        worker: Mutex::new(worker),
        sidecar,
        hello,
        startup,
        database: Mutex::new(None),
    };
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(state)
        .invoke_handler(tauri::generate_handler![
            get_startup_args,
            list_presets,
            list_engine_params,
            parse_records,
            format_moves,
            game_snapshot,
            play_move,
            open_file,
            save_file,
            save_image,
            start_search,
            start_mate,
            stop_search,
            database_open,
            database_load,
            database_search,
            database_suggest,
            database_game,
            database_close,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Renju Note");
}

#[tauri::command]
fn get_startup_args(state: State<'_, AppState>) -> StartupArgs {
    state.startup.clone()
}

#[tauri::command]
fn list_presets(state: State<'_, AppState>) -> Result<Vec<PresetDto>, String> {
    Ok(state.hello.clone()?.presets)
}

#[tauri::command]
fn list_engine_params(state: State<'_, AppState>) -> Result<Vec<EngineParamDto>, String> {
    Ok(state.hello.clone()?.params)
}

#[tauri::command]
fn parse_records(text: String) -> Vec<Record> {
    record::parse(&text)
}

#[tauri::command]
fn format_moves(moves: Vec<PointDto>) -> String {
    let pts: Vec<_> = moves.into_iter().map(PointDto::to_point).collect();
    record::format(&pts)
}

#[tauri::command]
fn game_snapshot(all_moves: Vec<PointDto>, ply: usize) -> Result<GameSnapshotDto, String> {
    let pts: Vec<_> = all_moves.into_iter().map(PointDto::to_point).collect();
    let mut game = Game::from_moves(&pts)?;
    game.goto(ply);
    Ok(game.snapshot())
}

#[tauri::command]
fn play_move(moves: Vec<PointDto>, x: u8, y: u8) -> Result<GameSnapshotDto, String> {
    let pts: Vec<_> = moves.into_iter().map(PointDto::to_point).collect();
    let mut game = Game::from_moves(&pts)?;
    let p = quintet::board::Point(x, y);
    if game.is_over() {
        return Err("the game is over".into());
    }
    if !game.is_legal(p) {
        if game.board().stone(p).is_some() {
            return Err(format!("{p} is occupied"));
        }
        return Err(format!("{p} is forbidden for Black"));
    }
    game.play(p);
    Ok(game.snapshot())
}

#[tauri::command]
fn open_file(path: String) -> Result<String, String> {
    std::fs::read_to_string(&path).map_err(|e| format!("cannot read {path}: {e}"))
}

#[tauri::command]
fn save_file(path: String, moves: Vec<PointDto>) -> Result<usize, String> {
    let pts: Vec<_> = moves.into_iter().map(PointDto::to_point).collect();
    let count = pts.len();
    let text = format!("{}\n", record::format(&pts));
    std::fs::write(&path, text).map_err(|e| format!("cannot write {path}: {e}"))?;
    Ok(count)
}

#[tauri::command]
fn save_image(path: String, bytes: Vec<u8>) -> Result<(), String> {
    std::fs::write(&path, bytes).map_err(|e| format!("cannot write {path}: {e}"))
}

/// Each argument is a field of the frontend's IPC call.
#[allow(clippy::too_many_arguments)]
#[tauri::command]
fn start_search(
    state: State<'_, AppState>,
    moves: Vec<PointDto>,
    engine_kind: String,
    external_command: Option<String>,
    params: Option<ParamOverrides>,
    max_nodes: u64,
    time_ms: Option<u64>,
    on_report: Channel<EngineReportDto>,
) -> Result<u64, String> {
    let pts: Vec<_> = moves.into_iter().map(PointDto::to_point).collect();
    let game = Game::from_moves(&pts)?;
    let params = params.unwrap_or_default();
    let engine = match engine_kind.as_str() {
        "external" => EngineConfig::Engine {
            command: external_command.unwrap_or_default().trim().into(),
            multipv: params
                .get("multipv")
                .map_or(0, |&n| n.min(u32::MAX as u64) as u32),
            params: ParamOverrides::new(),
        },
        _ => EngineConfig::Engine {
            command: state.sidecar.clone(),
            multipv: 0,
            params,
        },
    };
    let job = Job {
        engine,
        board: game.board().clone(),
        turn: game.turn(),
        limits: Limits {
            max_nodes,
            time: time_ms.map(Duration::from_millis),
        },
    };
    let mut worker = state.worker.lock().map_err(|e| e.to_string())?;
    let id = worker.submit(
        job,
        Box::new(move |report| {
            let _ = on_report.send(report);
        }),
    );
    Ok(id)
}

#[tauri::command]
fn start_mate(
    state: State<'_, AppState>,
    moves: Vec<PointDto>,
    query: MateQueryDto,
    on_report: Channel<EngineReportDto>,
) -> Result<u64, String> {
    let pts: Vec<_> = moves.into_iter().map(PointDto::to_point).collect();
    let game = Game::from_moves(&pts)?;
    let job = Job {
        engine: EngineConfig::Mate(query),
        board: game.board().clone(),
        turn: game.turn(),
        limits: Limits {
            max_nodes: query.max_nodes.unwrap_or(u64::MAX),
            time: query.time_ms.map(Duration::from_millis),
        },
    };
    let mut worker = state.worker.lock().map_err(|e| e.to_string())?;
    let id = worker.submit(
        job,
        Box::new(move |report| {
            let _ = on_report.send(report);
        }),
    );
    Ok(id)
}

#[tauri::command]
fn stop_search(state: State<'_, AppState>) -> Result<(), String> {
    let mut worker = state.worker.lock().map_err(|e| e.to_string())?;
    worker.stop();
    Ok(())
}

/// Opens the RIF file at `path` (gzip-compressed or not) as the games
/// database, in place of any other.
#[tauri::command]
async fn database_open(
    state: State<'_, AppState>,
    path: String,
) -> Result<DatabaseInfoDto, String> {
    let bytes = std::fs::read(&path).map_err(|e| format!("cannot read {path}: {e}"))?;
    replace_database(&state, bytes).await
}

/// Opens a RIF file's bytes, sent as the request's raw body, as the games
/// database: where there is no path to read (the browser's file picker).
#[tauri::command]
async fn database_load(
    state: State<'_, AppState>,
    request: tauri::ipc::Request<'_>,
) -> Result<DatabaseInfoDto, String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err("the file's bytes were expected".into());
    };
    replace_database(&state, bytes.clone()).await
}

async fn replace_database(state: &AppState, bytes: Vec<u8>) -> Result<DatabaseInfoDto, String> {
    // The old database goes first, so that both are never in memory.
    *state.database.lock().map_err(|e| e.to_string())? = None;
    let db = tauri::async_runtime::spawn_blocking(move || Database::load(&bytes))
        .await
        .map_err(|e| e.to_string())??;
    let info = db.info();
    *state.database.lock().map_err(|e| e.to_string())? = Some(Arc::new(db));
    Ok(info)
}

fn current_database(state: &AppState) -> Result<Arc<Database>, String> {
    state
        .database
        .lock()
        .map_err(|e| e.to_string())?
        .clone()
        .ok_or_else(|| "no database is open".into())
}

#[tauri::command]
async fn database_search(
    state: State<'_, AppState>,
    query: DatabaseQueryDto,
) -> Result<DatabaseSearchDto, String> {
    let db = current_database(&state)?;
    tauri::async_runtime::spawn_blocking(move || db.search(&query))
        .await
        .map_err(|e| e.to_string())?
}

#[tauri::command]
fn database_suggest(
    state: State<'_, AppState>,
    text: String,
    limit: usize,
) -> Result<Vec<DatabaseSuggestionDto>, String> {
    Ok(current_database(&state)?.suggest(&text, limit))
}

#[tauri::command]
async fn database_game(
    state: State<'_, AppState>,
    index: u32,
    position: Option<Vec<PointDto>>,
) -> Result<DatabaseGameDto, String> {
    let db = current_database(&state)?;
    db.game(index, position.as_deref())
}

#[tauri::command]
fn database_close(state: State<'_, AppState>) -> Result<(), String> {
    *state.database.lock().map_err(|e| e.to_string())? = None;
    Ok(())
}

/// The bundled engine: `QUINTET_AI_ENGINE` if set, else the sidecar next
/// to this executable, where Tauri puts it.
fn sidecar_path() -> PathBuf {
    if let Some(path) = std::env::var_os("QUINTET_AI_ENGINE") {
        return path.into();
    }
    let exe = std::env::current_exe().unwrap_or_default();
    let dir = exe.parent().map(PathBuf::from).unwrap_or_default();
    dir.join(format!("{SIDECAR}{}", std::env::consts::EXE_SUFFIX))
}

fn parse_cli_args() -> StartupArgs {
    let mut out = StartupArgs::default();
    let mut args = std::env::args().skip(1);
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "--moves" => out.moves = args.next(),
            "--open" => out.open = args.next(),
            "--external" => out.external = args.next(),
            "--preset" => out.preset = args.next(),
            "--overlay" => out.overlay = args.next(),
            _ => {}
        }
    }
    out
}
