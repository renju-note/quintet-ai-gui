import { MATE_TOGGLE_ON_CLASS } from "@/components/board/BoardControls";
import { Toggle } from "@/components/ui/toggle";
import type { DatabaseInfoDto } from "@/engine/types";
import { cn } from "@/lib/utils";
import { Stone } from "./Stone";
import {
  DEFAULT_DATABASE_FILTERS,
  type DatabaseFilters,
  type DecidedResult,
  type RuleFilter,
} from "./useDatabase";

const SELECT_CLASS =
  "h-8 min-w-0 rounded-md border border-input bg-transparent px-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30";

const RESULTS: { value: DecidedResult; label: string; short: string }[] = [
  { value: "black", label: "Black wins", short: "Black" },
  { value: "white", label: "White wins", short: "White" },
  { value: "draw", label: "Draw", short: "Draw" },
];

/** A toggle of a group, joined to its neighbours. */
const GROUPED =
  "rounded-none first:rounded-l-md last:rounded-r-md not-first:-ml-px";

/** Whether the detailed conditions (rule, years, results) are set apart
 * from the defaults. */
export function detailedConditionsSet(f: DatabaseFilters): boolean {
  const d = DEFAULT_DATABASE_FILTERS;
  return (
    f.rule !== d.rule ||
    f.yearFrom.trim() !== d.yearFrom ||
    f.yearTo.trim() !== d.yearTo ||
    f.results.length > 0
  );
}

/** The Database tab's detailed conditions, one a line: the rule, the
 * years and the results. */
export function DatabaseConditions({
  info,
  filters: f,
  onChangeFilters,
}: {
  info: DatabaseInfoDto;
  filters: DatabaseFilters;
  onChangeFilters: (f: DatabaseFilters) => void;
}) {
  const set = (patch: Partial<DatabaseFilters>) =>
    onChangeFilters({ ...f, ...patch });
  const rules = info.rules.filter((r) => r.games > 0);
  const from = Number.parseInt(f.yearFrom, 10);
  const to = Number.parseInt(f.yearTo, 10);
  return (
    <div className="grid grid-cols-[3.5rem_minmax(0,1fr)] items-center gap-x-2 gap-y-2 rounded-md border p-3 text-sm">
      <span className="text-muted-foreground">Rule</span>
      <select
        className={cn(SELECT_CLASS, "w-full")}
        aria-label="Rule"
        value={f.rule}
        onChange={(e) => set({ rule: e.target.value as RuleFilter })}
      >
        <option value="all">All rules</option>
        <option value="renju">Renju rules</option>
        <option value="gomoku">Gomoku rules</option>
        {rules.map((r) => (
          <option key={r.id} value={String(r.id)}>
            {r.name} ({r.games.toLocaleString()})
          </option>
        ))}
      </select>

      <span className="text-muted-foreground">Years</span>
      <div className="flex min-w-0 items-center gap-2">
        <select
          className={cn(SELECT_CLASS, "flex-1")}
          aria-label="From the year"
          value={f.yearFrom}
          onChange={(e) => set({ yearFrom: e.target.value })}
        >
          <option value="">From</option>
          {info.years
            .filter((y) => !(y > to))
            .map((y) => (
              <option key={y} value={String(y)}>
                {y}
              </option>
            ))}
        </select>
        –
        <select
          className={cn(SELECT_CLASS, "flex-1")}
          aria-label="To the year"
          value={f.yearTo}
          onChange={(e) => set({ yearTo: e.target.value })}
        >
          <option value="">To</option>
          {info.years
            .filter((y) => !(y < from))
            .map((y) => (
              <option key={y} value={String(y)}>
                {y}
              </option>
            ))}
        </select>
      </div>

      <span className="text-muted-foreground">Result</span>
      <div role="group" aria-label="Result" className="flex min-w-0">
        {RESULTS.map((r) => (
          <Toggle
            key={r.value}
            variant="outline"
            size="sm"
            className={cn("min-w-0 flex-1 px-2", GROUPED, MATE_TOGGLE_ON_CLASS)}
            aria-label={r.label}
            pressed={f.results.includes(r.value)}
            onPressedChange={(on) =>
              set({
                results: on
                  ? RESULTS.map((x) => x.value).filter(
                      (v) => v === r.value || f.results.includes(v),
                    )
                  : f.results.filter((v) => v !== r.value),
              })
            }
          >
            <Stone color={r.value} />
            {/* Where it is narrow, without "wins". */}
            <span className="truncate max-sm:hidden">{r.label}</span>
            <span className="truncate sm:hidden">{r.short}</span>
          </Toggle>
        ))}
      </div>
    </div>
  );
}
