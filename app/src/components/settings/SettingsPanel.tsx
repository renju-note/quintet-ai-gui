import { ArrowLeftRight, RotateCcw } from "lucide-react";
import { Fragment, useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  isPresetPlayer,
  swapPresetParams,
  timePresetOf,
  type EngineParamDto,
  type PlayerSettings,
  type PresetDto,
} from "@/engine/types";
import { cn } from "@/lib/utils";

export interface SettingsPanelProps {
  /** Opens a file dialog for an external engine; absent where external
   * engines cannot run (the browser, mobile). */
  onPickExternal?: () => Promise<string | null>;
  presets: PresetDto[];
  engineParams: EngineParamDto[];
  players: [PlayerSettings, PlayerSettings];
  onChange: (idx: 0 | 1, next: PlayerSettings) => void;
  /** Black and White side by side, or on tabs of their own. */
  layout?: "columns" | "tabs";
}

const SIDES = [
  { idx: 0 as const, label: "Black", stone: "bg-neutral-950" },
  { idx: 1 as const, label: "White", stone: "bg-neutral-50" },
];

/** Per-colour engine settings: which engine, its time control and the
 * built-in engine's search parameters. Black on the left and White on the
 * right, or on a tab each. */
export function SettingsPanel({
  onPickExternal,
  presets,
  engineParams,
  players,
  onChange,
  layout = "columns",
}: SettingsPanelProps) {
  const column = (s: (typeof SIDES)[number]) => (
    <PlayerColumn
      side={s}
      onPickExternal={onPickExternal}
      presets={presets}
      engineParams={engineParams}
      player={players[s.idx]}
      other={players[s.idx === 0 ? 1 : 0]}
      onChange={(next) => onChange(s.idx, next)}
    />
  );

  if (layout === "tabs") {
    return (
      <Tabs defaultValue="black" className="min-h-0 flex-1 gap-4">
        <TabsList className="w-full shrink-0">
          {SIDES.map((s) => (
            <TabsTrigger key={s.idx} value={s.label.toLowerCase()}>
              <StoneDot stone={s.stone} />
              {s.label}
            </TabsTrigger>
          ))}
        </TabsList>
        {SIDES.map((s) => (
          <TabsContent
            key={s.idx}
            value={s.label.toLowerCase()}
            className="min-h-0 overflow-y-auto"
          >
            {column(s)}
          </TabsContent>
        ))}
      </Tabs>
    );
  }

  return (
    <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-6 overflow-y-auto">
      {SIDES.map((s) => (
        <Fragment key={s.idx}>
          {s.idx === 1 && (
            <Separator orientation="vertical" className="h-auto self-stretch" />
          )}
          {column(s)}
        </Fragment>
      ))}
    </div>
  );
}

function StoneDot({ stone, className }: { stone: string; className?: string }) {
  return (
    <span
      className={cn(
        "size-3.5 shrink-0 rounded-full border border-neutral-500",
        stone,
        className,
      )}
    />
  );
}

function PlayerColumn({
  side,
  onPickExternal,
  presets,
  engineParams,
  player,
  other,
  onChange,
}: {
  side: (typeof SIDES)[number];
  onPickExternal?: () => Promise<string | null>;
  presets: PresetDto[];
  engineParams: EngineParamDto[];
  player: PlayerSettings;
  other: PlayerSettings;
  onChange: (next: PlayerSettings) => void;
}) {
  const update = (patch: Partial<PlayerSettings>) =>
    onChange({ ...player, ...patch });
  const custom =
    !player.manual && !presets.some((p) => isPresetPlayer(player, p));
  const otherLabel = side.idx === 0 ? "White" : "Black";

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <StoneDot stone={side.stone} className="size-4" />
        {/* Below the dialog's title (text-lg). */}
        <h2 className="text-base font-semibold">{side.label}</h2>
        {custom && (
          <span className="text-xs text-muted-foreground">(Custom)</span>
        )}
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              size="sm"
              variant="outline"
              className="ml-auto"
              onClick={() =>
                // Keep this side's external engine when the other has none.
                onChange({
                  ...other,
                  externalCommand:
                    other.externalCommand || player.externalCommand,
                })
              }
            >
              <ArrowLeftRight />
              Copy from {otherLabel}
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            Give {side.label} {otherLabel}&apos;s settings
          </TooltipContent>
        </Tooltip>
      </div>

      <EngineSection
        onPickExternal={onPickExternal}
        player={player}
        onChange={onChange}
      />
      <Separator />
      {player.manual ? (
        <p className="text-sm text-muted-foreground">
          You play {side.label} by clicking the board on its turns.
        </p>
      ) : (
        <>
          <PresetSection presets={presets} player={player} update={update} />
          <Separator />
          <ParamsSection
            presets={presets}
            engineParams={engineParams}
            player={player}
            update={update}
          />
        </>
      )}
    </div>
  );
}

interface SectionProps {
  player: PlayerSettings;
  update: (patch: Partial<PlayerSettings>) => void;
}

function EngineSection({
  onPickExternal,
  player,
  onChange,
}: {
  onPickExternal?: () => Promise<string | null>;
  player: PlayerSettings;
  onChange: (next: PlayerSettings) => void;
}) {
  const manual = player.manual === true;
  const external = !manual && player.engine === "external";
  const builtin = !manual && !external;
  const remembered = player.externalCommand !== "";
  // Coming back from Default or Manual reuses the engine chosen before; the dialog
  // opens when there is none yet, or when External is already selected (to
  // choose another). Selected while the dialog is open. Cancelling goes back
  // to what was selected before.
  const pickExternal = async () => {
    if (!onPickExternal) return;
    if (!external && remembered) {
      onChange({ ...player, engine: "external", manual: false });
      return;
    }
    onChange({ ...player, engine: "external", manual: false });
    const path = await onPickExternal().catch(() => null);
    if (path !== null) {
      onChange({
        ...player,
        engine: "external",
        manual: false,
        externalCommand: path,
      });
    } else {
      onChange(
        external || remembered ? player : { ...player, engine: "alphabeta" },
      );
    }
  };

  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">Engine</h3>
      <div className="flex flex-wrap items-center gap-2">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              size="sm"
              className="w-24"
              variant={builtin ? "default" : "outline"}
              onClick={() =>
                onChange({ ...player, engine: "alphabeta", manual: false })
              }
            >
              Default
            </Button>
          </TooltipTrigger>
          <TooltipContent>The built-in AlphaBeta engine</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              size="sm"
              className="w-24"
              variant={manual ? "default" : "outline"}
              onClick={() => onChange({ ...player, manual: true })}
            >
              Manual
            </Button>
          </TooltipTrigger>
          <TooltipContent>
            You play this colour on the board, also after Start
          </TooltipContent>
        </Tooltip>
      </div>
      {/* External engines run only in the desktop app. */}
      {onPickExternal && (
        <div className="flex min-w-0 items-center gap-2">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                size="sm"
                className="w-24 shrink-0"
                variant={external ? "default" : "outline"}
                onClick={() => void pickExternal()}
              >
                External
              </Button>
            </TooltipTrigger>
            <TooltipContent>
              {external
                ? "Choose another piskvork engine"
                : remembered
                  ? "Use the piskvork engine chosen before"
                  : "Choose a piskvork engine to run as a child process"}
            </TooltipContent>
          </Tooltip>
          {external && player.externalCommand && (
            <PathField path={player.externalCommand} />
          )}
        </div>
      )}
    </section>
  );
}

/** A read-only path that keeps its end in view: a long one is cut off at
 * the start. Shown in full on hover or focus. */
function PathField({ path }: { path: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {/* Right-to-left so that overflow cuts the start; the path itself
            stays left-to-right inside. */}
        <div
          dir="rtl"
          tabIndex={0}
          role="textbox"
          aria-readonly
          aria-label="External engine path"
          className="flex h-8 min-w-0 flex-1 items-center justify-end rounded-md border border-input px-3 font-mono text-xs shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"
        >
          <span className="min-w-0 truncate">
            <bdi dir="ltr">{path}</bdi>
          </span>
        </div>
      </TooltipTrigger>
      <TooltipContent className="max-w-96 font-mono break-all">
        {path}
      </TooltipContent>
    </Tooltip>
  );
}

function PresetSection({
  presets,
  player,
  update,
}: SectionProps & { presets: PresetDto[] }) {
  const active = timePresetOf(player, presets);
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">Preset</h3>
      <div className="flex flex-wrap items-center gap-1">
        {presets.map((p) => (
          <Tooltip key={p.name}>
            <TooltipTrigger asChild>
              <Button
                size="sm"
                variant={active?.name === p.name ? "secondary" : "ghost"}
                className={cn(active?.name === p.name && "ring-1 ring-border")}
                onClick={() =>
                  update({
                    turnMs: p.turnMs,
                    fraction: p.fraction,
                    maxNodes: p.maxNodes,
                    timePreset: p.name,
                    params: swapPresetParams(player.params, active, p),
                  })
                }
              >
                {p.label}
              </Button>
            </TooltipTrigger>
            <TooltipContent>{p.summary}</TooltipContent>
          </Tooltip>
        ))}
      </div>
    </section>
  );
}

/** One row of the Parameters section. */
interface ParamRow {
  name: string;
  summary: string;
  value: number;
  /** What the row's reset button goes back to. */
  defaultValue: number;
  min: number;
  max: number;
  disabled?: boolean;
  set: (value: number) => void;
}

/** The time control's numbers, as rows; their defaults are the preset last
 * picked. The external engine gets the whole turn and has no node cap. */
function timeRows(
  base: PresetDto | null,
  player: PlayerSettings,
  update: SectionProps["update"],
): ParamRow[] {
  const external = player.engine === "external";
  return [
    {
      name: "turn_ms",
      summary: "Time for one move in milliseconds; 0: no time limit",
      value: player.turnMs,
      defaultValue: base?.turnMs ?? player.turnMs,
      min: 0,
      max: 3_600_000,
      set: (v) => update({ turnMs: v }),
    },
    {
      name: "alphabeta_share",
      summary: external
        ? "The external engine gets the whole turn"
        : "Share of the turn AlphaBeta searches, in percent",
      value: Math.round(player.fraction * 100),
      defaultValue: Math.round((base?.fraction ?? player.fraction) * 100),
      min: 1,
      max: 100,
      disabled: external,
      set: (v) => update({ fraction: v / 100 }),
    },
    {
      name: "max_nodes",
      summary: external
        ? "The external engine has no node cap"
        : "Node cap of one search; 0: no cap",
      value: player.maxNodes,
      defaultValue: base?.maxNodes ?? player.maxNodes,
      min: 0,
      max: Number.MAX_SAFE_INTEGER,
      disabled: external,
      set: (v) => update({ maxNodes: v }),
    },
  ];
}

function ParamsSection({
  presets,
  engineParams,
  player,
  update,
}: SectionProps & { presets: PresetDto[]; engineParams: EngineParamDto[] }) {
  const groups = useMemo(() => {
    const map = new Map<string, EngineParamDto[]>();
    for (const p of engineParams) {
      map.set(p.group, [...(map.get(p.group) ?? []), p]);
    }
    return [...map.entries()];
  }, [engineParams]);

  const setParam = (p: EngineParamDto, value: number) => {
    const next = { ...player.params };
    if (value === p.defaultValue) {
      delete next[p.name];
    } else {
      next[p.name] = value;
    }
    update({ params: next });
  };

  // Like the time control, the parameters' defaults are the preset last
  // picked: the engine's own defaults with the preset's changes.
  const base =
    presets.find((p) => p.name === player.timePreset) ?? presets[0] ?? null;
  const time = timeRows(base, player, update);
  const rowGroups: [string, ParamRow[]][] = [["Time control", time]];
  if (player.engine === "alphabeta") {
    for (const [group, params] of groups) {
      rowGroups.push([
        group,
        params.map((p) => {
          const defaultValue = base?.params[p.name] ?? p.defaultValue;
          return {
            name: p.name,
            summary: `${p.summary} (default ${defaultValue}, up to ${p.max})`,
            value: player.params[p.name] ?? p.defaultValue,
            defaultValue,
            min: 0,
            max: p.max,
            set: (v) => setParam(p, v),
          };
        }),
      ]);
    }
  }
  const alphabeta = player.engine === "alphabeta";
  const changed = rowGroups
    .flatMap(([, rows]) => rows)
    .filter((r) => !r.disabled && r.value !== r.defaultValue).length;
  // Only what the rows show: the external engine keeps its hidden numbers.
  const resetAll = () =>
    update({
      turnMs: time[0].defaultValue,
      ...(alphabeta && {
        fraction: time[1].defaultValue / 100,
        maxNodes: time[2].defaultValue,
        params: { ...base?.params },
      }),
    });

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
          onClick={resetAll}
        >
          <RotateCcw />
          Reset
        </Button>
      </div>
      {rowGroups.map(([group, rows]) => (
        <div key={group} className="flex flex-col gap-1">
          <h4 className="text-xs font-medium text-muted-foreground">{group}</h4>
          {rows.map((r) => (
            <ParamRowView key={r.name} row={r} />
          ))}
        </div>
      ))}
    </section>
  );
}

function ParamRowView({ row }: { row: ParamRow }) {
  const modified = !row.disabled && row.value !== row.defaultValue;
  return (
    <div className="flex items-center gap-2">
      <Tooltip>
        <TooltipTrigger asChild>
          <span
            className={cn(
              "min-w-0 flex-1 truncate font-mono text-xs",
              modified && "font-semibold text-blue-700 dark:text-blue-300",
              row.disabled && "text-muted-foreground",
            )}
          >
            {row.name}
          </span>
        </TooltipTrigger>
        <TooltipContent side="top">{row.summary}</TooltipContent>
      </Tooltip>
      <NumberField
        className="h-7 w-24 text-right font-mono text-xs md:text-xs"
        value={row.value}
        min={row.min}
        max={row.max}
        disabled={row.disabled}
        onCommit={row.set}
      />
      <Button
        size="icon"
        variant="ghost"
        className="size-7"
        disabled={!modified}
        onClick={() => row.set(row.defaultValue)}
        aria-label={`Reset ${row.name}`}
      >
        <RotateCcw />
      </Button>
    </div>
  );
}

/** A whole-number input that applies its value on Enter or blur, clamped to
 * `[min, max]`, and goes back to `value` when the text is not a number. */
function NumberField({
  value,
  min,
  max,
  disabled,
  className,
  onCommit,
}: {
  value: number;
  min: number;
  max: number;
  disabled?: boolean;
  className?: string;
  onCommit: (v: number) => void;
}) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);

  const commit = () => {
    const n = Number(text.replace(/[,_\s]/g, ""));
    if (text.trim() === "" || !Number.isFinite(n)) {
      setText(String(value));
      return;
    }
    const clamped = Math.min(max, Math.max(min, Math.round(n)));
    setText(String(clamped));
    if (clamped !== value) onCommit(clamped);
  };

  return (
    <Input
      inputMode="numeric"
      className={className}
      value={text}
      disabled={disabled}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") commit();
        if (e.key === "Escape") setText(String(value));
      }}
    />
  );
}
