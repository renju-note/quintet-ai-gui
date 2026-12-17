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
  "h-8 rounded-md border border-input bg-transparent px-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30";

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

/** The conditions set apart from the defaults, in short: none for every
 * game. */
export function conditionsText(
  f: DatabaseFilters,
  info: DatabaseInfoDto | null,
): string[] {
  const out: string[] = [];
  if (f.usePosition) out.push("Board position");
  const black = f.black.trim();
  const white = f.white.trim();
  if (f.ignoreColors) {
    const names = [black, white].filter((n) => n !== "");
    if (names.length > 0) out.push(`Players: ${names.join(", ")}`);
  } else {
    if (black) out.push(`Black: ${black}`);
    if (white) out.push(`White: ${white}`);
  }
  if (f.tournament.trim()) out.push(`Event: ${f.tournament.trim()}`);
  const from = f.yearFrom.trim();
  const to = f.yearTo.trim();
  if (from || to) out.push(from === to ? from : `${from}–${to}`);
  if (f.rule === "renju") out.push("Renju rules");
  else if (f.rule === "gomoku") out.push("Gomoku rules");
  else if (f.rule !== "all") {
    const rule = info?.rules.find((r) => String(r.id) === f.rule);
    out.push(rule?.name ?? `Rule ${f.rule}`);
  }
  if (f.result === "black") out.push("Black wins");
  else if (f.result === "white") out.push("White wins");
  else if (f.result === "draw") out.push("Draws");
  return out;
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
    <div className="grid grid-cols-[auto_1fr] items-center gap-x-2 gap-y-2 text-sm min-[480px]:grid-cols-[auto_1fr_auto_1fr]">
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

