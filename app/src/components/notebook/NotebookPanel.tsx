import { type ReactNode, useState } from "react";
import { FolderOpen, Save } from "lucide-react";
import { ResetGameButton } from "@/components/notebook/ResetGameButton";
import { Stone } from "@/components/database/Stone";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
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
  /** The game's file, as a path or a name; null for a game from no file. */
  file: string | null;
  /** The game has changed since it was opened, saved or reset. */
  canSave: boolean;
  /** Goes back to the game as recorded in its file, or for a game of no
   * file, resets the board for a new game. */
  onReset: () => void;
  /** Opens a game file. */
  onOpenFile: () => void;
  /** Saves the game to a file. */
  onSaveFile: () => void;
  /** Before the file's row's own controls: the engine's time control. */
  leading?: ReactNode;
}

/** The Notebook tab: the engine's time control and the game's file in one
 * row, then the start position and one line per move. */
export function NotebookPanel({
  allMoves,
  ply,
  evalHistory,
  onSelectPly,
  file,
  canSave,
  onReset,
  onOpenFile,
  onSaveFile,
  leading,
}: NotebookPanelProps) {
  /** The ply whose line is open: one at a time. */
  const [openPly, setOpenPly] = useState<number | null>(null);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-1.5">
        {leading}
        <ResetGameButton
          ofFile={file !== null}
          // A file's game unchanged has nothing to go back to.
          disabled={file !== null && !canSave}
          onReset={onReset}
        />
        <Input
          readOnly
          value={file ?? ""}
          placeholder="No file"
          title={file ?? undefined}
          aria-label="The game's file"
          className="min-w-0 flex-1 text-muted-foreground"
        />
        <Tooltip>
          <TooltipTrigger asChild>
            {/* A span keeps the tooltip while the button is disabled. */}
            <span className="flex">
              <Button
                variant="outline"
                size="icon"
                aria-label="Save"
                disabled={!canSave}
                onClick={onSaveFile}
              >
                <Save />
              </Button>
            </span>
          </TooltipTrigger>
          <TooltipContent>
            {file === null ? "Save the game to a file" : "Save the game"}
          </TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="outline"
              size="icon"
              aria-label="Open"
              onClick={onOpenFile}
            >
              <FolderOpen />
            </Button>
          </TooltipTrigger>
          <TooltipContent>Open a game file</TooltipContent>
        </Tooltip>
      </div>
      <Trace className="rounded-md border p-3">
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
              open={openPly === i}
              onOpenChange={(open) =>
                setOpenPly((prev) => (open ? i : prev === i ? null : prev))
              }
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
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSelect: () => void;
}

function NotebookRow({
  ply,
  label,
  player,
  evaluation,
  current,
  ahead,
  open,
  onOpenChange,
  onSelect,
}: NotebookRowProps) {
  return (
    <TraceCollapsible open={open} onOpenChange={onOpenChange}>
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
