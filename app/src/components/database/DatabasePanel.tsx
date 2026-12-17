import {
  CalendarDays,
  FolderOpen,
  Grid3x3,
  LoaderCircle,
  Trophy,
  Users,
} from "lucide-react";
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
import { conditions, type Condition } from "./DatabaseSearchDialog";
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
  view: DatabaseView;
  onChangeView: (view: DatabaseView) => void;
  /** Plays a next move on the board. */
  onPlayMove: (p: PointDto) => void;
  /** The hovered next move, to mark on the board. */
  onHoverMove: (p: PointDto | null) => void;
  /** Shows a game found over the board. */
  onLoadGame: (row: DatabaseGameRowDto) => void;
  /** The game shown over the board, if any. */
  previewIndex: number | null;
  onLoadMore: () => void;
}

export function resultText(r: GameResultDto): string {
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

/** A stone's colour as a small circle; a draw's as half of each. */
export function Stone({
  color,
  className,
}: {
  color: "black" | "white" | "draw";
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-block size-3 shrink-0 rounded-full border border-foreground/70",
        color === "black" && "bg-foreground/80",
        color === "draw" &&
          "bg-[linear-gradient(90deg,color-mix(in_oklab,var(--foreground)_80%,transparent)_50%,transparent_50%)]",
        className,
      )}
    />
  );
}

function ConditionIcon({ kind }: { kind: Condition["kind"] }) {
  const icon = "size-3.5 shrink-0";
  switch (kind) {
    case "position":
      return <Grid3x3 className={icon} />;
    case "players":
      return <Users className={icon} />;
    case "black":
      return <Stone color="black" />;
    case "white":
      return <Stone color="white" />;
    case "event":
      return <Trophy className={icon} />;
    case "years":
      return <CalendarDays className={icon} />;
    default:
      return null;
  }
}

/** The search conditions in one line, each by its icon; they are set in the
 * toolbar's Search. */
function Conditions(props: DatabasePanelProps & { info: DatabaseInfoDto }) {
  const list = conditions(props.filters, props.info);
  return (
    <div className="flex min-w-0 items-center gap-x-3 overflow-hidden text-xs whitespace-nowrap text-muted-foreground">
      {list.length === 0 ? (
        <span>All games</span>
      ) : (
        list.map((c) => (
          <span
            key={`${c.kind}-${c.label}`}
            className="flex min-w-0 items-center gap-1"
            title={c.text ? `${c.label}: ${c.text}` : c.label}
          >
            <ConditionIcon kind={c.kind} />
            {c.text && <span className="truncate">{c.text}</span>}
          </span>
        ))
      )}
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
      <div className="flex flex-wrap items-center gap-x-3 text-sm">
        <span className="font-medium">{r.total.toLocaleString()} games</span>
        {decided > 0 &&
          (
            [
              ["black", "Black wins", r.blackWins],
              ["draw", "Draws", r.draws],
              ["white", "White wins", r.whiteWins],
            ] as const
          ).map(([color, label, n]) => (
            <span
              key={color}
              className="flex items-center gap-1 text-muted-foreground tabular-nums"
              title={label}
            >
              <Stone color={color} />
              {percent(n, decided)}
            </span>
          ))}
      </div>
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
              <TableHead className="text-center">Result</TableHead>
              <TableHead>White</TableHead>
              <TableHead className="text-right">Moves</TableHead>
              {withNext && <TableHead>Next</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {r.games.map((g) => (
              <TableRow
                key={g.index}
                className="cursor-pointer"
                data-state={
                  g.index === props.previewIndex ? "selected" : undefined
                }
                title={`${g.tournament}${g.round ? ` (${g.round})` : ""} · ${g.rule} · #${g.id}`}
                onClick={() => props.onLoadGame(g)}
              >
                <TableCell className="tabular-nums text-muted-foreground">
                  {g.date}
                </TableCell>
                <TableCell className="max-w-36 truncate">
                  <PlayerName name={g.black} />
                </TableCell>
                <TableCell className="text-center tabular-nums">
                  {resultText(g.result)}
                </TableCell>
                <TableCell className="max-w-36 truncate">
                  <PlayerName name={g.white} />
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
