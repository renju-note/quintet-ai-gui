import { X } from "lucide-react";
import { type BoardColor, BoardView } from "@/components/board/BoardView";
import type { DatabaseGameDto, StoneDto } from "@/engine/types";
import { resultText } from "./DatabasePanel";

/** A game found, at its end, over the board (blurred beneath it) until it
 * is opened with the toolbar's Open or let go: with Escape, the close
 * button or a click beside it. */
export function DatabaseGamePreview({
  game,
  showNumbers,
  boardColor,
  onClose,
}: {
  game: DatabaseGameDto;
  showNumbers: boolean;
  boardColor: BoardColor;
  onClose: () => void;
}) {
  const stones: StoneDto[] = game.moves.map((point, i) => ({
    point,
    player: i % 2 === 0 ? "black" : "white",
    moveNumber: i + 1,
  }));
  return (
    <div
      className="absolute inset-0 flex flex-col items-center justify-center gap-2"
      onClick={onClose}
    >
      <div
        className="flex max-w-[88%] items-center gap-2 rounded-md border bg-background/95 py-1 pr-1 pl-3 text-sm shadow-sm"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="truncate" title={game.label}>
          {game.label}
        </span>
        <span className="shrink-0 font-medium tabular-nums">
          {resultText(game.row.result)}
        </span>
        <span className="shrink-0 text-muted-foreground tabular-nums">
          {game.moves.length} moves
        </span>
        <button
          type="button"
          className="shrink-0 rounded-sm p-1 text-muted-foreground hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
          aria-label="Close the game"
          title="Close (Esc)"
          onClick={onClose}
        >
          <X className="size-4" />
        </button>
      </div>
      <div
        className="w-[82%] overflow-hidden rounded-lg shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <BoardView
          stones={stones}
          lastMove={game.moves.at(-1) ?? null}
          showNumbers={showNumbers}
          boardColor={boardColor}
          forbiddens={[]}
          line={[]}
          lineFirst="black"
          lineStart={1}
          highlightFirst={false}
          finish={[]}
          marks={[]}
          hoverStone={null}
          focus={null}
          onPlay={() => {}}
        />
      </div>
    </div>
  );
}
