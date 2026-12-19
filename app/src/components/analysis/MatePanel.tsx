import { RotateCcw } from "lucide-react";
import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  opponentOf,
  pointToNotation,
  solveModeLabel,
  type MateLine,
  type MateQueryDto,
  type MateRun,
  type PointDto,
  type PlayerDto,
  type SolveModeDto,
} from "@/engine/types";
import { cn } from "@/lib/utils";

/** The Mate tab's form, kept by the caller so that it survives tab switches. */
export interface MateForm {
  mode: SolveModeDto;
  vcfLimit: string;
  vctLimit: string;
  threatLimit: string;
  maxNodes: string;
  timeSec: string;
  shortest: boolean;
  dropRedundantFour: boolean;
}

export const DEFAULT_MATE_FORM: MateForm = {
  mode: "vctDfpns",
  vcfLimit: "100",
  vctLimit: "20",
  threatLimit: "5",
  maxNodes: "",
  timeSec: "10",
  shortest: false,
  dropRedundantFour: false,
};

/** The query `form` asks on a position with `turn` to move, or an error. */
export function mateQueryOf(
  form: MateForm,
  turn: PlayerDto,
): MateQueryDto | string {
  const depth = (label: string, text: string): number | string => {
    const n = Number(text);
    return Number.isInteger(n) && n >= 0 && n <= 255
      ? n
      : `${label} must be an integer from 0 to 255`;
  };
  const optional = (label: string, text: string, scale: number) => {
    if (text.trim() === "") return null;
    const n = Number(text);
    return Number.isFinite(n) && n > 0
      ? Math.round(n * scale)
      : `${label} must be positive, or empty for none`;
  };
  const vcf = form.mode === "vcf";
  const limit = depth("Limit", vcf ? form.vcfLimit : form.vctLimit);
  const threatLimit = depth("Threat limit", form.threatLimit);
  const maxNodes = optional("Max nodes", form.maxNodes, 1);
  const timeMs = optional("Time", form.timeSec, 1000);
  for (const v of [limit, threatLimit, maxNodes, timeMs]) {
    if (typeof v === "string") return v;
  }
  return {
    mode: form.mode,
    attacker: turn,
    limit: limit as number,
    threatLimit: threatLimit as number,
    maxNodes: maxNodes as number | null,
    timeMs: timeMs as number | null,
    shortest: form.shortest,
    dropRedundantFour: form.dropRedundantFour,
  };
}

export interface MatePanelProps {
  form: MateForm;
  turn: PlayerDto;
  /** Seconds since the running quintet call started, or `null`. */
  runningSec: number | null;
  /** The latest call, shown as one card. */
  run: MateRun | null;
  /** In Mate mode: the current mate line, shown in the card's place, and the
   * moves the board has gone past its base. */
  line: { line: MateLine; step: number } | null;
  currentKey: string;
}

/** The Mate tab, in two columns: the latest answer's card, and the mate's
 * moves. The mode is in the menu above it; the solver's settings, Solve and
 * Stop are below the board. */
export function MatePanel({
  form,
  turn,
  runningSec,
  run,
  line,
  currentKey,
}: MatePanelProps) {
  const query = mateQueryOf(form, turn);

  // The card: the current mate line in Mate mode, or else the latest call.
  // The moves shown: the current mate line in Mate mode, or else the mate
  // found on the board's position.
  const card =
    line !== null ? (
      <RunCard
        run={line.line.run}
        stale={false}
        mate={line.line.path}
      />
    ) : (
      run !== null && <RunCard run={run} stale={run.movesKey !== currentKey} />
    );
  const moves =
    line !== null
      ? {
          path: line.line.path,
          attacker: line.line.run.query.attacker,
          firstPly: firstPlyOf(line.line.run),
          step: line.step,
        }
      : run !== null &&
          run.movesKey === currentKey &&
          run.answer.status === "found"
        ? {
            path: run.answer.path,
            attacker: run.query.attacker,
            firstPly: firstPlyOf(run),
            step: undefined,
          }
        : null;

  const left = (
    <div className="flex flex-col gap-4">
      {card}
      {runningSec !== null && (
        <p className="text-sm text-muted-foreground">
          solving… {runningSec.toFixed(1)} s
        </p>
      )}
      {typeof query === "string" && (
        <p className="text-sm text-destructive">{query}</p>
      )}
      {line === null && run === null && runningSec === null && (
        <p className="text-sm text-muted-foreground">
          Solve below the board asks quintet&apos;s mate solver directly for
          the side to move. A mate found starts Mate mode: the arrows and
          Play walk its moves, and a move off it on the board is solved
          again.
        </p>
      )}
    </div>
  );

  // Before any answer, the left column alone: no moves to put beside it.
  if (line === null && run === null) return <div className="pt-1">{left}</div>;

  return (
    // pt-1 keeps the card clear of the tab's scroll edge.
    <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-4 pt-1 max-sm:gap-3">
      {left}

      <Separator orientation="vertical" />

      <div className="min-w-0">
        {moves !== null && <MateMovesTable {...moves} />}
      </div>
    </div>
  );
}

/** The move number of the first move of `run`'s mate. */
function firstPlyOf(run: MateRun): number {
  return run.ply + (run.query.attacker === run.turn ? 1 : 2);
}

/** One row of the parameters: a text field, or `shortest`'s checkbox. */
type ParamRow = {
  name: string;
  summary: string;
  disabled?: boolean;
} & (
  | {
      kind: "text";
      value: string;
      defaultValue: string;
      placeholder?: string;
      set: (v: string) => void;
    }
  | {
      kind: "check";
      value: boolean;
      defaultValue: boolean;
      set: (v: boolean) => void;
    }
);

/** The solver's parameters, laid out like the Settings' Parameters; shown in
 * a dialog from the toolbar. */
export function MateParams({
  form,
  turn,
  onChangeForm,
}: {
  form: MateForm;
  turn: PlayerDto;
  onChangeForm: (form: MateForm) => void;
}) {
  const query = mateQueryOf(form, turn);
  const set = (patch: Partial<MateForm>) => onChangeForm({ ...form, ...patch });
  const vcf = form.mode === "vcf";
  const d = DEFAULT_MATE_FORM;
  const rows: ParamRow[] = [
    {
      kind: "check",
      name: "shortest",
      summary: "The mate at the smallest limit; costs further searches",
      value: form.shortest,
      defaultValue: d.shortest,
      set: (shortest) => set({ shortest }),
    },
    {
      kind: "check",
      name: "drop_redundant_four",
      summary: "Drop the attacker's fours the mate does not need from its moves",
      value: form.dropRedundantFour,
      defaultValue: d.dropRedundantFour,
      set: (dropRedundantFour) => set({ dropRedundantFour }),
    },
    {
      kind: "text",
      name: "limit",
      summary: `Attacker moves in the main line, for ${solveModeLabel(form.mode)}`,
      value: vcf ? form.vcfLimit : form.vctLimit,
      defaultValue: vcf ? d.vcfLimit : d.vctLimit,
      set: (v) => set(vcf ? { vcfLimit: v } : { vctLimit: v }),
    },
    {
      kind: "text",
      name: "threat",
      summary: vcf
        ? "Not used by VCF"
        : "Attacker moves in the VCF that tells a threat from an ordinary move",
      value: form.threatLimit,
      defaultValue: d.threatLimit,
      disabled: vcf,
      set: (threatLimit) => set({ threatLimit }),
    },
    {
      kind: "text",
      name: "seconds",
      summary: "Time limit; empty for none",
      value: form.timeSec,
      defaultValue: d.timeSec,
      placeholder: "none",
      set: (timeSec) => set({ timeSec }),
    },
    {
      kind: "text",
      name: "nodes",
      summary: "Node limit; empty for none",
      value: form.maxNodes,
      defaultValue: d.maxNodes,
      placeholder: "none",
      set: (maxNodes) => set({ maxNodes }),
    },
  ];
  const modified = (r: ParamRow) => !r.disabled && r.value !== r.defaultValue;
  const changed = rows.filter(modified).length;

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-medium">Parameters</h3>
        <span className="text-xs whitespace-nowrap text-muted-foreground">
          {changed === 0 ? "all defaults" : `${changed} changed`}
        </span>
        <Button
          size="sm"
          variant="outline"
          className="ml-auto"
          disabled={changed === 0}
          onClick={() => onChangeForm({ ...DEFAULT_MATE_FORM, mode: form.mode })}
        >
          <RotateCcw />
          Reset
        </Button>
      </div>
      <div className="flex flex-col gap-1">
        {rows.map((r) => (
          <div key={r.name} className="flex items-center gap-2">
            <Tooltip>
              <TooltipTrigger asChild>
                <span
                  className={cn(
                    "min-w-0 flex-1 truncate font-mono text-xs",
                    modified(r) &&
                      "font-semibold text-blue-700 dark:text-blue-300",
                    r.disabled && "text-muted-foreground",
                  )}
                >
                  {r.name}
                </span>
              </TooltipTrigger>
              <TooltipContent side="top">{r.summary}</TooltipContent>
            </Tooltip>
            {r.kind === "text" ? (
              <Input
                inputMode="numeric"
                className="h-7 w-24 text-right font-mono text-xs md:text-xs"
                value={r.value}
                placeholder={r.placeholder}
                disabled={r.disabled}
                onChange={(e) => r.set(e.target.value)}
              />
            ) : (
              <span className="flex h-7 w-24 items-center justify-end">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  aria-label={r.name}
                  checked={r.value}
                  onChange={(e) => r.set(e.target.checked)}
                />
              </span>
            )}
            <Button
              size="icon"
              variant="ghost"
              className="size-7"
              disabled={!modified(r)}
              // Each branch narrows `r` so that its `set` takes its value.
              onClick={() =>
                r.kind === "text"
                  ? r.set(r.defaultValue)
                  : r.set(r.defaultValue)
              }
              aria-label={`Reset ${r.name}`}
            >
              <RotateCcw />
            </Button>
          </div>
        ))}
      </div>
      {typeof query === "string" && (
        <p className="text-sm text-destructive">{query}</p>
      )}
    </section>
  );
}

/** The mate's moves, one a row. In Mate mode, the moves played are dimmed
 * and the next one is marked. */
function MateMovesTable({
  path,
  attacker,
  firstPly,
  step,
}: {
  path: PointDto[];
  attacker: PlayerDto;
  firstPly: number;
  step: number | undefined;
}) {
  const rowRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  useEffect(() => {
    if (step === undefined) return;
    rowRefs.current[Math.min(step, path.length - 1)]?.scrollIntoView({
      block: "nearest",
    });
  }, [step, path]);

  return (
    <Table className="table-fixed">
      <TableBody>
        {path.map((p, i) => (
          <TableRow
            key={i}
            ref={(el) => {
              rowRefs.current[i] = el;
            }}
            className={cn(
              "font-mono tabular-nums hover:bg-transparent",
              step !== undefined && i < step && "opacity-50",
              step === i && "bg-muted font-semibold",
            )}
          >
            <TableCell className="w-12 py-1 text-right text-muted-foreground">
              {firstPly + i}
            </TableCell>
            <TableCell className="py-1">
              <span className="flex items-center gap-2">
                <StoneDot
                  player={i % 2 === 0 ? attacker : opponentOf(attacker)}
                />
                {pointToNotation(p)}
              </span>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function StoneDot({ player }: { player: PlayerDto }) {
  return (
    <span
      className={cn(
        "size-3 shrink-0 rounded-full border border-neutral-500",
        player === "black" ? "bg-neutral-950" : "bg-neutral-50",
      )}
    />
  );
}

function RunCard({
  run,
  stale,
  mate,
}: {
  run: MateRun;
  stale: boolean;
  /** The current mate line in the answer's place, in Mate mode. */
  mate?: PointDto[];
}) {
  const { query, answer } = run;
  const found = mate ?? (answer.status === "found" ? answer.path : null);
  // The answer's word coloured, the rest muted.
  const [verdict, verdictClass, detail] = found
    ? [
        "found",
        "text-green-600 dark:text-green-400",
        `, ${found.length} ${found.length === 1 ? "move" : "moves"}`,
      ]
    : answer.status === "none"
      ? ["no mate", "text-red-600 dark:text-red-400", ""]
      : ["unknown", "text-muted-foreground", " (budget ran out)"];
  const nps =
    run.elapsedMs > 0 ? Math.round((run.nodes * 1000) / run.elapsedMs) : 0;
  return (
    <Card
      className={cn("gap-3 py-4 shadow-none", stale && "opacity-60")}
    >
      {/* Each part on a line of its own, so that a narrow column does not
          break them. */}
      <CardHeader className="gap-0.5 px-4 max-sm:px-3">
        <CardTitle>
          {solveModeLabel(query.mode)} for {query.attacker}
        </CardTitle>
        <span className="text-sm text-muted-foreground">
          <span className={verdictClass}>{verdict}</span>
          {detail}
        </span>
        {stale && (
          <span className="text-xs text-muted-foreground">
            earlier position (move {run.ply})
          </span>
        )}
      </CardHeader>
      {/* One figure a row, its name and value at the two ends, like the
          solver's parameters. */}
      <CardContent className="flex flex-col gap-1 px-4 max-sm:px-3">
        <Stat label="time" value={`${(run.elapsedMs / 1000).toFixed(2)} s`} />
        <Stat label="nodes" value={run.nodes.toLocaleString()} />
        <Stat label="nodes/s" value={nps.toLocaleString()} />
        <Stat
          label="limit"
          value={`${query.limit}${query.shortest ? ", shortest" : ""}`}
        />
        {query.mode !== "vcf" && (
          <Stat label="threat" value={String(query.threatLimit)} />
        )}
        <Stat
          label="time limit"
          value={query.timeMs === null ? "none" : `${query.timeMs / 1000} s`}
        />
        <Stat
          label="node limit"
          value={
            query.maxNodes === null ? "none" : query.maxNodes.toLocaleString()
          }
        />
        <Stat
          label="drop redundant four"
          value={query.dropRedundantFour ? "on" : "off"}
        />
      </CardContent>
    </Card>
  );
}

/** One figure of the card: its name at the left, its value at the right. */
function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2 font-mono text-xs">
      {/* A long name wraps; the value keeps whole. */}
      <span className="min-w-0 text-muted-foreground">{label}</span>
      <span className="shrink-0 text-right whitespace-nowrap">{value}</span>
    </div>
  );
}
