import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  DEFAULT_MATE_FORM,
  MatePanel,
  mateQueryOf,
  type MateForm,
} from "@/components/analysis/MatePanel";
import { PositionSummary } from "@/components/analysis/PositionSummary";
import { RootMovesTable } from "@/components/analysis/RootMovesTable";
import { BoardControls } from "@/components/board/BoardControls";
import { BoardView, type BoardColor } from "@/components/board/BoardView";
import {
  PasteMovesDialog,
  PickGameDialog,
} from "@/components/file/FileDialogs";
import { SessionPanel } from "@/components/session/SessionPanel";
import { SettingsPanel } from "@/components/settings/SettingsPanel";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { getEngineClient } from "@/engine";
import {
  boardPresetOf,
  computeOverlayContent,
  engineDisplayName,
  mateFinishSegments,
  movesKey,
  type AnalysisState,
  type BoardOverlay,
  type EngineParamDto,
  type EngineReportDto,
  type GameSnapshotDto,
  playerFromPreset,
  playerLimits,
  type PlayerSettings,
  type MateQueryDto,
  type MateRun,
  type PlayerDto,
  type PointDto,
  type PresetDto,
  type RecordDto,
  resultWinRate,
  type SearchResultDto,
  shownPresets,
} from "@/engine/types";
import { downloadBlob, svgToPng } from "@/lib/image";
import { useMediaQuery } from "@/lib/use-media-query";

interface ThinkingState {
  seq: number;
  /** A search by an engine, or a direct call of quintet's mate solver. */
  kind: "search" | "mate";
  since: number;
  engine: string;
  ply: number;
  turn: PlayerDto;
  moves: PointDto[];
  autoPlay: boolean;
  /** The search's time limit, or `null` for none. */
  timeMs: number | null;
  /** In Auto mode, a move found before the search is stopped is not played:
   * the player has no limits (`analyze`). */
  holdMove: boolean;
}

const EMPTY_GAME: GameSnapshotDto = {
  stones: [],
  moves: [],
  allMoves: [],
  ply: 0,
  turn: "black",
  lastMove: null,
  forbiddens: [],
  fourBlock: null,
  outcome: null,
  canUndo: false,
  canRedo: false,
};

const DEFAULT_EXTERNAL_COMMAND = "";

/** Until the presets arrive: the "analyze" preset's numbers. */
const INITIAL_PLAYER: PlayerSettings = {
  engine: "alphabeta",
  externalCommand: DEFAULT_EXTERNAL_COMMAND,
  turnMs: 0,
  fraction: 0.9,
  maxNodes: 0,
  timePreset: "analyze",
  params: { multipv: 225 },
};

/** H8, the centre: the built-in engine's first move on the empty board. */
const OPENING_MOVE: PointDto = { x: 7, y: 7 };

function sideIndex(turn: "black" | "white"): 0 | 1 {
  return turn === "black" ? 0 : 1;
}

/** A player without a time limit or node cap (`analyze`): its search runs
 * until stopped, so one that ends by itself (a mate found) is not played in
 * Auto mode; the move waits for Play now. */
function analyzesOnly(s: PlayerSettings): boolean {
  const { maxNodes, timeMs } = playerLimits(s);
  return timeMs === null && maxNodes === 0;
}

/** How far above the board's bottom edge toasts sit. */
const TOAST_INSET = 16;

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

export function App() {
  const client = useMemo(() => getEngineClient(), []);

  const [game, setGame] = useState<GameSnapshotDto>(EMPTY_GAME);
  const [presets, setPresets] = useState<PresetDto[]>([]);
  const [engineParams, setEngineParams] = useState<EngineParamDto[]>([]);
  const [players, setPlayers] = useState<[PlayerSettings, PlayerSettings]>([
    INITIAL_PLAYER,
    INITIAL_PLAYER,
  ]);
  const [tab, setTab] = useState("engine");
  /** The per-colour settings, opened by "Custom" in the time control menu. */
  const [settingsOpen, setSettingsOpen] = useState(false);
  const portrait = useMediaQuery("(orientation: portrait)");
  /** The candidate hovered in the Engine tab. */
  const [candidateFocus, setCandidateFocus] = useState<PointDto | null>(null);
  /** The board point under the cursor: its row in the candidate table is
   * pointed out. */
  const [boardHover, setBoardHover] = useState<PointDto | null>(null);
  const [enginePlays, setEnginePlaysState] = useState<[boolean, boolean]>([
    false,
    false,
  ]);
  const [thinking, setThinking] = useState<ThinkingState | null>(null);
  const [thinkingElapsedSec, setThinkingElapsedSec] = useState<number | null>(
    null,
  );
  const [analyses, setAnalyses] = useState<AnalysisState[]>([]);
  /** The latest quintet call of the Mate tab. */
  const [mateRun, setMateRun] = useState<MateRun | null>(null);
  /** Its mate is shown on the board while its card is hovered or pinned. */
  const [mateHovered, setMateHovered] = useState(false);
  const [matePinned, setMatePinned] = useState(false);
  const [mateForm, setMateForm] = useState<MateForm>(DEFAULT_MATE_FORM);
  const [evalHistory, setEvalHistory] = useState<Record<string, number>>({});
  const [overlay, setOverlay] = useState<BoardOverlay>("eval");
  const [showNumbers, setShowNumbers] = useState(true);
  const [showForbiddens, setShowForbiddens] = useState(true);
  const [boardColor, setBoardColor] = useState<BoardColor>("kaya");
  const [status, setStatus] = useState("");
  const [movesText, setMovesText] = useState("");
  const [records, setRecords] = useState<RecordDto[]>([]);
  const [pasteOpen, setPasteOpen] = useState(false);
  /** The browser's file picker, for File > Open off the desktop app. */
  const fileInputRef = useRef<HTMLInputElement>(null);

  /** Wraps the board, whose SVG Screenshot renders. */
  const boardRef = useRef<HTMLDivElement>(null);
  /** Where the board is in the viewport: toasts show over it, centered,
   * just above its bottom edge. */
  const [boardBox, setBoardBox] = useState<{
    centerX: number;
    bottomGap: number;
  } | null>(null);
  useEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    const measure = () => {
      const rect = board.getBoundingClientRect();
      setBoardBox({
        centerX: rect.left + rect.width / 2,
        bottomGap: window.innerHeight - rect.bottom,
      });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(board);
    window.addEventListener("resize", measure);
    // A scrolled container (or page) may move the board.
    window.addEventListener("scroll", measure, true);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", measure, true);
    };
  }, []);
  const searchSeqRef = useRef(0);
  const inFlightMoveRef = useRef(false);
  const enginePlaysRef = useRef<[boolean, boolean]>([false, false]);
  const thinkingRef = useRef<ThinkingState | null>(null);
  const gameRef = useRef<GameSnapshotDto>(game);
  gameRef.current = game;

  const setEnginePlays = useCallback(
    (
      next:
        | [boolean, boolean]
        | ((prev: [boolean, boolean]) => [boolean, boolean]),
    ) => {
      setEnginePlaysState((prev) => {
        const resolved = typeof next === "function" ? next(prev) : next;
        enginePlaysRef.current = resolved;
        return resolved;
      });
    },
    [],
  );

  // Tick elapsed timer while thinking.
  useEffect(() => {
    if (!thinking) {
      setThinkingElapsedSec(null);
      return;
    }
    const update = () =>
      setThinkingElapsedSec((performance.now() - thinking.since) / 1000);
    update();
    const timer = window.setInterval(update, 100);
    return () => window.clearInterval(timer);
  }, [thinking]);

  const stopSearch = useCallback(async () => {
    searchSeqRef.current += 1;
    inFlightMoveRef.current = false;
    thinkingRef.current = null;
    setThinking(null);
    await client.stopSearch();
  }, [client]);

  const stopAutoPlay = useCallback(() => {
    enginePlaysRef.current = [false, false];
    setEnginePlaysState([false, false]);
    if (thinkingRef.current?.autoPlay) {
      void stopSearch();
    }
  }, [stopSearch]);

  const applyPlayMove = useCallback(
    async (p: PointDto) => {
      // Mark the move in flight before the stop yields: stopping clears
      // `thinking`, and the auto-play effect must not start a search on the
      // old position in the render that follows.
      const stopping = stopSearch();
      inFlightMoveRef.current = true;
      const seq = searchSeqRef.current;
      await stopping;
      try {
        const next = await client.playMove(gameRef.current.moves, p.x, p.y);
        if (searchSeqRef.current === seq) {
          gameRef.current = next;
          setGame(next);
          setStatus("");
        }
      } catch (err) {
        if (searchSeqRef.current === seq) {
          setStatus(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (searchSeqRef.current === seq) {
          inFlightMoveRef.current = false;
        }
      }
    },
    [client, stopSearch],
  );

  const navigateToPly = useCallback(
    async (targetPly: number) => {
      stopAutoPlay();
      await stopSearch();
      const clamped = Math.max(
        0,
        Math.min(gameRef.current.allMoves.length, targetPly),
      );
      try {
        const next = await client.gameSnapshot(
          gameRef.current.allMoves,
          clamped,
        );
        gameRef.current = next;
        setGame(next);
        setStatus("");
      } catch (err) {
        setStatus(err instanceof Error ? err.message : String(err));
      }
    },
    [client, stopAutoPlay, stopSearch],
  );

  const handleReport = useCallback(
    (seq: number, report: EngineReportDto) => {
      const currentThinking = thinkingRef.current;
      if (!currentThinking || currentThinking.seq !== seq) return;
      const { ply, engine, moves } = currentThinking;

      if (report.kind === "failed") {
        setAnalyses((prev) => prev.filter((a) => a.engine !== engine));
        thinkingRef.current = null;
        setThinking(null);
        setStatus(report.error);
        return;
      }

      if (report.kind === "mate") {
        setMateRun({
          movesKey: movesKey(moves),
          ply,
          turn: currentThinking.turn,
          query: report.query,
          answer: report.answer,
          nodes: report.nodes,
          elapsedMs: report.elapsedMs,
        });
        // A mate found goes on the board at once; a click on its card takes
        // it off.
        setMatePinned(report.answer.status === "found");
        thinkingRef.current = null;
        setThinking(null);
        return;
      }

      const recordEval = (result: SearchResultDto, a: AnalysisState) => {
        const winRate = resultWinRate(result, a.root?.analysis);
        if (winRate === null) return;
        const turn = a.turn;
        const black = turn === "black" ? winRate : 1 - winRate;
        setEvalHistory((prev) => ({ ...prev, [movesKey(moves)]: black }));
      };

      setAnalyses((prev) =>
        prev.map((a) => {
          if (a.engine !== engine || a.ply !== ply) return a;
          switch (report.kind) {
            case "root":
              return {
                ...a,
                root: {
                  analysis: report.analysis,
                  elapsedMs: report.elapsedMs,
                },
              };
            case "rootMoves":
              return { ...a, rootMoves: report.moves };
            case "progress":
              recordEval(report.result, a);
              return {
                ...a,
                iterations: [
                  ...a.iterations,
                  { result: report.result, elapsedMs: report.elapsedMs },
                ],
              };
            case "done":
              recordEval(report.result, a);
              return {
                ...a,
                done: { result: report.result, elapsedMs: report.elapsedMs },
              };
            default:
              return a;
          }
        }),
      );

      if (report.kind === "done") {
        if (
          currentThinking.autoPlay &&
          ply === gameRef.current.ply &&
          !currentThinking.holdMove
        ) {
          const best = report.result.best;
          if (best) {
            inFlightMoveRef.current = true;
            const play = () => {
              if (searchSeqRef.current !== seq) return;
              void client
                .playMove(moves, best.x, best.y)
                .then((next) => {
                  if (searchSeqRef.current !== seq) return;
                  gameRef.current = next;
                  inFlightMoveRef.current = false;
                  thinkingRef.current = null;
                  setGame(next);
                  setThinking(null);
                  setStatus("");
                })
                .catch((err) => {
                  if (searchSeqRef.current !== seq) return;
                  inFlightMoveRef.current = false;
                  thinkingRef.current = null;
                  setThinking(null);
                  setStatus(err instanceof Error ? err.message : String(err));
                });
            };
            // A search that ends early (a mate found) still takes its time:
            // the move is played when the time is up.
            const waitMs =
              currentThinking.timeMs === null
                ? 0
                : currentThinking.since +
                  currentThinking.timeMs -
                  performance.now();
            if (waitMs > 0) {
              window.setTimeout(play, waitMs);
            } else {
              play();
            }
            return;
          }
          setStatus("engine found no move");
        }
        thinkingRef.current = null;
        setThinking(null);
      }
    },
    [client],
  );

  const startSearch = useCallback(
    async (autoPlay: boolean) => {
      const g = gameRef.current;
      if (g.outcome !== null) return;
      const player = players[sideIndex(g.turn)];
      const name = engineDisplayName(player);
      const { maxNodes, timeMs } = playerLimits(player);

      const seq = ++searchSeqRef.current;
      const nextThinking: ThinkingState = {
        seq,
        kind: "search",
        since: performance.now(),
        engine: name,
        ply: g.ply,
        turn: g.turn,
        moves: [...g.moves],
        autoPlay,
        timeMs,
        holdMove: analyzesOnly(player),
      };
      thinkingRef.current = nextThinking;
      setThinking(nextThinking);

      setAnalyses((prev) => [
        ...prev.filter((a) => a.engine !== name),
        {
          ply: g.ply,
          turn: g.turn,
          engine: name,
          multipv: (player.params.multipv ?? 0) > 1,
          root: null,
          rootMoves: [],
          iterations: [],
          done: null,
        },
      ]);

      try {
        await client.startSearch(
          {
            moves: g.moves,
            engineKind: player.engine,
            externalCommand: player.externalCommand,
            params: player.params,
            maxNodes,
            timeMs,
          },
          (report) => handleReport(seq, report),
        );
      } catch (err) {
        if (thinkingRef.current?.seq === seq) {
          thinkingRef.current = null;
          setThinking(null);
          setStatus(err instanceof Error ? err.message : String(err));
        }
      }
    },
    [client, handleReport, players],
  );

  const startMate = useCallback(
    async (query: MateQueryDto) => {
      const g = gameRef.current;
      if (g.outcome !== null) return;
      const seq = ++searchSeqRef.current;
      const nextThinking: ThinkingState = {
        seq,
        kind: "mate",
        since: performance.now(),
        engine: "quintet",
        ply: g.ply,
        turn: g.turn,
        moves: [...g.moves],
        autoPlay: false,
        timeMs: null,
        holdMove: false,
      };
      thinkingRef.current = nextThinking;
      setThinking(nextThinking);
      try {
        await client.startMate({ moves: g.moves, query }, (report) =>
          handleReport(seq, report),
        );
      } catch (err) {
        if (thinkingRef.current?.seq === seq) {
          thinkingRef.current = null;
          setThinking(null);
          setStatus(err instanceof Error ? err.message : String(err));
        }
      }
    },
    [client, handleReport],
  );

  const loadRecord = useCallback(
    async (rec: RecordDto) => {
      stopAutoPlay();
      await stopSearch();
      try {
        const next = await client.gameSnapshot(rec.moves, rec.moves.length);
        gameRef.current = next;
        setGame(next);
        setAnalyses([]);
        setMateRun(null);
        setMatePinned(false);
        setStatus(`loaded ${next.ply} moves (${rec.label})`);
        return next;
      } catch (err) {
        setStatus(
          `cannot load ${rec.label}: ${err instanceof Error ? err.message : String(err)}`,
        );
        return null;
      }
    },
    [client, stopAutoPlay, stopSearch],
  );

  /** Loads the game in `text`; with several games, offers them to pick
   * from and gives `"pick"`. */
  const loadText = useCallback(
    async (text: string): Promise<GameSnapshotDto | "pick" | null> => {
      const parsed = await client.parseRecords(text);
      if (parsed.length === 0) {
        if (text.trim() === "") {
          return loadRecord({ label: "empty board", moves: [] });
        }
        setStatus("cannot load: no moves found");
        return null;
      }
      if (parsed.length === 1) {
        setRecords([]);
        return loadRecord(parsed[0]);
      }
      setRecords(parsed);
      return "pick";
    },
    [client, loadRecord],
  );

  // Initial load: presets + CLI / URL startup options.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [loadedPresets, loadedParams, startup] = await Promise.all([
          client.listPresets().then(shownPresets),
          client.listEngineParams(),
          client.getStartupArgs(),
        ]);
        if (cancelled) return;
        setPresets(loadedPresets);
        setEngineParams(loadedParams);
        let activePreset = loadedPresets[0] ?? null;
        if (startup.preset) {
          const found = loadedPresets.find((p) => p.name === startup.preset);
          if (found) activePreset = found;
        }
        if (activePreset) {
          const player = playerFromPreset(
            activePreset,
            startup.external ?? DEFAULT_EXTERNAL_COMMAND,
          );
          if (startup.external) player.engine = "external";
          setPlayers([player, { ...player }]);
        }

        if (startup.overlay) {
          const valid: BoardOverlay[] = [
            "none",
            "eval",
            "pv",
            "candidates",
          ];
          if (valid.includes(startup.overlay as BoardOverlay)) {
            setOverlay(startup.overlay as BoardOverlay);
          }
        }

        if (startup.moves) {
          setMovesText(startup.moves);
          await loadText(startup.moves);
        } else if (startup.open && client.openFile) {
          const content = await client.openFile(startup.open);
          await loadText(content);
        }
      } catch (err) {
        if (!cancelled) {
          setStatus(err instanceof Error ? err.message : String(err));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // Run once on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Advance engine auto-play whenever idle and it's an engine-controlled side's turn.
  useEffect(() => {
    if (game.outcome !== null) {
      if (enginePlays[0] || enginePlays[1]) {
        setEnginePlays([false, false]);
      }
      return;
    }
    const sideIdx = sideIndex(game.turn);
    if (
      !thinking &&
      !thinkingRef.current &&
      !inFlightMoveRef.current &&
      enginePlays[sideIdx] &&
      enginePlaysRef.current[sideIdx] &&
      !players[sideIdx].manual
    ) {
      // On the empty board the built-in engine opens at H8 at once, whatever
      // its time control: there is nothing to search.
      if (game.moves.length === 0 && players[sideIdx].engine === "alphabeta") {
        void applyPlayMove(OPENING_MOVE);
        return;
      }
      const name = engineDisplayName(players[sideIdx]);
      const existing = analyses.find(
        (a) => a.engine === name && a.ply === game.ply,
      );
      const best = existing?.done?.result.best;
      if (best) {
        // Without limits the found move waits for Play now.
        if (!analyzesOnly(players[sideIdx])) void applyPlayMove(best);
      } else {
        void startSearch(true);
      }
    }
  }, [
    analyses,
    applyPlayMove,
    enginePlays,
    game,
    players,
    setEnginePlays,
    startSearch,
    thinking,
  ]);

  // A colour switched to Manual while the engine searches for it: stop.
  useEffect(() => {
    const t = thinkingRef.current;
    if (t?.autoPlay && players[sideIndex(t.turn)].manual) {
      void stopSearch();
    }
  }, [players, stopSearch]);

  // Keyboard navigation shortcuts.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowLeft" && gameRef.current.canUndo) {
        e.preventDefault();
        void navigateToPly(gameRef.current.ply - 1);
      } else if (e.key === "ArrowRight" && gameRef.current.canRedo) {
        e.preventDefault();
        void navigateToPly(gameRef.current.ply + 1);
      } else if (e.key === "Home" && gameRef.current.canUndo) {
        e.preventDefault();
        void navigateToPly(0);
      } else if (e.key === "End" && gameRef.current.canRedo) {
        e.preventDefault();
        void navigateToPly(gameRef.current.allMoves.length);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [navigateToPly]);

  const currentAnalysis = useMemo(
    () => [...analyses].reverse().find((a) => a.ply === game.ply),
    [analyses, game.ply],
  );

  const currentKey = movesKey(game.moves);
  const shownMateRun =
    tab === "mate" &&
    (mateHovered || matePinned) &&
    mateRun?.movesKey === currentKey
      ? mateRun
      : undefined;

  /** The Mate tab shows no overlay: only its own mate, when hovered or pinned. */
  const shownOverlay: BoardOverlay = tab === "mate" ? "none" : overlay;
  const { line, marks, lineFirst } = useMemo(
    () =>
      computeOverlayContent(
        shownOverlay,
        currentAnalysis,
        shownMateRun,
        game.turn,
        game.fourBlock,
      ),
    [shownOverlay, currentAnalysis, shownMateRun, game.turn, game.fourBlock],
  );
  const mateFinish = useMemo(
    () =>
      shownMateRun?.answer.status === "found"
        ? mateFinishSegments(
            game.stones,
            shownMateRun.answer.path,
            shownMateRun.query.attacker,
            shownMateRun.answer.end,
          )
        : [],
    [shownMateRun, game.stones],
  );

  /** Entering the Mate tab stops the engine: Solve takes Start's place there.
   * Leaving it takes its mate off the board. */
  const changeTab = (next: string) => {
    if (next === "mate" && tab !== "mate") {
      stopAutoPlay();
      if (thinkingRef.current?.kind === "search") void stopSearch();
    }
    setTab(next);
    setMateHovered(false);
    setMatePinned(false);
  };

  const autoPlaying = enginePlays[0] && enginePlays[1];
  /** The colours the engine plays in Auto mode: those not set to Manual. */
  const engineSides: [boolean, boolean] = [
    !players[0].manual,
    !players[1].manual,
  ];

  /** In Auto mode, the best move so far of the engine to move: its finished
   * search's, or else its latest iteration's. */
  const playNowMove = useMemo(() => {
    if (!autoPlaying || game.outcome !== null) return null;
    const player = players[sideIndex(game.turn)];
    if (player.manual) return null;
    const name = engineDisplayName(player);
    const a = analyses.find((x) => x.engine === name && x.ply === game.ply);
    return a?.done?.result.best ?? a?.iterations.at(-1)?.result.best ?? null;
  }, [analyses, autoPlaying, game, players]);

  const mateQuery = mateQueryOf(mateForm, game.turn);
  const solveBlocked =
    game.outcome !== null
      ? "The game is over"
      : typeof mateQuery === "string"
        ? mateQuery
        : thinking !== null
          ? "Wait for the running search to end"
          : null;

  const humanToMove =
    game.outcome === null &&
    !(enginePlays[sideIndex(game.turn)] && engineSides[sideIndex(game.turn)]);

  const handleCopyMoves = async () => {
    try {
      const formatted = await client.formatMoves(game.moves);
      await navigator.clipboard.writeText(formatted);
      toast.success("Copied the moves");
    } catch (err) {
      toast.error("Could not copy the moves", { description: errorText(err) });
    }
  };

  /** File > Open: the system's open dialog, or the browser's file picker. */
  const handleOpenFile = async () => {
    if (!client.openGameFile) {
      fileInputRef.current?.click();
      return;
    }
    try {
      const text = await client.openGameFile();
      if (text !== null) await loadText(text);
    } catch (err) {
      toast.error("Could not open the file", { description: errorText(err) });
    }
  };

  /** File > Save: the system's save dialog, or a download. */
  const handleSaveFile = async () => {
    const name = "quintet-game.txt";
    try {
      if (client.saveGameFile) {
        const path = await client.saveGameFile(game.moves, name);
        if (path !== null) {
          toast.success("Saved the game", { description: path });
        }
      } else {
        const formatted = await client.formatMoves(game.moves);
        const blob = new Blob([`${formatted}\n`], { type: "text/plain" });
        downloadBlob(blob, name);
        toast.success("Saved the game", { description: name });
      }
    } catch (err) {
      toast.error("Could not save the game", { description: errorText(err) });
    }
  };

  /** Saves the board as shown, overlay and all, as a PNG. */
  const handleScreenshot = async () => {
    const svg = boardRef.current?.querySelector("svg");
    if (!svg) return;
    const name = "quintet-board.png";
    try {
      const png = await svgToPng(svg);
      if (client.saveImage) {
        const path = await client.saveImage(png, name);
        if (path !== null) {
          toast.success("Saved the screenshot", { description: path });
        }
      } else {
        downloadBlob(png, name);
        toast.success("Saved the screenshot", { description: name });
      }
    } catch (err) {
      toast.error("Could not save the screenshot", {
        description: errorText(err),
      });
    }
  };

  const handleDropFile = (e: React.DragEvent) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (!file) return;
    void file.text().then((txt) => loadText(txt));
  };

  return (
    <TooltipProvider>
      <div className="app-stage">
        <div
          className="app-frame mx-auto h-(--app-h) max-h-[720px] w-full max-w-[1280px] overflow-hidden portrait:flex portrait:max-h-none portrait:flex-col"
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDropFile}
        >
          {/* Portrait (phones and tablets held upright): the two areas stack, the
            board on top spanning the width and the tabs filling the rest. The
            page itself never scrolls: the board and its controls stay put and
            only the tab contents scroll. A page scrolled under the status bar
            would also get the system's blur on iOS. */}
          <main className="grid h-full w-full grid-cols-2 portrait:flex portrait:min-h-0 portrait:flex-1 portrait:flex-col">
            {/* Left area: Board + Controls sharing exact width. Its border divides
              it from the tabs: vertical beside them, horizontal above them. */}
            <section className="flex h-full min-h-0 flex-col items-center justify-center border-r p-4 portrait:h-auto portrait:shrink-0 portrait:border-r-0 portrait:border-b portrait:px-2 portrait:pb-3 portrait:pt-2">
              <div className="flex w-[min(600px,100%,calc(var(--app-h)-7.5rem))] flex-col gap-2 portrait:w-full">
                <div ref={boardRef}>
                  <BoardView
                    stones={game.stones}
                    lastMove={game.lastMove}
                    showNumbers={showNumbers}
                    boardColor={boardColor}
                    forbiddens={showForbiddens ? game.forbiddens : []}
                    line={line}
                    lineFirst={lineFirst}
                    lineStart={game.ply + (lineFirst === game.turn ? 1 : 2)}
                    highlightFirst={
                      shownOverlay === "pv" || shownMateRun !== undefined
                    }
                    finish={mateFinish}
                    marks={marks}
                    hoverStone={humanToMove ? game.turn : null}
                    focus={
                      candidateFocus && {
                        point: candidateFocus,
                        player: game.turn,
                      }
                    }
                    onPlay={(pt) => void applyPlayMove(pt)}
                    onHoverPoint={setBoardHover}
                  />
                </div>

                <BoardControls
                  canUndo={game.canUndo}
                  canRedo={game.canRedo}
                  showNumbers={showNumbers}
                  showForbiddens={showForbiddens}
                  boardColor={boardColor}
                  presets={presets}
                  preset={boardPresetOf(players, presets)}
                  overlay={overlay}
                  mate={
                    tab === "mate"
                      ? {
                          canSolve: solveBlocked === null,
                          solving: thinking?.kind === "mate",
                          solveBlocked,
                          onSolve: () => {
                            if (typeof mateQuery !== "string") {
                              void startMate(mateQuery);
                            }
                          },
                          onStop: () => void stopSearch(),
                        }
                      : null
                  }
                  autoPlaying={autoPlaying}
                  engineSides={engineSides}
                  canPlayNow={playNowMove !== null}
                  onReset={() => {
                    stopAutoPlay();
                    void stopSearch();
                    gameRef.current = EMPTY_GAME;
                    setGame(EMPTY_GAME);
                    setAnalyses([]);
                    setMateRun(null);
                    setMatePinned(false);
                    setStatus("");
                  }}
                  onFirst={() => void navigateToPly(0)}
                  onUndo={() => void navigateToPly(game.ply - 1)}
                  onRedo={() => void navigateToPly(game.ply + 1)}
                  onLast={() => void navigateToPly(game.allMoves.length)}
                  onToggleNumbers={() => setShowNumbers((v) => !v)}
                  onToggleForbiddens={() => setShowForbiddens((v) => !v)}
                  onSelectBoardColor={setBoardColor}
                  onSelectPreset={(p) =>
                    // A colour set to Manual stays so.
                    setPlayers((prev) => [
                      {
                        ...playerFromPreset(p, prev[0].externalCommand),
                        manual: prev[0].manual,
                      },
                      {
                        ...playerFromPreset(p, prev[1].externalCommand),
                        manual: prev[1].manual,
                      },
                    ])
                  }
                  // After the menu has closed and given focus back to its
                  // button, so that the dialog keeps the focus.
                  onSelectCustom={() =>
                    window.setTimeout(() => setSettingsOpen(true))
                  }
                  onStartAuto={() => setEnginePlays([true, true])}
                  onStopAuto={stopAutoPlay}
                  onPlayNow={() => {
                    if (playNowMove) void applyPlayMove(playNowMove);
                  }}
                  onSelectOverlay={setOverlay}
                  onCopyMoves={() => void handleCopyMoves()}
                  onScreenshot={() => void handleScreenshot()}
                  onOpenFile={() => void handleOpenFile()}
                  onSaveFile={() => void handleSaveFile()}
                  onPasteMoves={() => setPasteOpen(true)}
                />
              </div>
            </section>

            {/* Right area (640x720), below the board in portrait: Tabs */}
            <section className="flex h-full min-h-0 flex-col gap-4 overflow-hidden p-4 portrait:h-auto portrait:flex-1 portrait:px-2 portrait:pt-3">
              <Tabs
                value={tab}
                onValueChange={changeTab}
                className="min-h-0 flex-1"
              >
                <TabsList
                  variant="line"
                  className="w-full justify-start border-b p-0 [&_[data-slot=tabs-trigger]]:h-full [&_[data-slot=tabs-trigger]]:after:bottom-[-1px]"
                >
                  <TabsTrigger value="engine" className="w-20 flex-none">
                    Engine
                  </TabsTrigger>
                  <TabsTrigger value="mate" className="w-20 flex-none">
                    Mate
                  </TabsTrigger>
                  <TabsTrigger value="session" className="w-20 flex-none">
                    Session
                  </TabsTrigger>
                </TabsList>

                <TabsContent
                  value="engine"
                  // In portrait the space is short: the summary scrolls away
                  // with the table instead of squeezing it.
                  className="flex min-h-0 flex-col gap-4 overflow-hidden portrait:overflow-y-auto"
                >
                  <div className="shrink-0">
                    <PositionSummary current={currentAnalysis} />
                  </div>
                  <div className="min-h-0 flex-1 portrait:flex-none">
                    <RootMovesTable
                      rootMoves={analyses.at(-1)?.rootMoves ?? []}
                      multipv={analyses.at(-1)?.multipv ?? false}
                      onHoverMove={setCandidateFocus}
                      boardFocus={boardHover}
                    />
                  </div>
                </TabsContent>

                <TabsContent value="mate" className="min-h-0 overflow-y-auto">
                  <MatePanel
                    form={mateForm}
                    turn={game.turn}
                    runningSec={
                      thinking?.kind === "mate" ? thinkingElapsedSec : null
                    }
                    run={mateRun}
                    pinned={matePinned}
                    onHoverRun={setMateHovered}
                    onTogglePin={() => setMatePinned((p) => !p)}
                    currentKey={currentKey}
                    onChangeForm={setMateForm}
                  />
                </TabsContent>

                <TabsContent value="session" className="min-h-0 overflow-y-auto">
                  <SessionPanel
                    allMoves={game.allMoves}
                    ply={game.ply}
                    evalHistory={evalHistory}
                    onSelectPly={(p) => void navigateToPly(p)}
                  />
                </TabsContent>

              </Tabs>

              {status && (
                <p className="text-sm text-muted-foreground">{status}</p>
              )}
            </section>
          </main>
        </div>
      </div>
      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent
          aria-describedby={undefined}
          // Focus the dialog itself: focusing its first button would pop up
          // the button's tooltip.
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            (e.currentTarget as HTMLElement).focus();
          }}
          className={
            portrait
              ? "flex max-h-[calc(var(--app-h)-2rem)] flex-col outline-none sm:max-w-lg"
              : // As tall as the screen allows, whatever it shows, so that its
                // size stays put when its contents change.
                "flex h-[calc(var(--app-h)-2rem)] flex-col outline-none sm:max-w-[min(64rem,calc(100%-4rem))]"
          }
        >
          <DialogHeader className="shrink-0 text-left">
            <DialogTitle>Settings</DialogTitle>
          </DialogHeader>
          <SettingsPanel
            layout={portrait ? "tabs" : "columns"}
            onPickExternal={client.pickEngineFile}
            presets={presets}
            engineParams={engineParams}
            players={players}
            onChange={(idx, next) =>
              setPlayers((prev) =>
                idx === 0 ? [next, prev[1]] : [prev[0], next],
              )
            }
          />
        </DialogContent>
      </Dialog>
      <input
        ref={fileInputRef}
        type="file"
        className="hidden"
        accept=".txt,.tsv,.psq,.renju,text/plain"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void file.text().then(loadText);
          e.target.value = "";
        }}
      />
      <PasteMovesDialog
        open={pasteOpen}
        onOpenChange={setPasteOpen}
        text={movesText}
        onChangeText={setMovesText}
        onLoad={async (text) => (await loadText(text)) !== null}
      />
      <PickGameDialog
        records={records}
        onPick={(rec) => {
          setRecords([]);
          void loadRecord(rec);
        }}
        onCancel={() => setRecords([])}
      />
      {/* Over the board, just above its bottom edge; on screens wider than
          Sonner's mobile layout, centered on the board rather than the
          window (in that layout the board spans the window). */}
      <Toaster
        position="bottom-center"
        className="min-[601px]:left-(--board-center)!"
        offset={
          boardBox === null
            ? undefined
            : { bottom: boardBox.bottomGap + TOAST_INSET }
        }
        mobileOffset={
          boardBox === null
            ? undefined
            : { bottom: boardBox.bottomGap + TOAST_INSET }
        }
        style={
          boardBox === null
            ? undefined
            : ({
                "--board-center": `${boardBox.centerX}px`,
              } as React.CSSProperties)
        }
      />
    </TooltipProvider>
  );
}

export default App;
