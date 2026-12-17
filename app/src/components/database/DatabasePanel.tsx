import { FolderOpen, LoaderCircle, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
import { conditionsText } from "./DatabaseSearchDialog";
import type { DatabaseFilters } from "./useDatabase";

/** The Database tab's tabs: the games found, or the moves played next. */
export type DatabaseView = "games" | "stats";

export interface DatabasePanelProps {
  info: DatabaseInfoDto | null;
  name: string;
  opening: boolean;
  filters: DatabaseFilters;
  /** The search's result for the board's position, or for no position. */
  result: DatabaseSearchDto | null;
  searching: boolean;
  turn: PlayerDto;
  onOpen: () => void;
  /** Opens the search conditions. */
  onOpenSearch: () => void;
  view: DatabaseView;
  onChangeView: (view: DatabaseView) => void;
  /** Plays a next move on the board. */
  onPlayMove: (p: PointDto) => void;
  /** The hovered next move, to mark on the board. */
  onHoverMove: (p: PointDto | null) => void;
  onLoadGame: (row: DatabaseGameRowDto) => void;
  onLoadMore: () => void;
}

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

/** The Database tab: the games of a RIF file the user opens that meet the
 * search conditions (set in the toolbar's Search) and the moves played next
 * in the board's position. The file is opened and closed in the toolbar's
 * menu in the time control's place. */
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
      <Conditions {...props} info={info} />
      <Results {...props} />
    </div>
  );
}

/** The search conditions in one line, which opens them. */
function Conditions(props: DatabasePanelProps & { info: DatabaseInfoDto }) {
  const conditions = conditionsText(props.filters, props.info);
  const text = conditions.length > 0 ? conditions.join(" · ") : "All games";
  return (
    <button
      type="button"
      className="-mx-1 flex min-w-0 items-center gap-1.5 self-start rounded-sm px-1 text-left text-xs text-muted-foreground hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
      title="Search conditions"
      onClick={props.onOpenSearch}
    >
      <Search className="size-3.5 shrink-0" />
      <span className="truncate">{text}</span>
    </button>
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
      <Tabs
        value={props.view}
        onValueChange={(v) => props.onChangeView(v as DatabaseView)}
      >
        <TabsList className="w-full">
          <TabsTrigger value="games">Games</TabsTrigger>
          <TabsTrigger value="stats">Stats</TabsTrigger>
        </TabsList>
        <TabsContent value="games">
          {r.games.length > 0 ? (
            <Games {...props} result={r} />
          ) : (
            <Empty>No games</Empty>
          )}
        </TabsContent>
        <TabsContent value="stats">
          {!props.filters.usePosition ? (
            <Empty>
              The moves played next are counted with Board position in
              Search.
            </Empty>
          ) : r.nextMoves.length > 0 ? (
            <NextMoves {...props} result={r} />
          ) : (
            <Empty>No next moves</Empty>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}

/** "Shotaro Tanaka" as "S. Tanaka": the first name by its initial. */
function shortName(name: string): string {
  const space = name.indexOf(" ");
  if (space <= 0) return name;
  const first = [...name.slice(0, space)][0];
  return `${first}. ${name.slice(space + 1).trim()}`;
}

/** A player's name; in portrait, where the table is narrow, the first name
 * by its initial. */
function PlayerName({ name }: { name: string }) {
  return (
    <>
      <span className="portrait:hidden">{name}</span>
      <span className="hidden portrait:inline" title={name}>
        {shortName(name)}
      </span>
    </>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="py-2 text-sm text-muted-foreground">{children}</p>;
}

function NextMoves(props: DatabasePanelProps & { result: DatabaseSearchDto }) {
  const moves = props.result.nextMoves;
  return (
    <div className="rounded-md border">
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
                <TableCell className="max-w-36 truncate">
                  <PlayerName name={g.black} />
                </TableCell>
                <TableCell className="max-w-36 truncate">
                  <PlayerName name={g.white} />
                </TableCell>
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
