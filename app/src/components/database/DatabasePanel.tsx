import { FolderOpen, LoaderCircle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  percent,
  pointToNotation,
  type DatabaseGameRowDto,
  type DatabaseInfoDto,
  type DatabaseSearchDto,
  type GameResultDto,
  type PlayerDto,
  type PointDto,
} from "@/engine/types";
import { cn } from "@/lib/utils";
import type { DatabaseFilters, RuleFilter } from "./useDatabase";

export interface DatabasePanelProps {
  info: DatabaseInfoDto | null;
  name: string;
  opening: boolean;
  filters: DatabaseFilters;
  onChangeFilters: (f: DatabaseFilters) => void;
  /** The search's result for the board's position, or for no position. */
  result: DatabaseSearchDto | null;
  searching: boolean;
  turn: PlayerDto;
  onOpen: () => void;
  onClose: () => void;
  /** Plays a next move on the board. */
  onPlayMove: (p: PointDto) => void;
  /** The hovered next move, to mark on the board. */
  onHoverMove: (p: PointDto | null) => void;
  onLoadGame: (row: DatabaseGameRowDto) => void;
  onLoadMore: () => void;
}

const SELECT_CLASS =
  "h-8 rounded-md border border-input bg-transparent px-2 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30";

const INPUT_CLASS = "h-8 md:text-sm";

function resultText(r: GameResultDto): string {
  switch (r) {
    case "black":
      return "1–0";
    case "white":
      return "0–1";
    case "draw":
      return "½–½";
    default:
      return "?";
  }
}

/** The Database tab: a RIF file the user opens, searched by its games'
 * players, tournament, years, rule and result, and by the board's position,
 * with the moves played next in it. */
export function DatabasePanel(props: DatabasePanelProps) {
  const { info } = props;
  if (info === null) {
    return (
      <div className="flex flex-col items-start gap-3 text-sm text-muted-foreground">
        <p>
          Open a RIF file, the XML games database of RenjuNet (
          <code>.rif</code>, or <code>.rif.gz</code> as downloaded), to search
          its games by player, tournament, year, rule and result, and by the
          position on the board. The file is read on this device only, and
          opened again at the next start until you close it.
        </p>
        <Button size="sm" onClick={props.onOpen} disabled={props.opening}>
          {props.opening ? (
            <LoaderCircle className="animate-spin" />
          ) : (
            <FolderOpen />
          )}
          {props.opening ? "Reading…" : "Open RIF file…"}
        </Button>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      <Header {...props} info={info} />
      <Filters {...props} info={info} />
      <Results {...props} />
    </div>
  );
}

function Header(props: DatabasePanelProps & { info: DatabaseInfoDto }) {
  const { info } = props;
  return (
    <div className="flex items-center gap-2 text-sm">
      <div className="min-w-0 flex-1 truncate">
        <span className="font-medium">{props.name}</span>
        <span className="text-muted-foreground">
          {" "}
          · {info.games.toLocaleString()} games
          {info.date && ` · ${info.date}`}
        </span>
      </div>
      <Button
        size="sm"
        variant="outline"
        onClick={props.onOpen}
        disabled={props.opening}
      >
        {props.opening ? <LoaderCircle className="animate-spin" /> : <FolderOpen />}
        Open…
      </Button>
      <Button
        size="sm"
        variant="ghost"
        onClick={props.onClose}
        aria-label="Close the database"
        title="Close, and do not open it at the next start"
      >
        <X />
      </Button>
    </div>
  );
}

function Filters(props: DatabasePanelProps & { info: DatabaseInfoDto }) {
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

function Results(props: DatabasePanelProps) {
  const r = props.result;
  if (r === null) {
    return props.searching ? (
      <p className="text-sm text-muted-foreground">Searching…</p>
    ) : null;
  }
  const decided = r.blackWins + r.whiteWins + r.draws;
  return (
    <div
      className={cn(
        "flex flex-col gap-3 transition-opacity",
        props.searching && "opacity-60",
      )}
    >
      <p className="text-sm">
        <span className="font-medium">{r.total.toLocaleString()} games</span>
        {decided > 0 && (
          <span className="text-muted-foreground">
            {" "}
            · Black {percent(r.blackWins, decided)} · Draw{" "}
            {percent(r.draws, decided)} · White {percent(r.whiteWins, decided)}
          </span>
        )}
        {props.filters.usePosition && r.ended > 0 && (
          <span className="text-muted-foreground">
            {" "}
            · {r.ended.toLocaleString()} end here
          </span>
        )}
      </p>
      {props.filters.usePosition && r.nextMoves.length > 0 && (
        <NextMoves {...props} result={r} />
      )}
      {r.games.length > 0 && <Games {...props} result={r} />}
    </div>
  );
}

function NextMoves(props: DatabasePanelProps & { result: DatabaseSearchDto }) {
  const moves = props.result.nextMoves;
  return (
    <div className="max-h-64 overflow-y-auto rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Next</TableHead>
            <TableHead className="text-right">Games</TableHead>
            <TableHead className="text-right">Black</TableHead>
            <TableHead className="text-right">Draw</TableHead>
            <TableHead className="text-right">White</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody onMouseLeave={() => props.onHoverMove(null)}>
          {moves.map((m) => {
            const decided = m.blackWins + m.whiteWins + m.draws;
            return (
              <TableRow
                key={`${m.point.x}-${m.point.y}`}
                className="cursor-pointer"
                onMouseEnter={() => props.onHoverMove(m.point)}
                onClick={() => props.onPlayMove(m.point)}
              >
                <TableCell className="font-medium">
                  {pointToNotation(m.point)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {m.games.toLocaleString()}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {percent(m.blackWins, decided)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {percent(m.draws, decided)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {percent(m.whiteWins, decided)}
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}

function Games(props: DatabasePanelProps & { result: DatabaseSearchDto }) {
  const r = props.result;
  const withNext = props.filters.usePosition;
  return (
    <div className="flex flex-col gap-2">
      <div className="rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Black</TableHead>
              <TableHead>White</TableHead>
              <TableHead className="text-center">Result</TableHead>
              <TableHead className="text-right">Moves</TableHead>
              {withNext && <TableHead>Next</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {r.games.map((g) => (
              <TableRow
                key={g.index}
                className="cursor-pointer"
                title={`${g.tournament}${g.round ? ` (${g.round})` : ""} · ${g.rule} · #${g.id}`}
                onClick={() => props.onLoadGame(g)}
              >
                <TableCell className="tabular-nums text-muted-foreground">
                  {g.date}
                </TableCell>
                <TableCell className="max-w-36 truncate">{g.black}</TableCell>
                <TableCell className="max-w-36 truncate">{g.white}</TableCell>
                <TableCell className="text-center tabular-nums">
                  {resultText(g.result)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {g.moves}
                </TableCell>
                {withNext && (
                  <TableCell>{g.next ? pointToNotation(g.next) : "–"}</TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {r.games.length < r.total && (
        <Button
          size="sm"
          variant="outline"
          className="self-center"
          onClick={props.onLoadMore}
        >
          More ({(r.total - r.games.length).toLocaleString()} left)
        </Button>
      )}
    </div>
  );
}
