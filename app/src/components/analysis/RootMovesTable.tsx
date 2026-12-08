import { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  compareRootMoves,
  dotMoveFn,
  formatMoveValue,
  formatWinRate,
  pointToNotation,
  type PointDto,
  type RootMoveDto,
} from "@/engine/types";

const MAX_CANDIDATE_ROWS = 10;

export interface RootMovesTableProps {
  rootMoves: RootMoveDto[];
  /** Whether the search read several root moves exactly (`multipv`). */
  multipv: boolean;
  /** The hovered candidate, to mark on the board. */
  onHoverMove: (point: PointDto | null) => void;
  /** The board point under the cursor: its row, if any, is shown as
   * hovered, with its popup over the table. */
  boardFocus: PointDto | null;
}

interface Row {
  rank: number;
  point: PointDto;
  move: RootMoveDto;
}

const pointKey = (p: PointDto) => `${p.x}-${p.y}`;

/**
 * Whether the engine said how a move's nodes split (external alpha-beta
 * engines do not).
 */
const hasSplit = (m: RootMoveDto) =>
  m.split.tree + m.split.quiescence + m.split.mate > 0;

/**
 * The root candidates the board draws with a label (`dotMoveFn`), ranked by
 * `compareRootMoves`. A hovered row shows the candidate's
 * details next to the cursor and marks its point on the board.
 */
export function RootMovesTable({
  rootMoves,
  multipv,
  onHoverMove,
  boardFocus,
}: RootMovesTableProps) {
  /** The hovered row by position, so it follows reordering under the cursor. */
  const [hovered, setHovered] = useState<{
    index: number;
    x: number;
    y: number;
  } | null>(null);

  const isDot = dotMoveFn(rootMoves, multipv);
  const ranked = rootMoves
    .filter((m) => !isDot(m))
    .sort(compareRootMoves(multipv));
  const rows: Row[] = ranked.slice(0, MAX_CANDIDATE_ROWS).map((m, i) => ({
    rank: i + 1,
    point: m.point,
    move: m,
  }));
  const hoveredRow = hovered ? rows[hovered.index] : undefined;
  const hoveredPoint = hoveredRow?.point ?? null;

  /** The row of the board's hovered point, while no row is hovered. */
  const focusedIndex =
    hovered || !boardFocus
      ? -1
      : rows.findIndex(
          (r) => r.point.x === boardFocus.x && r.point.y === boardFocus.y,
        );
  const focusedRow = focusedIndex >= 0 ? rows[focusedIndex] : undefined;
  const rowRefs = useRef<(HTMLTableRowElement | null)[]>([]);
  const [focusedRect, setFocusedRect] = useState<DOMRect | null>(null);

  useLayoutEffect(() => {
    const el = focusedIndex >= 0 ? rowRefs.current[focusedIndex] : null;
    setFocusedRect(el ? el.getBoundingClientRect() : null);
  }, [focusedIndex]);

  useEffect(() => {
    onHoverMove(hoveredPoint);
  }, [hoveredPoint?.x, hoveredPoint?.y, onHoverMove]);

  useEffect(() => () => onHoverMove(null), [onHoverMove]);

  const totalNodes = rootMoves.reduce((s, m) => s + m.nodes, 0);

  return (
    <>
      <Table
        containerClassName="h-full overflow-y-auto portrait:h-auto portrait:overflow-visible"
        className="table-fixed"
      >
        <TableHeader className="sticky top-0 z-10 bg-background">
          <TableRow className="hover:bg-transparent">
            <TableHead className="w-[8%] text-right">#</TableHead>
            <TableHead className="w-[12%]">move</TableHead>
            <TableHead className="w-[11%] text-right">depth</TableHead>
            <TableHead className="w-[15%] text-right">rate</TableHead>
            <TableHead className="w-[16%] text-right">value</TableHead>
            <TableHead className="w-[19%] text-right">nodes(tr)</TableHead>
            <TableHead className="w-[19%] text-right">nodes(qs)</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.length === 0 ? (
            <TableRow className="hover:bg-transparent">
              <TableCell
                colSpan={7}
                className="text-center text-muted-foreground"
              >
                —
              </TableCell>
            </TableRow>
          ) : (
            rows.map((row, i) => (
              <TableRow
                key={pointKey(row.point)}
                ref={(el) => {
                  rowRefs.current[i] = el;
                }}
                className={`font-mono tabular-nums ${i === focusedIndex ? "bg-muted/50" : ""}`}
                onMouseEnter={(e) =>
                  setHovered({ index: i, x: e.clientX, y: e.clientY })
                }
                onMouseMove={(e) =>
                  setHovered({ index: i, x: e.clientX, y: e.clientY })
                }
                onMouseLeave={() => setHovered(null)}
              >
                <CandidateCells row={row} />
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
      {hoveredRow && hovered && (
        <CandidatePopup
          row={hoveredRow}
          totalNodes={totalNodes}
          position={cursorPosition(hovered.x, hovered.y)}
        />
      )}
      {focusedRow && focusedRect && (
        <CandidatePopup
          row={focusedRow}
          totalNodes={totalNodes}
          position={rowPosition(focusedRect)}
        />
      )}
    </>
  );
}

function CandidateCells({ row }: { row: Row }) {
  const m = row.move;
  return (
    <>
      <TableCell className="text-right text-muted-foreground">
        {row.rank}
      </TableCell>
      <TableCell className="font-medium">{pointToNotation(row.point)}</TableCell>
      <TableCell className="text-right">{m.depth}</TableCell>
      <TableCell className="text-right">
        {formatWinRate(m.winRate, m.upperBound)}%
      </TableCell>
      <TableCell className="text-right">
        {formatMoveValue(m.value, m.upperBound)}
      </TableCell>
      <TableCell className="text-right">
        {hasSplit(m) ? m.split.tree.toLocaleString() : "—"}
      </TableCell>
      <TableCell className="text-right">
        {hasSplit(m) ? m.split.quiescence.toLocaleString() : "—"}
      </TableCell>
    </>
  );
}

type PopupPosition = Pick<
  React.CSSProperties,
  "top" | "bottom" | "left" | "right"
>;

/** Next to the cursor at (`x`, `y`), left of it near the window's edge. */
function cursorPosition(x: number, y: number): PopupPosition {
  const flip = x > window.innerWidth - 240;
  return {
    top: y + 16,
    ...(flip ? { right: window.innerWidth - x + 12 } : { left: x + 12 }),
  };
}

/** Over the table, just below the row, or above it near the window's
 * bottom. */
function rowPosition(rect: DOMRect): PopupPosition {
  const left = rect.left + rect.width * 0.25;
  return rect.bottom > window.innerHeight - 240
    ? { bottom: window.innerHeight - rect.top + 4, left }
    : { top: rect.bottom + 4, left };
}

/** A candidate's details at `position`. */
function CandidatePopup({
  row,
  totalNodes,
  position,
}: {
  row: Row;
  totalNodes: number;
  position: PopupPosition;
}) {
  const m = row.move;
  const items: [string, string][] = [
    ["depth", String(m.depth)],
    ["win rate", `${formatWinRate(m.winRate, m.upperBound)}%`],
    ["value", formatMoveValue(m.value, m.upperBound)],
    ["nodes", m.nodes.toLocaleString()],
    [
      "node share",
      totalNodes > 0 ? `${((m.nodes / totalNodes) * 100).toFixed(1)}%` : "—",
    ],
  ];
  if (hasSplit(m)) {
    items.push(
      ["  tree", m.split.tree.toLocaleString()],
      ["  quiescence", m.split.quiescence.toLocaleString()],
      ["    of which leaves", m.split.leaves.toLocaleString()],
    );
  }
  return (
    <div
      className="pointer-events-none fixed z-50 min-w-48 rounded-md border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md"
      style={position}
    >
      <div className="mb-1 text-sm font-semibold">
        #{row.rank} {pointToNotation(row.point)}
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 font-mono tabular-nums">
        {items.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="whitespace-pre text-muted-foreground">{k}</dt>
            <dd className="text-right">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
