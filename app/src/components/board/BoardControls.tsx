import {
  Ban,
  BookOpen,
  Camera,
  ChartPie,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardPaste,
  Copy,
  Database,
  EllipsisVertical,
  Eye,
  FolderOpen,
  Gauge,
  Hash,
  Infinity as NoTimeLimit,
  ListOrdered,
  LoaderCircle,
  PanelLeft,
  PanelRight,
  type LucideIcon,
  Play,
  Route,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Square,
  Target,
  Timer,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Toggle } from "@/components/ui/toggle";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  OVERLAY_LABELS,
  OVERLAY_MENU,
  SOLVE_MODES,
  solveModeLabel,
  type BoardOverlay,
  type PresetDto,
  type SolveModeDto,
} from "@/engine/types";
import { TABS, type TabId } from "@/lib/tabs";
import { cn } from "@/lib/utils";
import { BOARD_COLORS, type BoardColor } from "./BoardView";

/** Play and Stop share a width so the gap between them sits at the center;
 * on narrow screens they drop their labels like the navigation buttons. */
const AUTO_PAIR_BUTTON_CLASS = "w-22 max-sm:w-12";
/** On narrow screens (phones held upright) the labels drop to keep one row. */
const NAV_LABEL_CLASS = "max-sm:sr-only";
/** The preset menu's value for "Custom". */
const CUSTOM_PRESET = "";
/** In Mate mode, the arrows that can walk the mate line. */
const MATE_NAV_CLASS =
  "border-purple-500/30 bg-purple-500/10 hover:bg-purple-500/20 dark:border-purple-400/30 dark:bg-purple-500/20 dark:hover:bg-purple-500/30";
/** Play's colours, in Auto mode and in Mate mode. */
/** The mate line's toggle when on: purple, like the arrows in Mate mode. */
export const MATE_TOGGLE_ON_CLASS =
  "data-[state=on]:border-purple-500/30 data-[state=on]:bg-purple-500/10 data-[state=on]:text-foreground data-[state=on]:hover:bg-purple-500/20 dark:data-[state=on]:border-purple-400/30 dark:data-[state=on]:bg-purple-500/20 dark:data-[state=on]:hover:bg-purple-500/30";
/** Stop's colours, also Clear's in Mate mode. */
const STOP_CLASS =
  "border-destructive/30 bg-destructive/10 text-destructive hover:bg-destructive/20 hover:text-destructive dark:bg-destructive/20 dark:hover:bg-destructive/30";
const PLAY_CLASS =
  "border-green-600/30 bg-green-600/10 text-green-700 hover:bg-green-600/20 hover:text-green-700 dark:border-green-500/30 dark:bg-green-600/20 dark:text-green-400 dark:hover:bg-green-600/30 dark:hover:text-green-400";
const OVERLAY_ICONS: Record<BoardOverlay, LucideIcon> = {
  none: Ban,
  eval: Gauge,
  pv: Route,
  candidates: Target,
};

export interface MateControls {
  /** The solver's mode, picked in the menu in the time control's place. */
  mode: SolveModeDto;
  onSelectMode: (mode: SolveModeDto) => void;
  /** The whole mate line on the board, or only its next move. */
  showLine: boolean;
  onToggleShowLine: () => void;
  /** Opens the solver's parameters. */
  onOpenSettings: () => void;
  /** The Mate tab's settings are valid and nothing runs. */
  canSolve: boolean;
  /** The solver is running: Stop is shown. */
  solving: boolean;
  /** Why Solve is off, or `null` when it is on. */
  solveBlocked: string | null;
  onSolve: () => void;
  onStop: () => void;
}

/** In the Database tab, in the time control's and the overlay's places. */
export interface DatabaseControls {
  /** The open file's name, games and date, or `null` with none open. */
  file: { name: string; games: number; date: string } | null;
  /** A file is being read. */
  opening: boolean;
  onOpen: () => void;
  onClose: () => void;
  /** The next move played most in the board's position, if any. */
  mostPlayed: string | null;
  /** Plays that move. */
  onPlayMostPlayed: () => void;
  /** The moves played next are on the board. */
  showMarks: boolean;
  onToggleMarks: () => void;
  /** A game found, shown on the board in place of the game's position:
   * its line takes the toolbar's upper row, and Open alone the lower. */
  preview: { label: string; result: string; moves: number } | null;
  /** Lets the game shown go, back to the board's own. */
  onClosePreview: () => void;
  /** Puts the game shown in the board's moves. */
  onOpenPreview: () => void;
}

/** Mate mode: the arrows walk the current mate line from its base, and Play
 * and Clear take Solve's place. */
export interface MateLineControls {
  /** The mate line has a next move and the solver is not answering. */
  canPlay: boolean;
  /** Plays the mate line's next move. */
  onPlay: () => void;
  /** Clears the mate line, back to Default mode. */
  onClear: () => void;
}

/** Where the board and its controls stand in landscape: the tabs take the
 * other half. */
export type BoardSide = "left" | "right";

export interface LayoutControls {
  boardSide: BoardSide;
  onSelectBoardSide: (side: BoardSide) => void;
}

/** Options and Actions: square with the icon alone, the label beside it
 * where the toolbar is wide enough. */
const LABELLED_ICON_BUTTON =
  "w-9 has-[>svg]:px-0 @md:w-auto @md:has-[>svg]:px-3";
const BUTTON_LABEL = "hidden @md:inline";

export interface TabControls {
  tab: TabId;
  onSelectTab: (tab: TabId) => void;
}

export interface BoardControlsProps {
  canUndo: boolean;
  canRedo: boolean;
  showNumbers: boolean;
  showForbiddens: boolean;
  boardColor: BoardColor;
  /** In landscape, the choice of the board's side; `null` in portrait, where
   * the board stands above the tabs. */
  layout: LayoutControls | null;
  /** In portrait, where the tab bar is hidden: the button at the right end
   * that shows the current tab and switches to another; `null` in
   * landscape. */
  tabs: TabControls | null;
  presets: PresetDto[];
  preset: PresetDto | null;
  overlay: BoardOverlay;
  /** In the Mate tab: Solve (or Stop while it runs) takes Start's place, the
   * mode menu the preset menu's, and the mate line's toggle and the solver's
   * settings the overlay menu's, the engine and its overlay being unused
   * there. */
  mate: MateControls | null;
  /** In Mate mode, in `mate`'s place. */
  mateLine: MateLineControls | null;
  /** In the Database tab: the database's menu takes the preset menu's
   * place, Play (the next move played most) Start's, and the next moves'
   * toggle the overlay menu's. */
  database: DatabaseControls | null;
  /** After Start: the engine plays both colours. */
  autoPlaying: boolean;
  /** The colours the engine plays after Start (not set to Manual). */
  engineSides: [boolean, boolean];
  /** The engine has a move ready that Play can make at once. */
  canPlayNow: boolean;
  onFirst: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onLast: () => void;
  onToggleNumbers: () => void;
  onToggleForbiddens: () => void;
  onSelectBoardColor: (color: BoardColor) => void;
  onSelectPreset: (preset: PresetDto) => void;
  /** "Custom": the players' settings are no single preset; opens Settings. */
  onSelectCustom: () => void;
  onStartAuto: () => void;
  onStopAuto: () => void;
  /** Plays the engine's current best move, the engine playing on. */
  onPlayNow: () => void;
  onSelectOverlay: (overlay: BoardOverlay) => void;
  /** Copies the moves to the clipboard. */
  onCopyMoves: () => void;
  /** Saves the board as shown as a PNG. */
  onScreenshot: () => void;
  /** Asks for moves as text. */
  onPasteMoves: () => void;
}

/** An outline icon button named by its tooltip. */
function IconButton({
  label,
  ...props
}: React.ComponentProps<typeof Button> & { label: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        {/* A span keeps the tooltip while the button is disabled. */}
        <span className="flex">
          <Button variant="outline" size="icon" aria-label={label} {...props} />
        </span>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export function BoardControls({
  canUndo,
  canRedo,
  showNumbers,
  showForbiddens,
  boardColor,
  layout,
  tabs,
  presets,
  preset,
  overlay,
  mate,
  mateLine,
  database,
  autoPlaying,
  engineSides,
  canPlayNow,
  onFirst,
  onUndo,
  onRedo,
  onLast,
  onToggleNumbers,
  onToggleForbiddens,
  onSelectBoardColor,
  onSelectPreset,
  onSelectCustom,
  onStartAuto,
  onStopAuto,
  onPlayNow,
  onSelectOverlay,
  onCopyMoves,
  onScreenshot,
  onPasteMoves,
}: BoardControlsProps) {
  /** A game found is shown on the board: the toolbar is its line and Open. */
  const preview = database?.preview ?? null;
  const locked = preview !== null;
  const lockClass = locked ? "invisible" : undefined;
  const navClass = (enabled: boolean) =>
    mateLine !== null && enabled ? MATE_NAV_CLASS : undefined;
  const startTooltip =
    engineSides[0] && engineSides[1]
      ? "The engine plays both colours"
      : engineSides[0]
        ? "The engine plays Black; you play White"
        : engineSides[1]
          ? "The engine plays White; you play Black"
          : "Both colours are Manual in Settings";

  return (
    <div className="@container flex w-full flex-col gap-2">
      {/* Row 1: midpoint between Undo and Redo always aligns with the board center */}
      {preview !== null && database !== null ? (
        <div className="flex h-9 min-w-0 items-center gap-2 rounded-md border bg-muted/40 pr-1 pl-3 text-sm">
          <span className="min-w-0 truncate" title={preview.label}>
            {preview.label}
          </span>
          <span className="shrink-0 font-medium tabular-nums">
            {preview.result}
          </span>
          <span className="shrink-0 text-muted-foreground tabular-nums">
            {preview.moves} moves
          </span>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="ml-auto size-7 shrink-0"
                aria-label="Close the game"
                onClick={database.onClosePreview}
              >
                <X />
              </Button>
            </TooltipTrigger>
            <TooltipContent>Back to the board (Esc)</TooltipContent>
          </Tooltip>
        </div>
      ) : (
      <div className="grid grid-cols-2 items-center gap-1">
        <div className="flex items-center justify-end gap-1">
          <div className="mr-auto flex items-center gap-1">
            <DropdownMenu>
              <Tooltip>
                <TooltipTrigger asChild>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="outline"
                      className={LABELLED_ICON_BUTTON}
                      aria-label="Display options"
                    >
                      <Eye />
                      <span className={BUTTON_LABEL}>Options</span>
                    </Button>
                  </DropdownMenuTrigger>
                </TooltipTrigger>
                <TooltipContent>Display options</TooltipContent>
              </Tooltip>
              <DropdownMenuContent align="start" side="top">
                {layout && (
                  <>
                    <DropdownMenuGroup>
                      <DropdownMenuLabel>Layout</DropdownMenuLabel>
                      <DropdownMenuRadioGroup
                        value={layout.boardSide}
                        onValueChange={(value) =>
                          layout.onSelectBoardSide(value as BoardSide)
                        }
                      >
                        <DropdownMenuRadioItem value="left">
                          <PanelLeft />
                          Board on the left
                        </DropdownMenuRadioItem>
                        <DropdownMenuRadioItem value="right">
                          <PanelRight />
                          Board on the right
                        </DropdownMenuRadioItem>
                      </DropdownMenuRadioGroup>
                    </DropdownMenuGroup>
                    <DropdownMenuSeparator />
                  </>
                )}
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Display options</DropdownMenuLabel>
                  <DropdownMenuCheckboxItem
                    checked={showNumbers}
                    onCheckedChange={onToggleNumbers}
                  >
                    <Hash />
                    Move numbers
                  </DropdownMenuCheckboxItem>
                  <DropdownMenuCheckboxItem
                    checked={showForbiddens}
                    onCheckedChange={onToggleForbiddens}
                  >
                    <X />
                    Forbidden points
                  </DropdownMenuCheckboxItem>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Board color</DropdownMenuLabel>
                  <DropdownMenuRadioGroup
                    value={boardColor}
                    onValueChange={(value) => onSelectBoardColor(value as BoardColor)}
                  >
                    {BOARD_COLORS.map((item) => (
                      <DropdownMenuRadioItem key={item.id} value={item.id}>
                        <span
                          aria-hidden="true"
                          className="size-4 shrink-0 rounded-full border border-foreground/20"
                          style={{
                            background: `linear-gradient(135deg, ${item.surface[0]}, ${item.surface[2]})`,
                          }}
                        />
                        {item.label}
                      </DropdownMenuRadioItem>
                    ))}
                  </DropdownMenuRadioGroup>
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          <IconButton
            label={mateLine ? "Back to the mate's start" : "First move"}
            disabled={!canUndo}
            className={navClass(canUndo)}
            onClick={onFirst}
          >
            <SkipBack />
          </IconButton>
          <IconButton
            label="Undo"
            disabled={!canUndo}
            className={navClass(canUndo)}
            onClick={onUndo}
          >
            <ChevronLeft />
          </IconButton>
        </div>

        <div className="flex items-center justify-start gap-1">
          <IconButton
            label="Redo"
            disabled={!canRedo}
            className={navClass(canRedo)}
            onClick={onRedo}
          >
            <ChevronRight />
          </IconButton>
          <IconButton
            label={mateLine ? "The mate's end" : "Last move"}
            disabled={!canRedo}
            className={navClass(canRedo)}
            onClick={onLast}
          >
            <SkipForward />
          </IconButton>

          <div className="ml-auto flex items-center gap-1">
            <DropdownMenu>
              <Tooltip>
                <TooltipTrigger asChild>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="outline"
                      className={LABELLED_ICON_BUTTON}
                      aria-label="Actions"
                    >
                      <EllipsisVertical />
                      <span className={BUTTON_LABEL}>Actions</span>
                    </Button>
                  </DropdownMenuTrigger>
                </TooltipTrigger>
                <TooltipContent>Actions</TooltipContent>
              </Tooltip>
              <DropdownMenuContent align="end" side="top">
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Moves</DropdownMenuLabel>
                  <DropdownMenuItem onSelect={onCopyMoves}>
                    <Copy />
                    Copy moves
                  </DropdownMenuItem>
                  <DropdownMenuItem onSelect={onPasteMoves}>
                    <ClipboardPaste />
                    Paste moves
                  </DropdownMenuItem>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Screenshot</DropdownMenuLabel>
                  <DropdownMenuItem onSelect={onScreenshot}>
                    <Camera />
                    Save screenshot
                  </DropdownMenuItem>
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
            {tabs && <TabMenu tabs={tabs} />}
          </div>
        </div>
      </div>
      )}

      {/* Row 2: center of the Start button (or of the Play/Stop pair) aligns with the board center */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1">
        <div className={cn("flex min-w-0 items-center justify-end gap-1", lockClass)} inert={locked}>
          <div className="mr-auto flex min-w-0 items-center gap-1">
            {database !== null ? (
              <DatabaseMenu database={database} />
            ) : mate !== null ? (
              <DropdownMenu>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline">
                        {solveModeLabel(mate.mode)}
                        <ChevronUp />
                      </Button>
                    </DropdownMenuTrigger>
                  </TooltipTrigger>
                  <TooltipContent>Mode of the mate solver</TooltipContent>
                </Tooltip>
                <DropdownMenuContent align="start" side="top" className="w-40">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>Mode</DropdownMenuLabel>
                    <DropdownMenuRadioGroup
                      value={mate.mode}
                      onValueChange={(id) =>
                        mate.onSelectMode(id as SolveModeDto)
                      }
                    >
                      {SOLVE_MODES.map((m) => (
                        <DropdownMenuRadioItem key={m.id} value={m.id}>
                          {m.label}
                        </DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <DropdownMenu>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline">
                        {preset?.label ?? "Custom"}
                        <ChevronUp />
                      </Button>
                    </DropdownMenuTrigger>
                  </TooltipTrigger>
                  <TooltipContent>
                    {preset
                      ? `Time control: ${preset.summary}`
                      : "Custom: engine, time control and parameters per colour"}
                  </TooltipContent>
                </Tooltip>
                <DropdownMenuContent align="start" side="top" className="w-40">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>Time control</DropdownMenuLabel>
                    <DropdownMenuRadioGroup
                      value={preset?.name ?? CUSTOM_PRESET}
                      onValueChange={(name) => {
                        const p = presets.find((p) => p.name === name);
                        if (p) onSelectPreset(p);
                      }}
                    >
                      {presets.map((p) => (
                        <Tooltip key={p.name}>
                          <TooltipTrigger asChild>
                            <DropdownMenuRadioItem value={p.name}>
                              {p.turnMs > 0 ? <Timer /> : <NoTimeLimit />}
                              {p.label}
                            </DropdownMenuRadioItem>
                          </TooltipTrigger>
                          <TooltipContent side="right">{p.summary}</TooltipContent>
                        </Tooltip>
                      ))}
                      <Tooltip>
                        <TooltipTrigger asChild>
                          {/* Opens Settings also when Custom is selected already. */}
                          <DropdownMenuRadioItem
                            value={CUSTOM_PRESET}
                            onSelect={onSelectCustom}
                          >
                            <SlidersHorizontal />
                            Custom
                          </DropdownMenuRadioItem>
                        </TooltipTrigger>
                        <TooltipContent side="right">
                          Engine, time control and parameters per colour
                        </TooltipContent>
                      </Tooltip>
                    </DropdownMenuRadioGroup>
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </div>

        {mateLine !== null ? (
          /* The gap between Play and Clear aligns with the board center. */
          <div className="grid grid-cols-2 gap-1">
            <Tooltip>
              <TooltipTrigger asChild>
                {/* A span keeps the tooltip while the button is disabled. */}
                <span className="flex">
                  <Button
                    variant="outline"
                    className={cn(AUTO_PAIR_BUTTON_CLASS, PLAY_CLASS)}
                    disabled={!mateLine.canPlay}
                    onClick={mateLine.onPlay}
                  >
                    <Play className="fill-current" />
                    <span className={NAV_LABEL_CLASS}>Play</span>
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent>Play the mate&apos;s next move</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="outline"
                  className={cn(AUTO_PAIR_BUTTON_CLASS, STOP_CLASS)}
                  onClick={mateLine.onClear}
                >
                  <X />
                  <span className={NAV_LABEL_CLASS}>Clear</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent>Clear the mate and leave Mate mode</TooltipContent>
            </Tooltip>
          </div>
        ) : mate !== null ? (
          mate.solving ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="outline"
                  className={cn("w-28 max-sm:w-24", STOP_CLASS)}
                  onClick={mate.onStop}
                >
                  <Square className="fill-current" />
                  Stop
                </Button>
              </TooltipTrigger>
              <TooltipContent>Stop the mate solver</TooltipContent>
            </Tooltip>
          ) : (
            <Tooltip>
              <TooltipTrigger asChild>
                {/* A span keeps the tooltip while the button is disabled. */}
                <span>
                  <Button
                    className="w-28 max-sm:w-24"
                    disabled={!mate.canSolve}
                    onClick={mate.onSolve}
                  >
                    <Play />
                    Solve
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent>
                {mate.solveBlocked ??
                  "Ask the mate solver with the Mate tab's settings"}
              </TooltipContent>
            </Tooltip>
          )
        ) : autoPlaying ? (
          /* The gap between Play and Stop aligns with the board center. */
          <div className="grid grid-cols-2 gap-1">
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="outline"
                  className={cn(AUTO_PAIR_BUTTON_CLASS, PLAY_CLASS)}
                  disabled={!canPlayNow}
                  onClick={onPlayNow}
                >
                  <Play className="fill-current" />
                  <span className={NAV_LABEL_CLASS}>Play</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent>Play the engine&apos;s current best move</TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  variant="outline"
                  className={cn(AUTO_PAIR_BUTTON_CLASS, STOP_CLASS)}
                  onClick={onStopAuto}
                >
                  <Square className="fill-current" />
                  <span className={NAV_LABEL_CLASS}>Stop</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent>Stop the engine playing</TooltipContent>
            </Tooltip>
          </div>
        ) : database?.preview ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <Button className="w-28 max-sm:w-24" onClick={database.onOpenPreview}>
                <BookOpen />
                Open
              </Button>
            </TooltipTrigger>
            <TooltipContent>Put this game on the board</TooltipContent>
          </Tooltip>
        ) : database !== null ? (
          <Tooltip>
            <TooltipTrigger asChild>
              {/* A span keeps the tooltip while the button is disabled. */}
              <span>
                <Button
                  variant="outline"
                  className={cn("w-28 max-sm:w-24", PLAY_CLASS)}
                  disabled={database.mostPlayed === null}
                  onClick={database.onPlayMostPlayed}
                >
                  <Play className="fill-current" />
                  Play
                </Button>
              </span>
            </TooltipTrigger>
            <TooltipContent>
              {database.mostPlayed === null
                ? "No next move in the database for this position"
                : `Play the next move played most: ${database.mostPlayed}`}
            </TooltipContent>
          </Tooltip>
        ) : (
          <Tooltip>
            <TooltipTrigger asChild>
              {/* A span keeps the tooltip while the button is disabled. */}
              <span>
                <Button
                  className="w-28 max-sm:w-24"
                  disabled={!engineSides[0] && !engineSides[1]}
                  onClick={onStartAuto}
                >
                  <Play />
                  Start
                </Button>
              </span>
            </TooltipTrigger>
            <TooltipContent>{startTooltip}</TooltipContent>
          </Tooltip>
        )}

        <div className={cn("flex min-w-0 items-center justify-start gap-1", lockClass)} inert={locked}>
          <div className="ml-auto min-w-0">
            {database !== null ? (
              <div className="flex items-center gap-1">
                <Tooltip>
                  <TooltipTrigger asChild>
                    {/* A span keeps the tooltip's data-state off the toggle,
                        whose own data-state="on" colours it. */}
                    <span className="flex">
                      <Toggle
                        variant="outline"
                        className={MATE_TOGGLE_ON_CLASS}
                        aria-label="Next moves on the board"
                        pressed={database.showMarks}
                        onPressedChange={database.onToggleMarks}
                      >
                        <ChartPie />
                      </Toggle>
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>
                    {database.showMarks
                      ? "Next moves: on the board"
                      : "Next moves: not on the board"}
                  </TooltipContent>
                </Tooltip>
              </div>
            ) : mate !== null ? (
              <div className="flex items-center gap-1">
                <Tooltip>
                  <TooltipTrigger asChild>
                    {/* A span keeps the tooltip's data-state off the toggle,
                        whose own data-state="on" colours it. */}
                    <span className="flex">
                      <Toggle
                        variant="outline"
                        className={MATE_TOGGLE_ON_CLASS}
                        aria-label="Mate line"
                        pressed={mate.showLine}
                        onPressedChange={mate.onToggleShowLine}
                      >
                        <ListOrdered />
                      </Toggle>
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>
                    {mate.showLine
                      ? "Mate line: the whole line on the board"
                      : "Mate line: only its next move on the board"}
                  </TooltipContent>
                </Tooltip>
                <IconButton
                  label="Mate solver settings"
                  onClick={mate.onOpenSettings}
                >
                  <SlidersHorizontal />
                </IconButton>
              </div>
            ) : (
              <DropdownMenu>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline" className="max-w-full">
                        <span className="truncate">
                          {OVERLAY_LABELS[overlay]}
                        </span>
                        <ChevronUp />
                      </Button>
                    </DropdownMenuTrigger>
                  </TooltipTrigger>
                  <TooltipContent>On the board</TooltipContent>
                </Tooltip>
                <DropdownMenuContent align="end" side="top">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel>On the board</DropdownMenuLabel>
                    <DropdownMenuRadioGroup
                      value={overlay}
                      onValueChange={(id) => onSelectOverlay(id as BoardOverlay)}
                    >
                      {OVERLAY_MENU.map((item) => {
                        const Icon = OVERLAY_ICONS[item.id];
                        return (
                          <DropdownMenuRadioItem key={item.id} value={item.id}>
                            <Icon />
                            {item.label}
                          </DropdownMenuRadioItem>
                        );
                      })}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/** The Database tab's menu: the open file, and Open and Close. */
function DatabaseMenu({ database }: { database: DatabaseControls }) {
  const { file } = database;
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" className="max-w-full">
              {database.opening ? (
                <LoaderCircle className="animate-spin" />
              ) : (
                <Database className="max-sm:hidden" />
              )}
              <span className="truncate tabular-nums">
                {database.opening
                  ? "Reading…"
                  : file === null
                    ? "Database"
                    : file.date || file.name}
              </span>
              {/* Room for the date on narrow screens. */}
              <ChevronUp className="max-sm:hidden" />
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>
          {file === null
            ? "Database: none open"
            : "Database: the date of its games"}
        </TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="start" side="top" className="w-64">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Database</DropdownMenuLabel>
          <div className="px-2 pb-1.5 text-sm">
            {file === null ? (
              <p className="text-muted-foreground">No file open</p>
            ) : (
              <>
                <p className="truncate font-medium" title={file.name}>
                  {file.name}
                </p>
                <p className="text-muted-foreground tabular-nums">
                  {file.games.toLocaleString()} games
                  {file.date && ` · ${file.date}`}
                </p>
              </>
            )}
          </div>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem
            disabled={database.opening}
            onSelect={database.onOpen}
          >
            <FolderOpen />
            Open…
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={file === null}
            onSelect={database.onClose}
            title="Close, and do not open it at the next start"
          >
            <X />
            Close
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The tab switcher of portrait: the current tab's icon on a grey button,
 * opening the list of tabs. */
function TabMenu({ tabs }: { tabs: TabControls }) {
  const current = TABS.find((t) => t.id === tabs.tab) ?? TABS[0];
  const Icon = current.icon;
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button
              variant="secondary"
              size="icon"
              aria-label={`Tab: ${current.label}`}
            >
              <Icon />
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>{current.label}</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end" side="top">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Tabs</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={tabs.tab}
            onValueChange={(id) => tabs.onSelectTab(id as TabId)}
          >
            {TABS.map(({ id, label, icon: TabIcon }) => (
              <DropdownMenuRadioItem key={id} value={id}>
                <TabIcon />
                {label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
