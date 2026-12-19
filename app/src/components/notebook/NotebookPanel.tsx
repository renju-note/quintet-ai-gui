import { FolderOpen, Save } from "lucide-react";
import { Stone } from "@/components/database/Stone";
import { Button } from "@/components/ui/button";
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceIcon,
  TraceLine,
  TraceTitle,
} from "@/components/ui/trace";
import {
  formatWinRate,
  movesKey,
  pointToNotation,
  type PlayerDto,
  type PointDto,
} from "@/engine/types";
import { cn } from "@/lib/utils";

export interface NotebookPanelProps {
  /** Every move of the game, including those after the current ply. */
  allMoves: PointDto[];
  ply: number;
  /** Black's win rate by position, keyed by `movesKey`. */
  evalHistory: Record<string, number>;
  onSelectPly: (ply: number) => void;
  /** Opens a game file. */
  onOpenFile: () => void;
  /** Saves the game to a file. */
  onSaveFile: () => void;
}

/** The Notebook tab: the file's actions in one row, then the start position
 * and one line per move. */
export function NotebookPanel({
  allMoves,
  ply,
  evalHistory,
  onSelectPly,
  onOpenFile,
  onSaveFile,
}: NotebookPanelProps) {
  return (
    <div className="flex flex-col">
      <div className="sticky top-0 z-10 flex items-center gap-1 border-b bg-background py-2">
        <Button variant="ghost" size="sm" onClick={onOpenFile}>
          <FolderOpen />
          Open
        </Button>
        <Button variant="ghost" size="sm" onClick={onSaveFile}>
          <Save />
          Save
        </Button>
        <span className="ml-auto pr-1 text-sm text-muted-foreground tabular-nums">
          {allMoves.length === 1 ? "1 move" : `${allMoves.length} moves`}
        </span>
      </div>
      <Trace className="py-2">
        {Array.from({ length: allMoves.length + 1 }, (_, i) => {
          const move = i > 0 ? allMoves[i - 1] : null;
          const black = evalHistory[movesKey(allMoves.slice(0, i))];
          return (
            <NotebookRow
              key={i}
              ply={i}
              label={move ? `${i}. ${pointToNotation(move)}` : "Start position"}
              player={move ? (i % 2 === 1 ? "black" : "white") : null}
              evaluation={
                typeof black === "number" ? `${formatWinRate(black, false)}%` : "—"
              }
              current={i === ply}
              ahead={i > ply}
              onSelect={() => onSelectPly(i)}
            />
          );
        })}
      </Trace>
    </div>
  );
}

interface NotebookRowProps {
  ply: number;
  label: string;
  /** Who played the move; null for the start position. */
  player: PlayerDto | null;
  /** Black's win rate in the position after the move. */
  evaluation: string;
  current: boolean;
  /** After the current ply: a move that can be redone. */
  ahead: boolean;
  onSelect: () => void;
}

function NotebookRow({
  ply,
  label,
  player,
  evaluation,
  current,
  ahead,
  onSelect,
}: NotebookRowProps) {
  return (
    <TraceCollapsible>
      <TraceCollapsibleTrigger
        className="w-full"
        aria-current={current ? "step" : undefined}
        onClick={onSelect}
      >
        <TraceLine
          status={ahead ? "pending" : undefined}
          className={cn("w-full", current && "font-medium text-foreground")}
        >
          <TraceIcon>
            {player ? (
              <Stone color={player} />
            ) : (
              <span className="size-3 rounded-full border border-dashed border-foreground/50" />
            )}
          </TraceIcon>
          <TraceTitle className="flex flex-1 items-center justify-between gap-4">
            <span className="truncate tabular-nums">{label}</span>
            <span className="shrink-0 tabular-nums">{evaluation}</span>
          </TraceTitle>
        </TraceLine>
      </TraceCollapsibleTrigger>
      <TraceCollapsibleContent>
        {/* What a move's line shows when opened is still to come. */}
        <p className="text-xs">
          {ply === 0 ? "The position before the first move." : `Move ${ply}.`}
        </p>
      </TraceCollapsibleContent>
    </TraceCollapsible>
  );
}
