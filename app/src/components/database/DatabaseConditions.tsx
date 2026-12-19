import { Grid3x3 } from "lucide-react";
import { MATE_TOGGLE_ON_CLASS } from "@/components/board/BoardControls";
import { Toggle } from "@/components/ui/toggle";
import type { DatabaseInfoDto } from "@/engine/types";
import { cn } from "@/lib/utils";
import { Stone } from "./Stone";
import type { DatabaseFilters, DecidedResult, RuleFilter } from "./useDatabase";

const SELECT_CLASS =
  "h-8 min-w-0 rounded-md border border-input bg-transparent px-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30";

const RESULTS: { value: DecidedResult; label: string }[] = [
  { value: "black", label: "Black wins" },
  { value: "white", label: "White wins" },
  { value: "draw", label: "Draw" },
];

/** A toggle of a group, joined to its neighbours. */
const GROUPED = "rounded-none first:rounded-l-md last:rounded-r-md not-first:-ml-px";

function Label({ children }: { children: React.ReactNode }) {
  return <span className="shrink-0 text-xs text-muted-foreground">{children}</span>;
}

/** The Database tab's conditions besides the search box's tags: the
 * board's position and the results on one line, the rule and the years
 * on the next. */
export function DatabaseConditions({
  info,
  filters: f,
  onChangeFilters,
}: {
  info: DatabaseInfoDto;
  filters: DatabaseFilters;
  onChangeFilters: (f: DatabaseFilters) => void;
}) {
  const set = (patch: Partial<DatabaseFilters>) => onChangeFilters({ ...f, ...patch });
  const rules = info.rules.filter((r) => r.games > 0);
  const from = Number.parseInt(f.yearFrom, 10);
  const to = Number.parseInt(f.yearTo, 10);
  return (
    <div className="flex flex-col gap-2 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Toggle
          variant="outline"
          size="sm"
          className={cn("px-2.5", MATE_TOGGLE_ON_CLASS)}
          title="Only the games that reach the board's position"
          pressed={f.usePosition}
          onPressedChange={(usePosition) => set({ usePosition })}
        >
          <Grid3x3 />
          Position
        </Toggle>
        <div className="flex items-center gap-2">
          <Label>Result</Label>
          <div role="group" aria-label="Result" className="flex">
            {RESULTS.map((r) => (
              <Toggle
                key={r.value}
                variant="outline"
                size="sm"
                className={cn("px-2.5", GROUPED, MATE_TOGGLE_ON_CLASS)}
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
                {r.label}
              </Toggle>
            ))}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <label className="flex min-w-0 flex-1 items-center gap-2">
          <Label>Rule</Label>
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
        </label>
        <div className="flex items-center gap-2">
          <Label>Years</Label>
          <select
            className={SELECT_CLASS}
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
            className={SELECT_CLASS}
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
      </div>
    </div>
  );
}
