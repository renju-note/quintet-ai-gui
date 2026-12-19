import {
  FolderOpen,
  Grid3x3,
  LoaderCircle,
  SearchX,
  SlidersHorizontal,
} from "lucide-react";
import { MATE_TOGGLE_ON_CLASS } from "@/components/board/BoardControls";
import { Button } from "@/components/ui/button";
import { Toggle } from "@/components/ui/toggle";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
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
  type DatabaseSuggestionDto,
  type GameResultDto,
  type PlayerDto,
  type PointDto,
} from "@/engine/types";
import { cn } from "@/lib/utils";
import {
  DatabaseConditions,
  detailedConditionsSet,
} from "./DatabaseConditions";
import { DatabaseTagsInput } from "./DatabaseTagsInput";
import { Stone } from "./Stone";
import {
  DEFAULT_DATABASE_FILTERS,
  filtersAreDefault,
  type DatabaseFilters,
} from "./useDatabase";

/** The Database tab's tabs: the games found, or the moves played next. */
export type DatabaseView = "games" | "stats";

export interface DatabasePanelProps {
  info: DatabaseInfoDto | null;
  name: string;
  opening: boolean;
  filters: DatabaseFilters;
  onChangeFilters: (f: DatabaseFilters) => void;
  /** Up to `limit` players and tournaments whose names hold `text`. */
  onSuggest: (text: string, limit: number) => Promise<DatabaseSuggestionDto[]>;
  /** Whether the detailed conditions are shown under the search box. */
  showConditions: boolean;
  onToggleConditions: (show: boolean) => void;
  /** The search box's input, to focus from the toolbar's Search. */
  searchInputRef?: React.RefObject<HTMLInputElement | null>;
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
 * players and events of its search box and the conditions under it, and
 * the moves played next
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
      <SearchBar {...props} />
      {props.showConditions && (
        <DatabaseConditions
          info={info}
          filters={props.filters}
          onChangeFilters={props.onChangeFilters}
        />
      )}
      <Results {...props} />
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
              The moves played next are counted with Position on.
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

/** A toggle with a tooltip; the span keeps the tooltip's data-state off the
 * toggle, whose own data-state="on" colours it. */
function TooltipToggle({
  tooltip,
  ...props
}: React.ComponentProps<typeof Toggle> & { tooltip: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="flex">
          <Toggle
            variant="outline"
            aria-label={tooltip}
            {...props}
            className={cn(MATE_TOGGLE_ON_CLASS, props.className)}
          />
        </span>
      </TooltipTrigger>
      <TooltipContent>{tooltip}</TooltipContent>
    </Tooltip>
  );
}

/** The search box, between the position's toggle and the buttons of the
 * detailed conditions and of Reset. */
function SearchBar(props: DatabasePanelProps) {
  const f = props.filters;
  const detailed = detailedConditionsSet(f);
  return (
    <div className="flex items-start gap-1.5">
      <TooltipToggle
        tooltip={
          f.usePosition
            ? "Position: the games that reach the board's position"
            : "Position: off, the games in any position"
        }
        pressed={f.usePosition}
        onPressedChange={(usePosition) =>
          props.onChangeFilters({ ...f, usePosition })
        }
      >
        <Grid3x3 />
      </TooltipToggle>
      <div className="min-w-0 flex-1">
        <DatabaseTagsInput
          tags={f.tags}
          onChangeTags={(tags) => props.onChangeFilters({ ...f, tags })}
          onSuggest={props.onSuggest}
          inputRef={props.searchInputRef}
        />
      </div>
      <TooltipToggle
        tooltip={
          props.showConditions
            ? "Hide the rule, years and result"
            : "Rule, years and result"
        }
        className="relative"
        pressed={props.showConditions}
        onPressedChange={props.onToggleConditions}
      >
        <SlidersHorizontal />
        {detailed && !props.showConditions && (
          // The conditions hidden are set.
          <span className="absolute top-1 right-1 size-1.5 rounded-full bg-purple-500" />
        )}
      </TooltipToggle>
      <Tooltip>
        <TooltipTrigger asChild>
          {/* A span keeps the tooltip while the button is disabled. */}
          <span className="flex">
            <Button
              variant="outline"
              size="icon"
              aria-label="Reset the search conditions"
              disabled={filtersAreDefault(f)}
              onClick={() => props.onChangeFilters(DEFAULT_DATABASE_FILTERS)}
            >
              <SearchX />
            </Button>
          </span>
        </TooltipTrigger>
        <TooltipContent>Reset the search conditions</TooltipContent>
      </Tooltip>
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
