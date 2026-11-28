import { useEffect, useRef, useState } from "react";
import { movesKey, pointToNotation, type PointDto } from "@/engine/types";

const STEP = 18;
const PAD = 14;
const HEIGHT = 148;
const PLOT_TOP = 10;
const PLOT_BOTTOM = HEIGHT - 10;
const PLOT_HEIGHT = PLOT_BOTTOM - PLOT_TOP;

export interface EvalGraphProps {
  moves: PointDto[];
  ply: number;
  evalHistory: Record<string, number>;
  onSelectPly: (ply: number) => void;
}

export function EvalGraph({
  moves,
  ply,
  evalHistory,
  onSelectPly,
}: EvalGraphProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState<number | null>(null);
  /** The cursor, relative to the graph's frame, for the tooltip. */
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);

  const count = moves.length;
  const contentWidth = Math.max(2 * PAD + count * STEP, 280);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || contentWidth <= el.clientWidth) return;
    const xPly = PAD + ply * STEP;
    const margin = 4 * STEP;
    if (xPly - margin < el.scrollLeft) {
      el.scrollLeft = Math.max(0, xPly - margin);
    } else if (xPly + margin > el.scrollLeft + el.clientWidth) {
      el.scrollLeft = Math.min(
        contentWidth - el.clientWidth,
        xPly + margin - el.clientWidth,
      );
    }
  }, [ply, contentWidth]);

  const blackWins: (number | null)[] = Array.from(
    { length: count + 1 },
    (_, i) => {
      const key = movesKey(moves.slice(0, i));
      const v = evalHistory[key];
      return typeof v === "number" ? v : null;
    },
  );

  const xOf = (i: number) => PAD + i * STEP;
  const yOf = (black: number) => PLOT_BOTTOM - black * PLOT_HEIGHT;
  const midY = PLOT_TOP + PLOT_HEIGHT * 0.5;

  const plotted = blackWins
    .map((v, i) => (v !== null ? { i, x: xOf(i), y: yOf(v), v } : null))
    .filter((pt): pt is { i: number; x: number; y: number; v: number } => pt !== null);

  const polylinePoints = plotted.map((p) => `${p.x},${p.y}`).join(" ");

  const indexFromClientX = (e: React.MouseEvent<SVGSVGElement>): number => {
    const rect = e.currentTarget.getBoundingClientRect();
    const rel = e.clientX - rect.left;
    const idx = Math.round((rel - PAD) / STEP);
    return Math.min(count, Math.max(0, idx));
  };

  const hoveredLabel =
    hovered !== null
      ? blackWins[hovered] !== null
        ? `Move ${hovered}: Black ${(blackWins[hovered]! * 100).toFixed(0)}%`
        : `Move ${hovered}: not analysed`
      : null;

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    setHovered(indexFromClientX(e));
    const frame = scrollRef.current?.getBoundingClientRect();
    if (frame) {
      setCursor({ x: e.clientX - frame.left, y: e.clientY - frame.top });
    }
  };

  const frameWidth = scrollRef.current?.clientWidth ?? 0;

  return (
    <div className="relative">
      <div ref={scrollRef} className="w-full overflow-x-auto rounded-md border">
        <svg
          width={contentWidth}
          height={HEIGHT}
          className="block min-w-full cursor-pointer select-none"
          onMouseMove={handleMouseMove}
          onMouseLeave={() => {
            setHovered(null);
            setCursor(null);
          }}
          onClick={(e) => onSelectPly(indexFromClientX(e))}
        >
          {/* Hover band */}
          {hovered !== null && (
            <rect
              x={xOf(hovered) - STEP * 0.5}
              y={0}
              width={STEP}
              height={HEIGHT}
              className="fill-muted-foreground/15"
            />
          )}

          {/* Midline */}
          <line
            x1={0}
            y1={midY}
            x2={contentWidth}
            y2={midY}
            className="stroke-muted-foreground/45"
            strokeWidth={1}
            strokeDasharray="3 3"
          />

          {/* Alternating move labels */}
          <g className="fill-muted-foreground" fontSize={9.5} textAnchor="middle">
            {moves.map((p, i) => {
              const above = i % 2 === 0;
              return (
                <text
                  key={i}
                  x={xOf(i + 1)}
                  y={above ? midY - 4 : midY + 11}
                >
                  {pointToNotation(p)}
                </text>
              );
            })}
          </g>

          {/* Current ply vertical marker */}
          <line
            x1={xOf(ply)}
            y1={PLOT_TOP}
            x2={xOf(ply)}
            y2={PLOT_BOTTOM}
            className="stroke-primary"
            strokeWidth={1.5}
          />

          {/* Evaluation curve */}
          {plotted.length >= 2 && (
            <polyline
              points={polylinePoints}
              fill="none"
              className="stroke-foreground"
              strokeWidth={1.75}
              strokeLinejoin="round"
            />
          )}

          {/* Data dots */}
          {plotted.map((pt) => {
            const fill =
              pt.i === 0
                ? "#888888"
                : pt.i % 2 === 1
                  ? "#141414"
                  : "#f8f8f8";
            return (
              <circle
                key={pt.i}
                cx={pt.x}
                cy={pt.y}
                r={3.6}
                fill={fill}
                stroke="#222222"
                strokeWidth={1}
              />
            );
          })}
        </svg>
      </div>
      {hoveredLabel !== null && cursor !== null && (
        <div
          className="pointer-events-none absolute z-10 rounded-md bg-foreground px-2 py-1 text-xs whitespace-nowrap text-background shadow-md"
          style={{
            top: cursor.y + 14,
            ...(cursor.x > frameWidth - 140
              ? { right: frameWidth - cursor.x + 10 }
              : { left: cursor.x + 10 }),
          }}
        >
          {hoveredLabel}
        </div>
      )}
    </div>
  );
}
