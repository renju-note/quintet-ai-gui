//! Background native worker thread for Tauri v2 desktop builds.
//!
//! Runs a piskvork engine (the bundled sidecar or an external one, kept
//! alive between searches) or a direct call of quintet's mate solver off the
//! UI thread, streaming [`EngineReportDto`] messages through a callback
//! supplied per job.

use crate::external::{Event, External, Request};
use quintet::board::{Board, Player};
use quintet_ai_app_core::mate::{self, MateQueryDto};
use quintet_ai_app_core::{EngineReportDto, ParamOverrides, RootMoveDto};
use quintet_ai_protocol::Hello;
use std::collections::HashMap;
use std::sync::Arc;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::mpsc::{Sender, channel};
use std::thread::JoinHandle;
use std::time::{Duration, Instant};

/// An external engine's single root moves are passed on at most this often.
pub const ROOT_MOVES_INTERVAL: Duration = Duration::from_millis(100);

pub enum EngineConfig {
    /// A piskvork engine's command, the root moves to search exactly
    /// (`multipv`; Rapfi alone takes it) and the parameters (`QAI` engines
    /// alone take them).
    Engine {
        command: String,
        multipv: u32,
        params: ParamOverrides,
    },
    Mate(MateQueryDto),
}

pub struct Limits {
    pub max_nodes: u64,
    pub time: Option<Duration>,
}

pub struct Job {
    pub engine: EngineConfig,
    pub board: Board,
    pub turn: Player,
    pub limits: Limits,
}

type ReportSink = Box<dyn Fn(EngineReportDto) + Send + 'static>;

enum Message {
    Run {
        id: u64,
        job: Box<Job>,
        stop: Arc<AtomicBool>,
        sink: ReportSink,
    },
    Quit,
}

pub struct Worker {
    tx: Sender<Message>,
    handle: Option<JoinHandle<()>>,
    next_id: u64,
    current: Option<(u64, Arc<AtomicBool>)>,
}

impl Worker {
    /// Starts the thread and connects the bundled engine, `sidecar`:
    /// returns its answer to `QAI HELLO` (or why there is none).
    pub fn spawn(sidecar: String) -> (Self, Result<Hello, String>) {
        let (tx, rx) = channel::<Message>();
        let (hello_tx, hello_rx) = channel();
        let handle = std::thread::Builder::new()
            .name("engine".into())
            .spawn(move || {
                let mut engines: HashMap<String, External> = HashMap::new();
                let hello = connect_sidecar(&sidecar, &mut engines);
                let _ = hello_tx.send(hello);
                while let Ok(Message::Run {
                    id,
                    job,
                    stop,
                    sink,
                }) = rx.recv()
                {
                    run_job(id, *job, &stop, &*sink, &mut engines);
                }
            })
            .expect("spawn engine thread");
        let hello = hello_rx
            .recv()
            .unwrap_or_else(|_| Err("the engine thread ended".into()));
        let worker = Self {
            tx,
            handle: Some(handle),
            next_id: 1,
            current: None,
        };
        (worker, hello)
    }

    pub fn submit(&mut self, job: Job, sink: ReportSink) -> u64 {
        self.stop();
        let id = self.next_id;
        self.next_id += 1;
        let stop = Arc::new(AtomicBool::new(false));
        self.current = Some((id, stop.clone()));
        let _ = self.tx.send(Message::Run {
            id,
            job: Box::new(job),
            stop,
            sink,
        });
        id
    }

    pub fn stop(&mut self) {
        if let Some((_, stop)) = &self.current {
            stop.store(true, Ordering::Relaxed);
        }
    }
}

impl Drop for Worker {
    fn drop(&mut self) {
        self.stop();
        let _ = self.tx.send(Message::Quit);
        if let Some(handle) = self.handle.take() {
            let _ = handle.join();
        }
    }
}

fn connect_sidecar(
    command: &str,
    engines: &mut HashMap<String, External>,
) -> Result<Hello, String> {
    let engine = External::connect(command)?;
    let hello = engine
        .hello
        .clone()
        .ok_or_else(|| format!("{command} does not speak the QAI extension"))?;
    engines.insert(command.to_string(), engine);
    Ok(hello)
}

fn run_job(
    id: u64,
    job: Job,
    stop: &AtomicBool,
    sink: &dyn Fn(EngineReportDto),
    engines: &mut HashMap<String, External>,
) {
    let start = Instant::now();
    match &job.engine {
        EngineConfig::Mate(query) => {
            let deadline = job.limits.time.map(|t| start + t);
            let should_stop = move || {
                stop.load(Ordering::Relaxed) || deadline.is_some_and(|d| Instant::now() >= d)
            };
            let (answer, nodes) = mate::solve(&job.board, query, &should_stop);
            sink(EngineReportDto::Mate {
                id,
                query: *query,
                answer,
                nodes,
                elapsed_ms: start.elapsed().as_millis() as u64,
            });
        }
        EngineConfig::Engine {
            command,
            multipv,
            params,
        } => {
            let mut progress = ProgressForwarder::new(id, start, sink);
            let request = Request {
                board: &job.board,
                turn: job.turn,
                time: job.limits.time,
                max_nodes: job.limits.max_nodes,
                params,
            };
            let result = search(command, *multipv, &request, stop, engines, &mut progress);
            progress.flush();
            match result {
                Ok(result) => sink(EngineReportDto::Done {
                    id,
                    result,
                    elapsed_ms: start.elapsed().as_millis() as u64,
                }),
                Err(error) => sink(EngineReportDto::Failed { id, error }),
            }
        }
    }
}

/// Searches with the engine `command`, connecting it first if it is not
/// running; an engine that fails is dropped, to be started afresh.
fn search(
    command: &str,
    multipv: u32,
    request: &Request<'_>,
    stop: &AtomicBool,
    engines: &mut HashMap<String, External>,
    progress: &mut ProgressForwarder<'_>,
) -> Result<quintet_ai_app_core::SearchResultDto, String> {
    if !engines.contains_key(command) {
        engines.insert(command.to_string(), External::connect(command)?);
    }
    let engine = engines.get_mut(command).unwrap();
    engine.set_multipv(multipv);
    let stop_now = || stop.load(Ordering::Relaxed);
    let result = engine.search(request, &stop_now, &mut |e| progress.send(e));
    if result.is_err() {
        engines.remove(command);
    }
    result
}

struct ProgressForwarder<'a> {
    id: u64,
    start: Instant,
    sink: &'a dyn Fn(EngineReportDto),
    root_moves: Vec<RootMoveDto>,
    sent: Instant,
    fresh: bool,
}

impl<'a> ProgressForwarder<'a> {
    fn new(id: u64, start: Instant, sink: &'a dyn Fn(EngineReportDto)) -> Self {
        Self {
            id,
            start,
            sink,
            root_moves: vec![],
            sent: start,
            fresh: false,
        }
    }

    fn send(&mut self, e: Event) {
        let elapsed_ms = self.start.elapsed().as_millis() as u64;
        match e {
            Event::Root(analysis, _) => (self.sink)(EngineReportDto::Root {
                id: self.id,
                analysis,
                elapsed_ms,
            }),
            Event::RootMoves(moves) => {
                self.fresh = false;
                self.root_moves = moves.clone();
                (self.sink)(EngineReportDto::RootMoves { id: self.id, moves });
            }
            Event::RootMove(m) => {
                match self.root_moves.iter_mut().find(|r| r.point == m.point) {
                    Some(r) => *r = m,
                    None => self.root_moves.push(m),
                }
                self.fresh = true;
                let now = Instant::now();
                if now - self.sent >= ROOT_MOVES_INTERVAL {
                    self.sent = now;
                    self.flush();
                }
            }
            Event::Iteration(result, _) => {
                self.flush();
                (self.sink)(EngineReportDto::Progress {
                    id: self.id,
                    result,
                    elapsed_ms,
                });
            }
        }
    }

    fn flush(&mut self) {
        if self.fresh {
            self.fresh = false;
            (self.sink)(EngineReportDto::RootMoves {
                id: self.id,
                moves: self.root_moves.clone(),
            });
        }
    }
}
