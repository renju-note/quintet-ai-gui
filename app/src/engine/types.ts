/** Wire protocol types matching `crates/app-core/src/protocol.rs`. */

export interface PointDto {
  x: number;
  y: number;
}

export type PlayerDto = "black" | "white";

export type OutcomeDto =
  | { kind: "win"; winner: PlayerDto }
  | { kind: "draw" };

export interface StoneDto {
  point: PointDto;
  player: PlayerDto;
  moveNumber: number;
}

export interface GameSnapshotDto {
  stones: StoneDto[];
  moves: PointDto[];
  allMoves: PointDto[];
  ply: number;
  turn: PlayerDto;
  lastMove: PointDto | null;
  forbiddens: PointDto[];
  /** The side to move's only move, blocking the opponent's four. */
  fourBlock: PointDto | null;
  outcome: OutcomeDto | null;
  canUndo: boolean;
  canRedo: boolean;
}

export interface NodeSplitDto {
  /** The tree's inner nodes. */
  tree: number;
  /** The quiescence search, the tree's leaves included. */
  quiescence: number;
  mate: number;
  /** Of `quiescence`, the tree's leaves. */
  leaves: number;
}

export type MateKindDto = "vcf" | "vct";

export type MateEndDto =
  | { kind: "fours"; first: PointDto; second: PointDto }
  | { kind: "forbidden"; point: PointDto }
  | { kind: "unknown" };

export type MateAnswerDto =
  | { status: "found"; path: PointDto[]; end: MateEndDto }
  | { status: "none" }
  | { status: "unknown" };

export interface RootCandidateDto {
  point: PointDto;
  score: number;
}

export interface RootAnalysisDto {
  mate: MateAnswerDto;
  mateKind: MateKindDto | null;
  threat: MateAnswerDto;
  threatKind: MateKindDto | null;
  defences: PointDto[];
  candidates: RootCandidateDto[];
  nodes: number;
}

export interface RootMoveDto {
  point: PointDto;
  depth: number;
  value: number;
  winRate: number;
  upperBound: boolean;
  nodes: number;
  split: NodeSplitDto;
}

export interface SearchResultDto {
  best: PointDto | null;
  pv: PointDto[];
  nodes: number;
  split: NodeSplitDto;
  depth: number;
  value: number | null;
  winRate: number | null;
}

export type EngineReportDto =
  | { kind: "failed"; id: number; error: string }
  | {
      kind: "root";
      id: number;
      analysis: RootAnalysisDto;
      elapsedMs: number;
    }
  | { kind: "rootMoves"; id: number; moves: RootMoveDto[] }
  | {
      kind: "progress";
      id: number;
      result: SearchResultDto;
      elapsedMs: number;
    }
  | {
      kind: "done";
      id: number;
      result: SearchResultDto;
      elapsedMs: number;
    }
  | {
      kind: "mate";
      id: number;
      query: MateQueryDto;
      answer: MateAnswerDto;
      nodes: number;
      elapsedMs: number;
    };

/** quintet's solve modes (`crates/app-core/src/mate.rs`). */
export type SolveModeDto = "vcf" | "vctDfs" | "vctPns" | "vctDfpns" | "vctAuto";

/** The modes the Mate tab offers: VCT by df-pn, and VCF by DFS. */
export const SOLVE_MODES: { id: SolveModeDto; label: string }[] = [
  { id: "vctDfpns", label: "VCT" },
  { id: "vcf", label: "VCF" },
];

export function solveModeLabel(mode: SolveModeDto): string {
  return SOLVE_MODES.find((m) => m.id === mode)?.label ?? mode;
}

/** One direct question for quintet's mate solver. */
export interface MateQueryDto {
  mode: SolveModeDto;
  attacker: PlayerDto;
  limit: number;
  threatLimit: number;
  maxNodes: number | null;
  timeMs: number | null;
  /** The mate proven at the smallest limit, at the cost of further searches. */
  shortest: boolean;
  /** Drop the attacker's fours the mate does not need from the path. */
  dropRedundantFour: boolean;
  /** Only the mates that start with this attacker's move; none for any. */
  first?: PointDto | null;
}

/** A finished quintet call, kept with the position it was asked on. */
export interface MateRun {
  movesKey: string;
  ply: number;
  turn: PlayerDto;
  query: MateQueryDto;
  answer: MateAnswerDto;
  nodes: number;
  elapsedMs: number;
}

/** The current mate line of Mate mode: a mate found with the attacker to
 * move, from the position it was asked on (its base), with the defender's
 * moves off the original answer solved again since. */
export interface MateLine {
  /** The call that found the mate on the base. */
  run: MateRun;
  baseMoves: PointDto[];
  /** The attacker's move first. */
  path: PointDto[];
  end: MateEndDto;
}

export interface PresetDto {
  name: string;
  label: string;
  summary: string;
  turnMs: number;
  fraction: number;
  maxNodes: number;
  /** The search parameters the preset changes from their defaults. */
  params: ParamOverrides;
}

export interface EngineParamDto {
  name: string;
  group: string;
  summary: string;
  defaultValue: number;
  max: number;
}

/** A player's changed search parameters, by name. */
export type ParamOverrides = Record<string, number>;

/** An engine's answer to `QAI HELLO` (`crates/protocol/src/qai.rs`). */
export interface HelloDto {
  protocol: number;
  name: string;
  version: string;
  params: EngineParamDto[];
  presets: PresetDto[];
}

/** The version of the QAI extension this GUI speaks. */
export const QAI_VERSION = 1;

/** One `MESSAGE QAI <json>` line of an engine. */
export type QaiMessage =
  | ({ type: "hello" } & HelloDto)
  | { type: "root"; analysis: RootAnalysisDto; elapsedMs: number }
  | { type: "rootMoves"; moves: RootMoveDto[] }
  | { type: "iteration"; result: SearchResultDto; elapsedMs: number }
  | { type: "result"; result: SearchResultDto; elapsedMs: number };

/** The message a line carries, or `null` for a line that is not one. */
export function parseQaiLine(line: string): QaiMessage | null {
  const prefix = "MESSAGE QAI ";
  if (!line.startsWith(prefix)) return null;
  return JSON.parse(line.slice(prefix.length)) as QaiMessage;
}

/** What one colour plays with when the engine moves for it. */
export interface PlayerSettings {
  engine: EngineKind;
  /** A person plays this colour, also in Auto mode; `engine` and the rest
   * are kept for switching back. */
  manual?: boolean;
  /** Kept while the built-in engine is selected, for switching back. */
  externalCommand: string;
  /** Time control: full turn, the share AlphaBeta uses, and a node cap;
   * 0 for no time limit or no cap (`analyze`). */
  turnMs: number;
  fraction: number;
  maxNodes: number;
  /** The preset last picked for the time control: which one to show when
   * presets share the same numbers. */
  timePreset?: string;
  /** Changes to the built-in engine's parameters; empty for the defaults. */
  params: ParamOverrides;
}

/** The engine's presets the GUI offers, in this order, some under a name,
 * label and summary of the GUI's own (the name is what `--preset` takes). */
const SHOWN_PRESETS: {
  engineName: string;
  name?: string;
  label?: string;
  summary?: string;
}[] = [
  { engineName: "analyze" },
  {
    engineName: "measure",
    name: "2s",
    label: "2s",
    summary: "2 seconds a move",
  },
  { engineName: "5s" },
  { engineName: "10s" },
  { engineName: "30s" },
];

/** The presets to offer out of those the engine reports. */
export function shownPresets(presets: PresetDto[]): PresetDto[] {
  return SHOWN_PRESETS.flatMap(({ engineName, name, label, summary }) => {
    const p = presets.find((q) => q.name === engineName);
    return p
      ? [
          {
            ...p,
            name: name ?? p.name,
            label: label ?? p.label,
            summary: summary ?? p.summary,
          },
        ]
      : [];
  });
}

export function playerFromPreset(
  preset: PresetDto,
  externalCommand: string,
): PlayerSettings {
  return {
    engine: "alphabeta",
    externalCommand,
    turnMs: preset.turnMs,
    fraction: preset.fraction,
    maxNodes: preset.maxNodes,
    timePreset: preset.name,
    params: { ...preset.params },
  };
}

/** `params` with the parameters `from` set swapped for those `to` sets:
 * picking another preset's time control keeps the player's own changes. */
export function swapPresetParams(
  params: ParamOverrides,
  from: PresetDto | null,
  to: PresetDto,
): ParamOverrides {
  const next = { ...params };
  for (const [name, value] of Object.entries(from?.params ?? {})) {
    if (next[name] === value) delete next[name];
  }
  return { ...next, ...to.params };
}

/** The preset whose time control the player uses, if any. */
export function timePresetOf(
  s: PlayerSettings,
  presets: PresetDto[],
): PresetDto | null {
  const matching = presets.filter(
    (p) =>
      p.turnMs === s.turnMs &&
      p.fraction === s.fraction &&
      p.maxNodes === s.maxNodes,
  );
  return matching.find((p) => p.name === s.timePreset) ?? matching[0] ?? null;
}

/** Whether the player is exactly `preset`: the built-in engine with the
 * preset's parameters and time control. */
export function isPresetPlayer(s: PlayerSettings, preset: PresetDto): boolean {
  return (
    s.engine === "alphabeta" &&
    sameParams(s.params, preset.params) &&
    timePresetOf(s, [preset]) !== null
  );
}

function sameParams(a: ParamOverrides, b: ParamOverrides): boolean {
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k])
  );
}

/** The preset both players are, or `null` for "Custom". A colour set to
 * Manual counts only when both are. */
export function boardPresetOf(
  players: [PlayerSettings, PlayerSettings],
  presets: PresetDto[],
): PresetDto | null {
  const engines = players.filter((s) => !s.manual);
  const counted = engines.length > 0 ? engines : players;
  return (
    counted
      .map((s) => timePresetOf(s, presets))
      .filter((p): p is PresetDto => p !== null)
      .find((p) => counted.every((s) => isPresetPlayer(s, p))) ?? null
  );
}

/** Node and time limits of a search for this player: `timeMs` null for no
 * time limit (the search runs until stopped), `maxNodes` 0 for no cap. */
export function playerLimits(s: PlayerSettings): {
  maxNodes: number;
  timeMs: number | null;
} {
  if (s.turnMs === 0) return { maxNodes: s.maxNodes, timeMs: null };
  const timeMs =
    s.engine === "external" ? s.turnMs : Math.round(s.turnMs * s.fraction);
  return { maxNodes: s.maxNodes, timeMs };
}

export function engineDisplayName(s: PlayerSettings): string {
  if (s.engine === "alphabeta") return "AlphaBeta";
  const first = s.externalCommand.trim().split(/\s+/)[0] ?? "";
  return first.split("/").pop() || "external";
}

export interface RecordDto {
  label: string;
  moves: PointDto[];
}

export interface StartupArgsDto {
  moves: string | null;
  open: string | null;
  external: string | null;
  preset: string | null;
  overlay: string | null;
}

export type EngineKind = "alphabeta" | "external";

export type BoardOverlay =
  | "none"
  | "eval"
  | "pv"
  | "candidates";

export interface AnalysisState {
  ply: number;
  turn: PlayerDto;
  engine: string;
  /** Whether the search read several root moves exactly (`multipv` above
   * 1): which moves `dotMoveFn` leaves as dots and how they rank. */
  multipv: boolean;
  root: { analysis: RootAnalysisDto; elapsedMs: number } | null;
  rootMoves: RootMoveDto[];
  iterations: { result: SearchResultDto; elapsedMs: number }[];
  done: { result: SearchResultDto; elapsedMs: number } | null;
}

export interface BoardMark {
  point: PointDto;
  player: PlayerDto;
  text: string;
  sub: string;
  strength: number | null;
  size: number;
  dot: boolean;
  /** Drawn as a pie of these results, clockwise from the top: Black's
   * wins, draws, White's wins. */
  pie?: { black: number; draw: number; white: number };
}

export const MATE_SCORE = 30_000;
export const MATE_BOUND = 29_000;

export const OVERLAY_MENU: { id: BoardOverlay; label: string }[] = [
  { id: "none", label: "None" },
  { id: "eval", label: "Search & Evaluation" },
  { id: "pv", label: "Principal Variation" },
  { id: "candidates", label: "Initial Candidates" },
];

export const OVERLAY_LABELS: Record<BoardOverlay, string> = {
  none: "None",
  eval: "Eval",
  pv: "PV",
  candidates: "Cands",
};

export function pointToNotation(p: PointDto): string {
  return `${String.fromCharCode(65 + p.x)}${p.y + 1}`;
}

export function pointsToNotation(pts: PointDto[]): string {
  return pts.map(pointToNotation).join(",");
}

export function movesKey(moves: PointDto[]): string {
  return moves.map((p) => `${p.x},${p.y}`).join(";");
}

export function opponentOf(turn: PlayerDto): PlayerDto {
  return turn === "black" ? "white" : "black";
}

/**
 * The win rate of a search's result for the side to move. A mate found at
 * the root comes without a value: it counts as a certain win (1), and a
 * mate threat with no defence as a certain loss (0).
 */
export function resultWinRate(
  result: SearchResultDto,
  root: RootAnalysisDto | undefined,
): number | null {
  if (result.winRate !== null) return result.winRate;
  if (result.value !== null) {
    if (result.value >= MATE_BOUND) return 1;
    if (result.value <= -MATE_BOUND) return 0;
  }
  if (root?.mate.status === "found") return 1;
  if (root?.threat.status === "found" && root.defences.length === 0) return 0;
  return null;
}

/** A mate's distance in plies, signed for the side to move: `n` for a mate
 * in `n`, `-n` for mated in `n`; `null` for a value that is not a mate. */
export function mateDistance(v: number): number | null {
  if (v >= MATE_BOUND) return MATE_SCORE - v;
  if (v <= -MATE_BOUND) return -(MATE_SCORE + v);
  return null;
}

/** The plies to the five of a mate quintet found: a line that ends on two
 * fours or a four whose block is forbidden leaves the block and the five to
 * play; one with no such end ends on the five itself. */
function matePlies(path: PointDto[], end: MateEndDto): number {
  return path.length + (end.kind === "unknown" ? 0 : 2);
}

/**
 * The mate distance of a search's result (see `mateDistance`). A mate found
 * at the root comes without a value: the root's mate, or a mate threat with
 * no defence, one ply after the side to move's move.
 */
export function resultMateDistance(
  result: SearchResultDto,
  root: RootAnalysisDto | undefined,
): number | null {
  if (result.value !== null) return mateDistance(result.value);
  if (root?.mate.status === "found") {
    return matePlies(root.mate.path, root.mate.end);
  }
  if (root?.threat.status === "found" && root.defences.length === 0) {
    return -(matePlies(root.threat.path, root.threat.end) + 1);
  }
  return null;
}

/** A mate distance for a mark: `+M3` to win, `-M2` to lose, `M0` for a
 * five on the board. */
export function formatMateDistance(n: number): string {
  if (n === 0) return "M0";
  return n > 0 ? `+M${n}` : `-M${-n}`;
}

/** An eval mark's text: the mate distance for a mate, else the win rate. */
function evalMarkText(
  value: number,
  winRate: number,
  upperBound: boolean,
): string {
  const mate = mateDistance(value);
  if (mate === null) return formatWinRate(winRate, upperBound);
  const bare = formatMateDistance(mate);
  return upperBound ? `≤${bare}` : bare;
}

export function formatValueBare(v: number): string {
  if (v >= MATE_BOUND) {
    return `mate in ${MATE_SCORE - v}`;
  }
  if (v <= -MATE_BOUND) {
    return `mated in ${MATE_SCORE + v}`;
  }
  return v >= 0 ? `+${v}` : `${v}`;
}

export function formatValue(v: number | null, turn: PlayerDto): string {
  if (v === null) return "—";
  return `${formatValueBare(v)} for ${turn}`;
}

export function formatMoveValue(v: number, upperBound: boolean): string {
  const bare = formatValueBare(v);
  return upperBound ? `≤ ${bare}` : bare;
}

/** A win rate in percent, one decimal; `≤` for an upper bound. */
export function formatWinRate(rate: number, upperBound: boolean): string {
  const bare = (rate * 100).toFixed(1);
  return upperBound ? `≤${bare}` : bare;
}

export function formatBest(best: PointDto | null, turn: PlayerDto): string {
  if (!best) return "—";
  return `${pointToNotation(best)} from ${turn}`;
}

export function abbreviateNodes(n: number): string {
  if (n < 1_000) return String(n);
  if (n < 1_000_000) return `${Math.floor(n / 1_000)}k`;
  return `${Math.floor(n / 1_000_000)}m`;
}

export function formatMateEnd(e: MateEndDto): string {
  switch (e.kind) {
    case "fours":
      return `fours at ${pointToNotation(e.first)} and ${pointToNotation(e.second)}`;
    case "forbidden":
      return `forbidden at ${pointToNotation(e.point)}`;
    case "unknown":
      return "five";
  }
}

/** A straight run of stones on the board, from one end point to the other. */
export interface BoardSegment {
  from: PointDto;
  to: PointDto;
}

const LINE_DIRECTIONS: [number, number][] = [
  [1, 0],
  [0, 1],
  [1, 1],
  [1, -1],
];

/**
 * Where the mate of `path` (played from `stones`, `attacker` first) ends in
 * a straight four or a five: the straight four, from one empty end to the
 * other, when its two fours make one, else each five the attacker can make
 * (with the last move of `path`, or at the end's points).
 */
export function mateFinishSegments(
  stones: StoneDto[],
  path: PointDto[],
  attacker: PlayerDto,
  end: MateEndDto,
): BoardSegment[] {
  const key = (x: number, y: number) => `${x},${y}`;
  const board = new Map<string, PlayerDto>();
  for (const s of stones) board.set(key(s.point.x, s.point.y), s.player);
  path.forEach((p, i) =>
    board.set(key(p.x, p.y), i % 2 === 0 ? attacker : opponentOf(attacker)),
  );
  const isAttacker = (x: number, y: number) =>
    board.get(key(x, y)) === attacker;

  /** The fives through `p`, with an attacker's stone there. */
  const fivesAt = (p: PointDto): BoardSegment[] =>
    LINE_DIRECTIONS.flatMap(([dx, dy]) => {
      let back = 0;
      while (isAttacker(p.x - (back + 1) * dx, p.y - (back + 1) * dy)) back++;
      let ahead = 0;
      while (isAttacker(p.x + (ahead + 1) * dx, p.y + (ahead + 1) * dy)) {
        ahead++;
      }
      if (back + ahead + 1 < 5) return [];
      return [
        {
          from: { x: p.x - back * dx, y: p.y - back * dy },
          to: { x: p.x + ahead * dx, y: p.y + ahead * dy },
        },
      ];
    });

  switch (end.kind) {
    case "unknown": {
      // The path's last move, the attacker's, makes the five.
      const last = path.at(-1);
      return last && path.length % 2 === 1 ? fivesAt(last) : [];
    }
    case "forbidden":
      return fivesAt(end.point);
    case "fours": {
      const { first, second } = end;
      for (const [dx, dy] of LINE_DIRECTIONS) {
        for (const sign of [1, -1]) {
          const ux = dx * sign;
          const uy = dy * sign;
          if (second.x - first.x !== 5 * ux || second.y - first.y !== 5 * uy) {
            continue;
          }
          const inner = [1, 2, 3, 4].map((k) => ({
            x: first.x + k * ux,
            y: first.y + k * uy,
          }));
          if (inner.every((q) => isAttacker(q.x, q.y))) {
            return [{ from: first, to: second }];
          }
        }
      }
      return [...fivesAt(first), ...fivesAt(second)];
    }
  }
}

export function formatMateAnswer(m: MateAnswerDto): string {
  if (m.status === "found") {
    return `found, ${m.path.length} moves: ${pointsToNotation(m.path)}`;
  }
  if (m.status === "none") return "none";
  return "unknown (budget)";
}

export function summaryNodes(a: AnalysisState | undefined): string {
  if (!a) return "—";
  const latest = a.done ?? a.iterations[a.iterations.length - 1];
  if (latest) {
    const r = latest.result;
    // `nodes` is the sum of the split, or all of it when the engine does
    // not say how it splits (an external engine's progress).
    const engine = r.nodes - r.split.mate;
    return `total: ${r.nodes}, engine: ${engine}, mate: ${r.split.mate}`;
  }
  if (a.root) {
    const n = a.root.analysis.nodes;
    return `total: ${n}, engine: 0, mate: ${n}`;
  }
  return "—";
}

export function summaryTime(a: AnalysisState | undefined): string {
  if (!a) return "—";
  const latest = a.done ?? a.iterations[a.iterations.length - 1];
  let elapsedMs: number | null = null;
  let nodes = 0;
  if (latest) {
    elapsedMs = latest.elapsedMs;
    nodes = latest.result.nodes;
  } else if (a.root) {
    elapsedMs = a.root.elapsedMs;
    nodes = a.root.analysis.nodes;
  }
  if (elapsedMs === null) return "—";
  const sec = elapsedMs / 1000;
  const nps = elapsedMs > 0 ? Math.round((nodes * 1000) / elapsedMs) : 0;
  return `${sec.toFixed(1)}s (${nps.toLocaleString()} node/s)`;
}

const EVAL_MIN_SIZE = 0.5;
/** The eval overlay's colour falls by 1/e per this much value below the
 * best move's: the few moves near the best stand out, the rest fade. */
const EVAL_STRENGTH_SCALE = 100;
const EVAL_SIZE_CURVE = 4;

function evalSize(nodes: number, mostNodes: number): number {
  if (mostNodes <= 0) return 1.0;
  const t = Math.min(
    1,
    Math.max(0, Math.log(nodes + 1) / Math.log(mostNodes + 1)),
  );
  return EVAL_MIN_SIZE + (1 - EVAL_MIN_SIZE) * Math.pow(t, EVAL_SIZE_CURVE);
}

/** 1 at the best of `values`, falling exponentially below it. */
function evalStrengthFn(values: number[]): (v: number) => number {
  if (values.length === 0) return () => 1.0;
  const best = Math.max(...values);
  return (v) => Math.exp(-(best - v) / EVAL_STRENGTH_SCALE);
}

function makeStrengthFn(values: number[]): (v: number) => number {
  if (values.length === 0) return () => 1.0;
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  return (v) => (hi > lo ? (v - lo) / (hi - lo) : 1.0);
}

/**
 * Which root moves the eval overlay draws as bare dots, and the candidate
 * table leaves out: with `multipv`, a move with at most half the best win
 * rate among the moves with at least a twentieth of the most nodes; without,
 * one with at most a twentieth of the most nodes; none when every move is
 * mated.
 */
export function dotMoveFn(
  moves: RootMoveDto[],
  multipv: boolean,
): (m: RootMoveDto) => boolean {
  // When every move is mated, none is better than another: all are shown.
  if (allMated(moves)) return () => false;
  const mostNodes = moves.reduce((acc, m) => Math.max(acc, m.nodes), 0);
  if (multipv) {
    const bestRate = moves
      .filter((m) => m.nodes * 20 >= mostNodes)
      .reduce((acc, m) => Math.max(acc, m.winRate), 0);
    return (m) => m.winRate <= bestRate / 2;
  }
  return (m) => m.nodes * 20 <= mostNodes;
}

/** Whether there are root moves and every one of them is mated. */
function allMated(moves: RootMoveDto[]): boolean {
  return moves.length > 0 && moves.every((m) => m.value <= -MATE_BOUND);
}

/** The candidate table's order: by win rate with `multipv`, else by nodes. */
export function compareRootMoves(
  multipv: boolean,
): (a: RootMoveDto, b: RootMoveDto) => number {
  return multipv
    ? (a, b) => b.winRate - a.winRate || b.nodes - a.nodes
    : (a, b) => b.nodes - a.nodes || b.winRate - a.winRate;
}

export interface OverlayContent {
  line: PointDto[];
  /** Who plays the line's first move. */
  lineFirst: PlayerDto;
  marks: BoardMark[];
}

/** What the board shows: `overlay`, or in its place the mate of `mateRun`
 * (found on the board's position, in the Mate tab) when one is given.
 * `fourBlock` is the position's move that blocks the opponent's four. */
export function computeOverlayContent(
  overlay: BoardOverlay,
  current: AnalysisState | undefined,
  mateRun: MateRun | undefined,
  turn: PlayerDto,
  fourBlock: PointDto | null,
): OverlayContent {
  if (mateRun?.answer.status === "found") {
    return {
      line: mateRun.answer.path,
      marks: [],
      lineFirst: mateRun.query.attacker,
    };
  }
  const { line, marks, lineFirst } = overlayParts(
    overlay,
    current,
    turn,
    fourBlock,
  );
  return { line: line ?? [], marks: marks ?? [], lineFirst: lineFirst ?? turn };
}

function overlayParts(
  overlay: BoardOverlay,
  current: AnalysisState | undefined,
  turn: PlayerDto,
  fourBlock: PointDto | null,
): Partial<OverlayContent> {
  const root = current?.root?.analysis;
  switch (overlay) {
    case "none":
      return {};
    case "pv": {
      const latest = current?.done ?? current?.iterations.at(-1);
      return { line: latest?.result.pv };
    }
    case "candidates": {
      const candidates = root?.candidates ?? [];
      const strength = makeStrengthFn(candidates.map((c) => c.score));
      const marks: BoardMark[] = candidates.map((c, i) => ({
        point: c.point,
        player: turn,
        text: String(i + 1),
        sub: String(c.score),
        strength: strength(c.score),
        size: 1.0,
        dot: false,
      }));
      return { marks };
    }
    case "eval": {
      // A move that blocks the opponent's four is the only move: once the
      // position is analysed, marked in full size, without a value.
      if (fourBlock && current) {
        return {
          marks: [
            {
              point: fourBlock,
              player: turn,
              text: "",
              sub: "",
              strength: 1.0,
              size: 1.0,
              dot: false,
            },
          ],
        };
      }
      // A move that only failed to beat the best has an upper bound for a
      // value: marked `≤`, in grey, and left out of
      // the colour scale; see `dotMoveFn` for the moves drawn as dots.
      const moves = current?.rootMoves ?? [];
      if (moves.length === 0) return { marks: bestMoveMarks(current, turn) };
      const strength = evalStrengthFn(
        moves.filter((m) => !m.upperBound).map((m) => m.value),
      );
      const mostNodes = moves.reduce((acc, m) => Math.max(acc, m.nodes), 0);
      const isDot = dotMoveFn(moves, current?.multipv ?? false);
      // When every move is mated, all are labelled, in the smallest size
      // a labelled mark takes.
      const mated = allMated(moves);
      const marks: BoardMark[] = moves.map((m) => {
        const dot = isDot(m);
        return {
          point: m.point,
          player: turn,
          text: dot ? "" : evalMarkText(m.value, m.winRate, m.upperBound),
          sub: dot ? "" : abbreviateNodes(m.nodes),
          strength: m.upperBound ? null : strength(m.value),
          size: mated ? EVAL_MIN_SIZE : evalSize(m.nodes, mostNodes),
          dot,
        };
      });
      return { marks };
    }
  }
}

/**
 * Without root moves (a search that ended at the root on a mate), the eval
 * overlay marks the best move alone with the result's mate distance, or
 * else its win rate.
 */
function bestMoveMarks(
  current: AnalysisState | undefined,
  turn: PlayerDto,
): BoardMark[] {
  const latest = current?.done ?? current?.iterations.at(-1);
  const best = latest?.result.best;
  if (!latest || !best) return [];
  const root = current?.root?.analysis;
  const mate = resultMateDistance(latest.result, root);
  const rate = resultWinRate(latest.result, root);
  const text =
    mate !== null
      ? formatMateDistance(mate)
      : rate !== null
        ? formatWinRate(rate, false)
        : null;
  if (text === null) return [];
  const nodes = latest.result.nodes || root?.nodes || 0;
  return [
    {
      point: best,
      player: turn,
      text,
      sub: abbreviateNodes(nodes),
      strength: 1.0,
      size: 1.0,
      dot: false,
    },
  ];
}

/** A game's result in the games database (`crates/app-core/src/database`). */
export type GameResultDto = "black" | "white" | "draw" | "unknown";

export interface DatabaseRuleDto {
  id: number;
  name: string;
  /** RenjuNet's: 1 for Renju's opening rules, 2 for Gomoku's. */
  category: number;
  games: number;
}

/** What the games database holds, once opened. */
export interface DatabaseInfoDto {
  /** The file's own date. */
  date: string;
  games: number;
  players: number;
  tournaments: number;
  /** The positions indexed. */
  positions: number;
  /** Games cut short at a point played twice. */
  truncated: number;
  /** Games left out. */
  skipped: number;
  rules: DatabaseRuleDto[];
  /** The years games were played in, oldest first. */
  years: number[];
}

/** A search of the games database: every condition given must hold. */
export interface DatabaseQueryDto {
  /** The games that reach this position, in any order and orientation. */
  position: PointDto[] | null;
  black: string;
  white: string;
  /** `black` and `white` may be either colour. */
  ignoreColors: boolean;
  tournament: string;
  yearFrom: number | null;
  yearTo: number | null;
  /** Any of these rules; empty for any. */
  rules: number[];
  result: GameResultDto | null;
  /** Any of these results; empty for any. */
  results?: GameResultDto[];
  /** Players who each played the game, in either colour. */
  playerIds?: number[];
  /** Players who each played the game with Black. */
  blackIds?: number[];
  /** Players who each played the game with White. */
  whiteIds?: number[];
  /** Any of these tournaments; empty for any. */
  tournamentIds?: number[];
  /** Words each found in a player's or the tournament's name. */
  keywords?: string[];
  offset: number;
  limit: number;
}

/** A player or a tournament whose name holds what was typed. */
export interface DatabaseSuggestionDto {
  kind: "player" | "event";
  id: number;
  name: string;
  /** A player's country (its abbreviation), or a tournament's year. */
  detail: string;
  games: number;
}

export interface DatabaseNextMoveDto {
  point: PointDto;
  games: number;
  blackWins: number;
  whiteWins: number;
  draws: number;
}

export interface DatabaseGameRowDto {
  index: number;
  /** RenjuNet's id. */
  id: number;
  black: string;
  white: string;
  tournament: string;
  round: string;
  date: string;
  rule: string;
  result: GameResultDto;
  moves: number;
  /** With a position: the game's next move in it. */
  next: PointDto | null;
}

export interface DatabaseSearchDto {
  total: number;
  blackWins: number;
  whiteWins: number;
  draws: number;
  /** The page asked for, newest first. */
  games: DatabaseGameRowDto[];
  /** With a position: the moves played next, most played first. */
  nextMoves: DatabaseNextMoveDto[];
  /** With a position: the games found that end in it. */
  ended: number;
}

/** One game of the database, its moves ready for the board. */
export interface DatabaseGameDto {
  /** Its row, with `next` in the game's own orientation. */
  row: DatabaseGameRowDto;
  label: string;
  /** In the game's own orientation as recorded; up to the first illegal
   * move, if any. */
  moves: PointDto[];
  /** The ply of the position asked with, if the game reaches it in any
   * orientation, else the end. */
  ply: number;
  /** The first illegal move's number, when the moves stop before it. */
  illegalAt: number | null;
  opening: string;
  alt: string;
  swap: string;
  blackTime: number | null;
  whiteTime: number | null;
  info: string;
}

/** The share of `part` in `total`, as a whole percentage. */
export function percent(part: number, total: number): string {
  return total > 0 ? `${Math.round((100 * part) / total)}%` : "–";
}

/** A count in at most three characters: `987`, `12k`. */
export function compactCount(n: number): string {
  if (n < 1000) return String(n);
  if (n < 10_000) return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return `${Math.round(n / 1000)}k`;
}

/** A next move played in fewer than this share of the position's games is
 * a dot. */
export const DATABASE_DOT_SHARE = 0.01;

/** The games database's next moves as board marks: pies of their results,
 * sized by their number of games (the most played in full size), with the
 * number of games; a move rarely played is a dot. */
export function databaseMarks(
  nextMoves: DatabaseNextMoveDto[],
  turn: PlayerDto,
): BoardMark[] {
  const total = nextMoves.reduce((acc, m) => acc + m.games, 0);
  const most = nextMoves.reduce((acc, m) => Math.max(acc, m.games), 0);
  return nextMoves.map((m) => {
    const dot = m.games < total * DATABASE_DOT_SHARE;
    return {
      point: m.point,
      player: turn,
      text: dot ? "" : compactCount(m.games),
      sub: "",
      strength: null,
      // By area: the square root of the share of the most played move's.
      size: dot ? 1.0 : 0.45 + 0.55 * Math.sqrt(m.games / most),
      dot,
      pie: dot
        ? undefined
        : { black: m.blackWins, draw: m.draws, white: m.whiteWins },
    };
  });
}
