import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { DatabaseInfoDto } from "@/engine/types";
import {
  DEFAULT_DATABASE_FILTERS,
  type DatabaseFilters,
  type RuleFilter,
} from "./useDatabase";

const SELECT_CLASS =
  "h-8 w-full min-w-0 rounded-md border border-input bg-transparent px-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30";

const INPUT_CLASS = "h-8 md:text-sm";

/** The toolbar's Search: the Database tab's search conditions, the tab's
 * results following them as they are typed. */
export function DatabaseSearchDialog({
  open,
  onOpenChange,
  info,
  filters,
  onChangeFilters,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  info: DatabaseInfoDto | null;
  filters: DatabaseFilters;
  onChangeFilters: (f: DatabaseFilters) => void;
}) {
  return (
    <Dialog open={open && info !== null} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined} className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Search the database</DialogTitle>
        </DialogHeader>
        {info !== null && (
          <Filters
            info={info}
            filters={filters}
            onChangeFilters={onChangeFilters}
          />
        )}
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onChangeFilters(DEFAULT_DATABASE_FILTERS)}
          >
            Reset
          </Button>
          <DialogClose asChild>
            <Button>Done</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** One condition set apart from the defaults, in short: what it is about
 * (a stone's colour or an icon) and its value. */
export interface Condition {
  kind: "position" | "players" | "black" | "white" | "event" | "years" | "other";
  /** Empty for the board's position, which shows as its icon alone. */
  text: string;
  /** What it is, in words. */
  label: string;
}

/** The conditions set apart from the defaults: none for every game. */
export function conditions(
  f: DatabaseFilters,
  info: DatabaseInfoDto | null,
): Condition[] {
  const out: Condition[] = [];
  if (f.usePosition) {
    out.push({ kind: "position", text: "", label: "Board position" });
  }
  const black = f.black.trim();
  const white = f.white.trim();
  if (f.ignoreColors) {
    const names = [black, white].filter((n) => n !== "");
    if (names.length > 0) {
      out.push({
        kind: "players",
        text: names.join(", "),
        label: "Players in either colour",
      });
    }
  } else {
    if (black) out.push({ kind: "black", text: black, label: "Black" });
    if (white) out.push({ kind: "white", text: white, label: "White" });
  }
  const event = f.tournament.trim();
  if (event) out.push({ kind: "event", text: event, label: "Event" });
  const from = f.yearFrom.trim();
  const to = f.yearTo.trim();
  if (from || to) {
    out.push({
      kind: "years",
      text: from === to ? from : `${from}–${to}`,
      label: "Years",
    });
  }
  let rule: string | null = null;
  if (f.rule === "renju") rule = "Renju rules";
  else if (f.rule === "gomoku") rule = "Gomoku rules";
  else if (f.rule !== "all") {
    rule =
      info?.rules.find((r) => String(r.id) === f.rule)?.name ??
      `Rule ${f.rule}`;
  }
  if (rule) out.push({ kind: "other", text: rule, label: "Rule" });
  const result =
    f.result === "black"
      ? "Black wins"
      : f.result === "white"
        ? "White wins"
        : f.result === "draw"
          ? "Draws"
          : null;
  if (result) out.push({ kind: "other", text: result, label: "Result" });
  return out;
}

/** Whether the search conditions are the defaults, as typed or not. */
export function filtersAreDefault(f: DatabaseFilters): boolean {
  const d = DEFAULT_DATABASE_FILTERS;
  return (
    f.usePosition === d.usePosition &&
    f.ignoreColors === d.ignoreColors &&
    f.black.trim() === d.black &&
    f.white.trim() === d.white &&
    f.tournament.trim() === d.tournament &&
    f.yearFrom.trim() === d.yearFrom &&
    f.yearTo.trim() === d.yearTo &&
    f.rule === d.rule &&
    f.result === d.result
  );
}

function Filters(props: {
  info: DatabaseInfoDto;
  filters: DatabaseFilters;
  onChangeFilters: (f: DatabaseFilters) => void;
}) {
  const f = props.filters;
  const set = (patch: Partial<DatabaseFilters>) =>
    props.onChangeFilters({ ...f, ...patch });
  const rules = props.info.rules.filter((r) => r.games > 0);
  return (
    <div className="grid grid-cols-[3.5rem_minmax(0,1fr)] items-center gap-x-2 gap-y-2 text-sm min-[480px]:grid-cols-[3.5rem_minmax(0,1fr)_3.5rem_minmax(0,1fr)]">
      <label className="col-span-2 flex items-center gap-2">
        <input
          type="checkbox"
          checked={f.usePosition}
          onChange={(e) => set({ usePosition: e.target.checked })}
        />
        Board position
      </label>
      <label className="col-span-2 flex items-center gap-2">
        <input
          type="checkbox"
          checked={f.ignoreColors}
          onChange={(e) => set({ ignoreColors: e.target.checked })}
        />
        Players in either colour
      </label>

      <span className="text-muted-foreground">Black</span>
      <Input
        className={INPUT_CLASS}
        value={f.black}
        placeholder="name"
        onChange={(e) => set({ black: e.target.value })}
      />
      <span className="text-muted-foreground">White</span>
      <Input
        className={INPUT_CLASS}
        value={f.white}
        placeholder="name"
        onChange={(e) => set({ white: e.target.value })}
      />

      <span className="text-muted-foreground">Event</span>
      <Input
        className={INPUT_CLASS}
        value={f.tournament}
        placeholder="tournament"
        onChange={(e) => set({ tournament: e.target.value })}
      />
      <span className="text-muted-foreground">Years</span>
      <div className="flex items-center gap-1">
        <Input
          className={INPUT_CLASS}
          inputMode="numeric"
          value={f.yearFrom}
          placeholder="from"
          onChange={(e) => set({ yearFrom: e.target.value })}
        />
        –
        <Input
          className={INPUT_CLASS}
          inputMode="numeric"
          value={f.yearTo}
          placeholder="to"
          onChange={(e) => set({ yearTo: e.target.value })}
        />
      </div>

      <span className="text-muted-foreground">Rule</span>
      <select
        className={SELECT_CLASS}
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
      <span className="text-muted-foreground">Result</span>
      <select
        className={SELECT_CLASS}
        value={f.result}
        onChange={(e) =>
          set({ result: e.target.value as DatabaseFilters["result"] })
        }
      >
        <option value="any">Any</option>
        <option value="black">Black wins</option>
        <option value="white">White wins</option>
        <option value="draw">Draw</option>
      </select>
    </div>
  );
}

