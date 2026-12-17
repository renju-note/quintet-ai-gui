import { useEffect, useState } from "react";
import type {
  BoardMark,
  BoardSegment,
  PlayerDto,
  PointDto,
  StoneDto,
} from "@/engine/types";
import { cn } from "@/lib/utils";

export type BoardColor = "kaya" | "matcha" | "washi";

export interface BoardTheme {
  id: BoardColor;
  label: string;
  /** Three-stop diagonal gradient across the board surface. */
  surface: readonly [string, string, string];
  /** Grid lines, star points and coordinate labels. */
  grid: string;
  /** Stone drop-shadow tint. */
  shadow: string;
  /** Outer frame border class. */
  borderClass: string;
}

export const BOARD_COLORS: readonly BoardTheme[] = [
  {
    id: "kaya",
    label: "Kaya",
    surface: ["#e8c87e", "#dcb35c", "#cfa047"],
    grid: "#4a3714",
    shadow: "#2a1d08",
    borderClass: "border-amber-900/25",
  },
  {
    id: "matcha",
    label: "Matcha",
    surface: ["#7fa38d", "#6f937d", "#5f846e"],
    grid: "#1c2e23",
    shadow: "#132118",
    borderClass: "border-emerald-950/25",
  },
  {
    id: "washi",
    label: "Washi",
    surface: ["#e2dacb", "#d8cfbe", "#cfc5b2"],
    grid: "#3a332a",
    shadow: "#2e261c",
    borderClass: "border-stone-700/25",
  },
];

const BOARD_SIZE = 15;
const CELL = 40;
const VIEW_SIZE = CELL * (BOARD_SIZE + 1);
const LINE_SCALE = 0.85;
const DOT_RADIUS = CELL * 0.12;
const STAR_POINTS: [number, number][] = [
  [3, 3],
  [3, 11],
  [11, 3],
  [11, 11],
  [7, 7],
];

export interface BoardViewProps {
  stones: StoneDto[];
  lastMove: PointDto | null;
  showNumbers: boolean;
  boardColor?: BoardColor;
  forbiddens: PointDto[];
  line: PointDto[];
  lineFirst: PlayerDto;
  lineStart: number;
  highlightFirst: boolean;
  /** Runs struck through in the colour of the line's first move: where a
   * mate on the board ends in a straight four or a five. */
  finish: BoardSegment[];
  marks: BoardMark[];
  hoverStone: PlayerDto | null;
  /** A point to point out (a hovered candidate), with the stone that would go there. */
  focus: { point: PointDto; player: PlayerDto } | null;
  onPlay: (p: PointDto) => void;
  /** The point under the cursor, as it changes (`null` off the board). */
  onHoverPoint?: (p: PointDto | null) => void;
  /** The board itself (surface, grid and coordinates) blurred under a
   * white veil, the stones sharp over it: a position shown apart from the
   * game's. */
  veil?: boolean;
}

function posX(x: number): number {
  return CELL + x * CELL;
}

function posY(y: number): number {
  return CELL + (BOARD_SIZE - 1 - y) * CELL;
}

/** The marks' halos (the Engine's candidates' backgrounds): blue for
 * Black's moves, green for White's. */
const HALO_RGB: Record<PlayerDto, string> = {
  black: "96, 168, 255",
  white: "96, 208, 128",
};

/** A mark's own circle, over its halo: the stone colour of the player it
 * is for. */
const MARK_RGB: Record<PlayerDto, [number, number, number]> = {
  black: [16, 16, 16],
  white: [248, 248, 248],
};

/** The opacity of a mark's circle at `strength` (0 to 1). */
function markAlpha(strength: number): number {
  return (40 + 110 * strength) / 255;
}

/** The colour a mark for `player` shows at full strength: its circle over
 * its opaque halo, as the Engine's best candidate looks. */
function strongestMarkColor(player: PlayerDto): string {
  const a = markAlpha(1);
  const halo = HALO_RGB[player].split(",").map(Number);
  const rgb = MARK_RGB[player].map((c, i) => Math.round(a * c + (1 - a) * halo[i]));
  return `rgb(${rgb.join(", ")})`;
}

/** The colours of a pie mark's results: Black's wins and White's in the
 * colours of the Engine's best candidate for Black and for White; draws
 * grey. */
const PIE_COLORS = {
  black: strongestMarkColor("black"),
  draw: "rgb(150, 150, 150)",
  white: strongestMarkColor("white"),
} as const;

/** The point at `turn` (a fraction of a turn, clockwise from the top) on
 * the circle of radius `r` around (`cx`, `cy`). */
function onCircle(cx: number, cy: number, r: number, turn: number): string {
  const a = 2 * Math.PI * turn;
  return `${(cx + r * Math.sin(a)).toFixed(2)} ${(cy - r * Math.cos(a)).toFixed(2)}`;
}

/** A pie of results, clockwise from the top: Black's wins, draws, White's
 * wins; with `text` (a number of games) in the middle when it fits. */
function PieMark({
  cx,
  cy,
  r,
  pie,
  text,
}: {
  cx: number;
  cy: number;
  r: number;
  pie: { black: number; draw: number; white: number };
  text: string;
}) {
  const total = pie.black + pie.draw + pie.white;
  const parts = (["black", "draw", "white"] as const)
    .map((k) => ({ k, share: total > 0 ? pie[k] / total : 0 }))
    .filter((p) => p.share > 0);
  let from = 0;
  const wedges = parts.map(({ k, share }) => {
    const to = from + share;
    const d =
      share >= 1
        ? null
        : `M ${cx} ${cy} L ${onCircle(cx, cy, r, from)} A ${r} ${r} 0 ${
            share > 0.5 ? 1 : 0
          } 1 ${onCircle(cx, cy, r, to)} Z`;
    from = to;
    return d === null ? (
      <circle key={k} cx={cx} cy={cy} r={r} fill={PIE_COLORS[k]} />
    ) : (
      <path key={k} d={d} fill={PIE_COLORS[k]} />
    );
  });
  // Large enough for three characters.
  const fontSize = Math.min(CELL * 0.3, r * 0.75);
  return (
    <g>
      {total > 0 ? (
        wedges
      ) : (
        // No result known: an empty pie.
        <circle cx={cx} cy={cy} r={r} fill="rgba(248, 248, 248, 0.6)" />
      )}
      <circle
        cx={cx}
        cy={cy}
        r={r}
        fill="none"
        stroke="rgba(16, 16, 16, 0.55)"
        strokeWidth={1}
      />
      {text && r >= CELL * 0.27 && (
        <text
          x={cx}
          y={cy}
          fill="#ffffff"
          stroke="rgba(16, 16, 16, 0.75)"
          strokeWidth={2.4}
          paintOrder="stroke"
          fontSize={fontSize}
          fontWeight={700}
          textAnchor="middle"
          dominantBaseline="central"
        >
          {text}
        </text>
      )}
    </g>
  );
}

function samePoint(a: PointDto | null, b: PointDto): boolean {
  return a !== null && a.x === b.x && a.y === b.y;
}

export function BoardView({
  stones,
  lastMove,
  showNumbers,
  boardColor = "kaya",
  forbiddens,
  line,
  lineFirst,
  lineStart,
  highlightFirst,
  finish,
  marks,
  hoverStone,
  focus,
  onPlay,
  onHoverPoint,
  veil = false,
}: BoardViewProps) {
  const [hovered, setHovered] = useState<PointDto | null>(null);
  const theme = BOARD_COLORS.find((c) => c.id === boardColor) ?? BOARD_COLORS[0];

  useEffect(() => {
    onHoverPoint?.(hovered);
    // `hovered` is a new object on every move: report only a new point.
  }, [hovered?.x, hovered?.y, onHoverPoint]);

  const occupied = new Set(stones.map((s) => `${s.point.x},${s.point.y}`));
  const stoneRadius = CELL * 0.455;
  const lineRadius = stoneRadius * LINE_SCALE;

  const handlePointer = (e: React.MouseEvent<SVGSVGElement>): PointDto | null => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const svgX = ((e.clientX - rect.left) / rect.width) * VIEW_SIZE;
    const svgY = ((e.clientY - rect.top) / rect.height) * VIEW_SIZE;
    const x = Math.round((svgX - CELL) / CELL);
    const y = Math.round(BOARD_SIZE - 1 - (svgY - CELL) / CELL);
    if (x >= 0 && x < BOARD_SIZE && y >= 0 && y < BOARD_SIZE) {
      return { x, y };
    }
    return null;
  };

  return (
    // The board colour under the translucent border: without it the page shows
    // through as a pale line at the board's edge.
    <div
      className={cn(
        "relative aspect-square w-full select-none overflow-hidden rounded-lg border shadow-sm",
        theme.borderClass,
      )}
      style={{ backgroundColor: theme.surface[1] }}
    >
      <svg
        viewBox={`0 0 ${VIEW_SIZE} ${VIEW_SIZE}`}
        className="block h-full w-full cursor-pointer touch-manipulation"
        onMouseMove={(e) => setHovered(handlePointer(e))}
        onMouseLeave={() => setHovered(null)}
        onClick={(e) => {
          const pt = handlePointer(e);
          if (pt) onPlay(pt);
        }}
        role="img"
        aria-label="15 by 15 Renju board"
      >
        <defs>
          <linearGradient id="board-surface" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={theme.surface[0]} />
            <stop offset="50%" stopColor={theme.surface[1]} />
            <stop offset="100%" stopColor={theme.surface[2]} />
          </linearGradient>
          <radialGradient id="stone-black" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#3a3a3a" />
            <stop offset="45%" stopColor="#171717" />
            <stop offset="100%" stopColor="#080808" />
          </radialGradient>
          <radialGradient id="stone-white" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#ffffff" />
            <stop offset="70%" stopColor="#f2f1ec" />
            <stop offset="100%" stopColor="#d8d5cc" />
          </radialGradient>
          <filter id="board-veil" x="-5%" y="-5%" width="110%" height="110%">
            <feGaussianBlur stdDeviation={CELL * 0.12} />
          </filter>
          <filter id="stone-shadow" x="-15%" y="-15%" width="135%" height="135%">
            <feDropShadow
              dx="0.8"
              dy="1.4"
              stdDeviation="1.2"
              floodColor={theme.shadow}
              floodOpacity="0.35"
            />
          </filter>
        </defs>

        <g filter={veil ? "url(#board-veil)" : undefined}>
        {/* Board surface */}
        <rect x={0} y={0} width={VIEW_SIZE} height={VIEW_SIZE} fill="url(#board-surface)" />

        {/* Grid lines */}
        <g stroke={theme.grid} strokeWidth={1.15} strokeOpacity={0.85}>
          {Array.from({ length: BOARD_SIZE }, (_, i) => (
            <g key={i}>
              <line
                x1={posX(i)}
                y1={posY(0)}
                x2={posX(i)}
                y2={posY(BOARD_SIZE - 1)}
              />
              <line
                x1={posX(0)}
                y1={posY(i)}
                x2={posX(BOARD_SIZE - 1)}
                y2={posY(i)}
              />
            </g>
          ))}
        </g>

        {/* Star points */}
        <g fill={theme.grid}>
          {STAR_POINTS.map(([sx, sy]) => (
            <circle
              key={`${sx}-${sy}`}
              cx={posX(sx)}
              cy={posY(sy)}
              r={CELL * 0.09}
            />
          ))}
        </g>

        {/* Coordinates */}
        <g
          fill={theme.grid}
          fontSize={CELL * 0.36}
          fontWeight={500}
          textAnchor="middle"
          dominantBaseline="central"
          opacity={0.85}
        >
          {Array.from({ length: BOARD_SIZE }, (_, i) => (
            <g key={i}>
              <text x={posX(i)} y={VIEW_SIZE - CELL * 0.42}>
                {String.fromCharCode(65 + i)}
              </text>
              <text x={CELL * 0.44} y={posY(i)}>
                {i + 1}
              </text>
            </g>
          ))}
        </g>
        </g>
        {veil && (
          <rect
            x={0}
            y={0}
            width={VIEW_SIZE}
            height={VIEW_SIZE}
            fill="#ffffff"
            opacity={0.55}
          />
        )}

        {/* Halos: last move, PV first move, and mark strength halos */}
        {lastMove && (
          <circle
            cx={posX(lastMove.x)}
            cy={posY(lastMove.y)}
            r={CELL * 0.5}
            fill="rgba(255, 176, 96, 0.75)"
          />
        )}
        {highlightFirst && line.length > 0 && (
          <circle
            cx={posX(line[0].x)}
            cy={posY(line[0].y)}
            r={CELL * 0.5 * LINE_SCALE}
            fill="rgba(192, 152, 240, 0.9)"
          />
        )}
        {marks.map((m) => {
          if (m.strength === null) return null;
          const alpha = 0.3 + 0.7 * m.strength;
          const fill = `rgba(${HALO_RGB[m.player]}, ${alpha.toFixed(3)})`;
          const r = m.dot ? DOT_RADIUS : CELL * 0.5 * m.size;
          return (
            <circle
              key={`halo-${m.point.x}-${m.point.y}`}
              cx={posX(m.point.x)}
              cy={posY(m.point.y)}
              r={r}
              fill={fill}
            />
          );
        })}

        {/* Placed stones */}
        <g filter="url(#stone-shadow)">
          {stones.map((s) => {
            const cx = posX(s.point.x);
            const cy = posY(s.point.y);
            const isBlack = s.player === "black";
            return (
              <g key={`${s.point.x}-${s.point.y}`}>
                <circle
                  cx={cx}
                  cy={cy}
                  r={stoneRadius}
                  fill={isBlack ? "url(#stone-black)" : "url(#stone-white)"}
                  stroke={isBlack ? "#050505" : "#2b2b2b"}
                  strokeWidth={isBlack ? 0.6 : 1.1}
                />
                {showNumbers && (
                  <text
                    x={cx}
                    y={cy}
                    fill={isBlack ? "#f8f8f8" : "#141414"}
                    fontSize={s.moveNumber >= 100 ? CELL * 0.33 : CELL * 0.4}
                    fontWeight={600}
                    textAnchor="middle"
                    dominantBaseline="central"
                  >
                    {s.moveNumber}
                  </text>
                )}
              </g>
            );
          })}
        </g>

        {/* Last move ring / centre dot */}
        {lastMove && (
          <g pointerEvents="none">
            <circle
              cx={posX(lastMove.x)}
              cy={posY(lastMove.y)}
              r={stoneRadius + CELL * 0.04}
              fill="none"
              stroke="#ffb060"
              strokeWidth={CELL * 0.08}
            />
            {!showNumbers && (
              <circle
                cx={posX(lastMove.x)}
                cy={posY(lastMove.y)}
                r={stoneRadius * 0.28}
                fill="#e03030"
              />
            )}
          </g>
        )}

        {/* Black forbidden marks */}
        {forbiddens.length > 0 && (
          <g stroke="#e03030" strokeWidth={2.2} strokeLinecap="round" pointerEvents="none">
            {forbiddens.map((p) => {
              const cx = posX(p.x);
              const cy = posY(p.y);
              const d = CELL * 0.2;
              return (
                <g key={`f-${p.x}-${p.y}`}>
                  <line x1={cx - d} y1={cy - d} x2={cx + d} y2={cy + d} />
                  <line x1={cx - d} y1={cy + d} x2={cx + d} y2={cy - d} />
                </g>
              );
            })}
          </g>
        )}

        {/* Line overlay (PV / Mate / Threat) */}
        <g pointerEvents="none">
          {line.map((p, idx) => {
            const player: PlayerDto =
              idx % 2 === 0
                ? lineFirst
                : lineFirst === "black"
                  ? "white"
                  : "black";
            const isBlack = player === "black";
            const cx = posX(p.x);
            const cy = posY(p.y);
            const num = lineStart + idx;
            return (
              <g key={`line-${idx}-${p.x}-${p.y}`}>
                <circle
                  cx={cx}
                  cy={cy}
                  r={lineRadius}
                  fill={isBlack ? "rgba(16, 16, 16, 0.62)" : "rgba(248, 248, 248, 0.72)"}
                  stroke={isBlack ? "rgba(16, 16, 16, 0.75)" : "rgba(24, 24, 24, 0.65)"}
                  strokeWidth={1}
                />
                <text
                  x={cx}
                  y={cy}
                  fill={isBlack ? "#ffffff" : "#111111"}
                  fontSize={CELL * 0.38}
                  fontWeight={600}
                  textAnchor="middle"
                  dominantBaseline="central"
                >
                  {num}
                </text>
              </g>
            );
          })}
        </g>

        {/* A mate's straight four or five */}
        {finish.length > 0 && (
          <g
            stroke="rgba(160, 112, 240, 0.6)"
            strokeWidth={CELL * 0.2}
            strokeLinecap="round"
            pointerEvents="none"
          >
            {finish.map((seg) => (
              <line
                key={`finish-${seg.from.x}-${seg.from.y}-${seg.to.x}-${seg.to.y}`}
                x1={posX(seg.from.x)}
                y1={posY(seg.from.y)}
                x2={posX(seg.to.x)}
                y2={posY(seg.to.y)}
              />
            ))}
          </g>
        )}

        {/* Evaluation / candidate marks */}
        <g pointerEvents="none">
          {marks.map((m) => {
            const cx = posX(m.point.x);
            const cy = posY(m.point.y);
            const base = m.strength === null ? 0.47 : markAlpha(m.strength);
            // A dot is small: drawn darker to stay visible.
            const alpha = m.dot ? base + 0.25 : base;
            const isBlack = m.player === "black";
            const fill = `rgba(${MARK_RGB[m.player].join(", ")}, ${alpha.toFixed(3)})`;
            if (m.dot) {
              return (
                <circle
                  key={`mark-${m.point.x}-${m.point.y}`}
                  cx={cx}
                  cy={cy}
                  r={DOT_RADIUS}
                  fill={fill}
                />
              );
            }
            const r = stoneRadius * m.size;
            if (m.pie) {
              return (
                <PieMark
                  key={`mark-${m.point.x}-${m.point.y}`}
                  cx={cx}
                  cy={cy}
                  r={r}
                  pie={m.pie}
                  text={m.text}
                />
              );
            }
            const textColor = isBlack ? "#ffffff" : "#101010";
            // A rate ("1.2", "≤12.3") in the size of "12.3"; a short label
            // (a candidate's number) larger.
            const mainSize =
              m.text.length > 3 || m.text.includes(".")
                ? CELL * 0.29
                : CELL * 0.39;
            return (
              <g key={`mark-${m.point.x}-${m.point.y}`}>
                <circle
                  cx={cx}
                  cy={cy}
                  r={r}
                  fill={fill}
                  stroke={isBlack ? "none" : `rgba(16, 16, 16, ${alpha.toFixed(3)})`}
                  strokeWidth={1}
                />
                {m.sub ? (
                  <>
                    <text
                      x={cx}
                      y={cy - CELL * 0.1}
                      fill={textColor}
                      fontSize={mainSize}
                      fontWeight={600}
                      textAnchor="middle"
                      dominantBaseline="central"
                    >
                      {m.text}
                    </text>
                    <text
                      x={cx}
                      y={cy + CELL * 0.21}
                      fill={textColor}
                      fontSize={CELL * 0.23}
                      fontWeight={500}
                      textAnchor="middle"
                      dominantBaseline="central"
                    >
                      {m.sub}
                    </text>
                  </>
                ) : (
                  <text
                    x={cx}
                    y={cy}
                    fill={textColor}
                    fontSize={mainSize}
                    fontWeight={600}
                    textAnchor="middle"
                    dominantBaseline="central"
                  >
                    {m.text}
                  </text>
                )}
              </g>
            );
          })}
        </g>

        {/* Hover ghost stone */}
        {hoverStone &&
          hovered &&
          !occupied.has(`${hovered.x},${hovered.y}`) &&
          !samePoint(lastMove, hovered) && (
            <circle
              cx={posX(hovered.x)}
              cy={posY(hovered.y)}
              r={stoneRadius}
              fill={
                hoverStone === "black"
                  ? "rgba(16, 16, 16, 0.35)"
                  : "rgba(248, 248, 248, 0.45)"
              }
              stroke={
                hoverStone === "black"
                  ? "rgba(16, 16, 16, 0.4)"
                  : "rgba(32, 32, 32, 0.4)"
              }
              strokeWidth={1}
              pointerEvents="none"
            />
          )}

        {/* Focused point: a ghost stone in a ring */}
        {focus && (
          <g pointerEvents="none">
            <circle
              cx={posX(focus.point.x)}
              cy={posY(focus.point.y)}
              r={stoneRadius}
              fill={
                focus.player === "black"
                  ? "rgba(16, 16, 16, 0.55)"
                  : "rgba(248, 248, 248, 0.7)"
              }
            />
            <circle
              cx={posX(focus.point.x)}
              cy={posY(focus.point.y)}
              r={stoneRadius + 3}
              fill="none"
              stroke="#2563eb"
              strokeWidth={3}
            />
          </g>
        )}
      </svg>
    </div>
  );
}
