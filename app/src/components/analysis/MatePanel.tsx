import { Play, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  formatMateEnd,
  opponentOf,
  pointToNotation,
  SOLVE_MODES,
  solveModeLabel,
  type MateQueryDto,
  type MateRun,
  type PlayerDto,
  type SolveModeDto,
} from "@/engine/types";
import { cn } from "@/lib/utils";

/** The Mate tab's form, kept by the caller so that it survives tab switches. */
export interface MateForm {
  mode: SolveModeDto;
  /** The side to move, or the opponent after the side to move passes. */
  attacker: "toMove" | "opponent";
  vcfLimit: string;
  vctLimit: string;
  threatLimit: string;
  maxNodes: string;
  timeSec: string;
  shortest: boolean;
}

export const DEFAULT_MATE_FORM: MateForm = {
  mode: "vctDfpns",
  attacker: "toMove",
  vcfLimit: "100",
  vctLimit: "20",
  threatLimit: "5",
  maxNodes: "",
  timeSec: "10",
  shortest: false,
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
    attacker: form.attacker === "toMove" ? turn : opponentOf(turn),
    limit: limit as number,
    threatLimit: threatLimit as number,
    maxNodes: maxNodes as number | null,
    timeMs: timeMs as number | null,
    shortest: form.shortest,
  };
}

export interface MatePanelProps {
  form: MateForm;
  turn: PlayerDto;
  /** Nothing runs and the game is not over. */
  idle: boolean;
  /** Seconds since the running quintet call started, or `null`. */
  runningSec: number | null;
  /** The latest call, shown as one card. */
  run: MateRun | null;
  currentKey: string;
  /** Its mate is on the board while the card is hovered, or pinned by a click. */
  pinned: boolean;
  onHoverRun: (hovered: boolean) => void;
  onTogglePin: () => void;
  onChangeForm: (form: MateForm) => void;
  onRun: (query: MateQueryDto) => void;
  onStop: () => void;
}

export function MatePanel({
  form,
  turn,
  idle,
  runningSec,
  run,
  currentKey,
  pinned,
  onHoverRun,
  onTogglePin,
  onChangeForm,
  onRun,
  onStop,
}: MatePanelProps) {
  const query = mateQueryOf(form, turn);
  const set = (patch: Partial<MateForm>) => onChangeForm({ ...form, ...patch });
  const vcf = form.mode === "vcf";

  return (
    // pt-1 keeps the selected button's ring clear of the tab's scroll edge.
    <div className="flex flex-col gap-4 pt-1">
      <div className="flex flex-col gap-3 text-sm">
        <Row label="Attacker">
          <Segmented
            equalWidths
            options={[
              {
                id: "toMove",
                label: <AttackerLabel player={turn} text="To move" />,
              },
              {
                id: "opponent",
                label: (
                  <AttackerLabel
                    player={opponentOf(turn)}
                    text="After a pass"
                  />
                ),
              },
            ]}
            value={form.attacker}
            onChange={(attacker) => set({ attacker })}
          />
        </Row>
        <Row label="Mode">
          <Segmented
            options={SOLVE_MODES}
            value={form.mode}
            onChange={(mode) => set({ mode })}
          />
          <Tooltip>
            <TooltipTrigger asChild>
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={form.shortest}
                  onChange={(e) => set({ shortest: e.target.checked })}
                />
                <span>shortest</span>
              </label>
            </TooltipTrigger>
            <TooltipContent>
              The mate at the smallest limit; costs further searches
            </TooltipContent>
          </Tooltip>
        </Row>
        <Row label="Depths">
          <NumberField
            label="limit"
            tip="Attacker moves in the main line"
            value={vcf ? form.vcfLimit : form.vctLimit}
            onChange={(v) => set(vcf ? { vcfLimit: v } : { vctLimit: v })}
          />
          <NumberField
            label="threat"
            tip="Attacker moves in the VCF that tells a threat from an ordinary move"
            value={form.threatLimit}
            disabled={vcf}
            onChange={(threatLimit) => set({ threatLimit })}
          />
        </Row>
        <Row label="Budget">
          <NumberField
            label="seconds"
            tip="Time limit; empty for none"
            value={form.timeSec}
            placeholder="none"
            onChange={(timeSec) => set({ timeSec })}
          />
          <NumberField
            label="nodes"
            tip="Node limit; empty for none"
            value={form.maxNodes}
            placeholder="none"
            wide
            onChange={(maxNodes) => set({ maxNodes })}
          />
        </Row>
        <div className="flex items-center gap-2">
          {runningSec === null ? (
            <Button
              disabled={!idle || typeof query === "string"}
              onClick={() => typeof query !== "string" && onRun(query)}
            >
              <Play />
              Solve
            </Button>
          ) : (
            <Button variant="outline" onClick={onStop}>
              <Square />
              Stop
            </Button>
          )}
          {runningSec !== null && (
            <span className="text-muted-foreground">
              solving… {runningSec.toFixed(1)} s
            </span>
          )}
          {typeof query === "string" && (
            <span className="text-destructive">{query}</span>
          )}
        </div>
      </div>

      {run === null && runningSec === null && (
        <p className="text-sm text-muted-foreground">
          Asks quintet&apos;s mate solver directly on the position on the board.
        </p>
      )}

      {run !== null && (
        <RunCard
          run={run}
          stale={run.movesKey !== currentKey}
          pinned={pinned}
          onHover={onHoverRun}
          onTogglePin={onTogglePin}
        />
      )}
    </div>
  );
}

function RunCard({
  run,
  stale,
  pinned,
  onHover,
  onTogglePin,
}: {
  run: MateRun;
  stale: boolean;
  pinned: boolean;
  onHover: (hovered: boolean) => void;
  onTogglePin: () => void;
}) {
  const { query, answer } = run;
  const status =
    answer.status === "found"
      ? `found, ${answer.path.length} ${answer.path.length === 1 ? "move" : "moves"}`
      : answer.status === "none"
        ? "no mate"
        : "unknown (budget ran out)";
  const firstPly = run.ply + (query.attacker === run.turn ? 1 : 2);
  /** Its mate can go on the board: found, on the position shown. */
  const showable = answer.status === "found" && !stale;
  const nps =
    run.elapsedMs > 0 ? Math.round((run.nodes * 1000) / run.elapsedMs) : 0;
  return (
    <Card
      className={cn(
        "shadow-none",
        stale && "opacity-60",
        showable && "cursor-pointer hover:bg-muted/40",
        showable && pinned && "border-primary bg-muted/40",
      )}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
      onClick={showable ? onTogglePin : undefined}
    >
      <CardHeader>
        <CardTitle className="flex items-baseline gap-2">
          <span>
            {solveModeLabel(query.mode)} for {query.attacker}
          </span>
          <span
            className={cn(
              "text-sm font-normal",
              answer.status === "found"
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-muted-foreground",
            )}
          >
            {status}
          </span>
          {stale ? (
            <span className="ml-auto text-xs font-normal text-muted-foreground">
              earlier position (move {run.ply})
            </span>
          ) : (
            showable && (
              <span className="ml-auto text-xs font-normal text-muted-foreground">
                {pinned ? "pinned on the board" : "hover to show, click to pin"}
              </span>
            )
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-1 text-sm">
        {answer.status === "found" && (
          <>
            <p className="font-mono leading-relaxed break-words">
              {answer.path.map((p, i) => (
                <span key={i} className="mr-2 inline-block">
                  <span className="text-muted-foreground">{firstPly + i}.</span>
                  {pointToNotation(p)}
                </span>
              ))}
            </p>
            <Kv label="ends" value={formatMateEnd(answer.end)} />
          </>
        )}
        <Kv label="limits" value={describeLimits(query)} />
        <Kv
          label="cost"
          value={`${run.nodes.toLocaleString()} nodes in ${(run.elapsedMs / 1000).toFixed(2)} s (${nps.toLocaleString()} node/s)`}
        />
      </CardContent>
    </Card>
  );
}

function describeLimits(q: MateQueryDto): string {
  const parts: string[] = [];
  parts.push(`limit ${q.limit}`);
  if (q.mode !== "vcf") parts.push(`threat ${q.threatLimit}`);
  parts.push(
    q.maxNodes === null
      ? "no node limit"
      : `${q.maxNodes.toLocaleString()} nodes`,
  );
  parts.push(q.timeMs === null ? "no time limit" : `${q.timeMs / 1000} s`);
  if (q.shortest) parts.push("shortest");
  return parts.join(", ");
}

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-3">
      <span className="w-16 shrink-0 text-muted-foreground">{label}</span>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {children}
      </div>
    </div>
  );
}

/** A stone of the attacker's colour, then `text`. */
function AttackerLabel({ player, text }: { player: PlayerDto; text: string }) {
  return (
    <>
      <span
        className={cn(
          "size-3.5 shrink-0 rounded-full border border-neutral-500",
          player === "black" ? "bg-neutral-950" : "bg-neutral-50",
        )}
      />
      {/* Fills the rest of the button: the stone at its left, the text
          centred in what is left. */}
      <span className="flex-1 text-center">{text}</span>
    </>
  );
}

function Segmented<T extends string>({
  options,
  value,
  equalWidths,
  onChange,
}: {
  options: { id: T; label: React.ReactNode }[];
  value: T;
  /** All the buttons as wide as the widest. */
  equalWidths?: boolean;
  onChange: (v: T) => void;
}) {
  return (
    <div
      className={cn(
        "gap-1",
        equalWidths ? "grid auto-cols-fr grid-flow-col" : "flex flex-wrap",
      )}
    >
      {options.map((o) => (
        <Button
          key={o.id}
          size="sm"
          variant={o.id === value ? "secondary" : "ghost"}
          className={cn(o.id === value && "ring-1 ring-border")}
          onClick={() => onChange(o.id)}
        >
          {o.label}
        </Button>
      ))}
    </div>
  );
}

function NumberField({
  label,
  tip,
  value,
  placeholder,
  disabled,
  wide,
  onChange,
}: {
  label: string;
  tip: string;
  value: string;
  placeholder?: string;
  disabled?: boolean;
  wide?: boolean;
  onChange: (v: string) => void;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <label
          className={cn(
            "flex items-center gap-1.5",
            disabled && "text-muted-foreground opacity-50",
          )}
        >
          <span className="font-mono">{label}</span>
          <Input
            className={cn("h-8 text-right font-mono", wide ? "w-28" : "w-14")}
            inputMode="numeric"
            value={value}
            placeholder={placeholder}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value)}
          />
        </label>
      </TooltipTrigger>
      <TooltipContent>{tip}</TooltipContent>
    </Tooltip>
  );
}

function Kv({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline gap-2">
      <span className="w-12 shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 flex-1 font-mono">{value}</span>
    </div>
  );
}
