//! A piskvork engine run as a child process and driven over its stdin /
//! stdout. A reader thread keeps the child's stdout drained, so waiting is
//! a timeout on a channel rather than a blocking read.

use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::mpsc::{Receiver, RecvTimeoutError, channel};
use std::thread;
use std::time::{Duration, Instant};

pub struct EngineProcess {
    pub name: String,
    child: Child,
    stdin: ChildStdin,
    lines: Receiver<String>,
}

/// Why [`EngineProcess::read_line`] returned no line.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NoLine {
    Timeout,
    Died,
}

impl EngineProcess {
    /// Spawns `command`: the path of an existing file (which may contain
    /// spaces) run with no arguments, or else a program followed by
    /// arguments, whitespace separated. The working directory is the
    /// program's directory when a path is given, so that engines like Rapfi
    /// find their config files.
    pub fn spawn(command: &str) -> std::io::Result<Self> {
        let whole = command.trim();
        let (program, args): (&str, Vec<&str>) = if Path::new(whole).is_file() {
            (whole, Vec::new())
        } else {
            let mut parts = command.split_whitespace();
            let program = parts.next().ok_or(std::io::ErrorKind::InvalidInput)?;
            (program, parts.collect())
        };
        // A path (as opposed to a bare program name) is made absolute so
        // that it still resolves after changing the working directory.
        let program: PathBuf =
            if program.contains(std::path::MAIN_SEPARATOR) || program.contains('/') {
                std::fs::canonicalize(program)?
            } else {
                program.into()
            };
        let mut cmd = Command::new(&program);
        cmd.args(args)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::inherit());
        if let Some(dir) = program.parent().filter(|d| !d.as_os_str().is_empty()) {
            cmd.current_dir(dir);
        }
        let mut child = cmd.spawn()?;
        let stdin = child.stdin.take().unwrap();
        let stdout = child.stdout.take().unwrap();
        let (tx, rx) = channel();
        thread::spawn(move || {
            for line in BufReader::new(stdout).lines() {
                match line {
                    Ok(l) => {
                        if tx.send(l).is_err() {
                            break;
                        }
                    }
                    Err(_) => break,
                }
            }
        });
        let name = program
            .file_name()
            .unwrap_or(program.as_os_str())
            .to_string_lossy()
            .into_owned();
        Ok(Self {
            name,
            child,
            stdin,
            lines: rx,
        })
    }

    /// Waits until the engine will take the next command.
    ///
    /// Rapfi answers the move from its search thread and only then drops
    /// its "thinking" flag; a command that arrives in between is swallowed
    /// token by token, so the *next* token is read as a command and the
    /// engine answers `ERROR Unknown command: TIMEOUT_TURN` instead of
    /// searching (`Rapfi/command/gomocup.cpp`, `runProtocol`). One
    /// position per second is enough to hit that window, so before each
    /// search we send `ABOUT` until it is answered. Leftover output from
    /// the last search (and an engine that ignores `ABOUT`) is waited out
    /// rather than treated as a failure.
    pub fn wait_until_ready(&mut self) {
        let deadline = Instant::now() + Duration::from_secs(5);
        while Instant::now() < deadline {
            if self.send("ABOUT").is_err() {
                return;
            }
            match self.read_line(Duration::from_millis(100)) {
                Ok(line) if line.contains("name=") => return,
                Ok(_) => {}
                Err(NoLine::Timeout) => {}
                Err(NoLine::Died) => return,
            }
        }
    }

    /// The next line the engine prints, whatever it is, within `timeout`.
    /// For a caller that wants to see the engine's `MESSAGE` lines as they
    /// come (a GUI showing its thinking) rather than wait for the move.
    pub fn read_line(&mut self, timeout: Duration) -> Result<String, NoLine> {
        match self.lines.recv_timeout(timeout) {
            Ok(line) => Ok(line.trim().to_string()),
            Err(RecvTimeoutError::Timeout) => Err(NoLine::Timeout),
            Err(RecvTimeoutError::Disconnected) => Err(NoLine::Died),
        }
    }

    /// Waits for `OK` (after `START`), returning any error text.
    pub fn wait_ok(&mut self, timeout: Duration) -> Result<(), String> {
        let deadline = Instant::now() + timeout;
        loop {
            let remaining = deadline.saturating_duration_since(Instant::now());
            match self.lines.recv_timeout(remaining) {
                Ok(line) => {
                    let line = line.trim();
                    if line.eq_ignore_ascii_case("OK") {
                        return Ok(());
                    }
                    if let Some(msg) = line.strip_prefix("ERROR") {
                        return Err(msg.trim().to_string());
                    }
                }
                Err(RecvTimeoutError::Timeout) => return Err("timeout waiting for OK".into()),
                Err(RecvTimeoutError::Disconnected) => return Err("engine died".into()),
            }
        }
    }

    pub fn send(&mut self, line: &str) -> Result<(), String> {
        writeln!(self.stdin, "{line}")
            .and_then(|_| self.stdin.flush())
            .map_err(|e| format!("{}: cannot write {line:?}: {e}", self.name))
    }
}

impl Drop for EngineProcess {
    fn drop(&mut self) {
        let _ = self.send("END");
        let _ = self.child.wait();
    }
}
