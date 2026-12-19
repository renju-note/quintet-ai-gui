import { RotateCcw, SlidersHorizontal } from "lucide-react";
import { MATE_TOGGLE_ON_CLASS } from "@/components/board/BoardControls";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import { Toggle } from "@/components/ui/toggle";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { SOLVE_MODES, type SolveModeDto } from "@/engine/types";

/** The top row of the Mate tab: the solver's mode, and at the right the
 * toggle of its parameters, shown in a frame under the row, and their
 * Reset. */
export function MateBar({
  mode,
  onSelectMode,
  showParams,
  onToggleParams,
  paramsChanged,
  onResetParams,
}: {
  mode: SolveModeDto;
  onSelectMode: (mode: SolveModeDto) => void;
  showParams: boolean;
  onToggleParams: (show: boolean) => void;
  /** Some parameter is off its default. */
  paramsChanged: boolean;
  onResetParams: () => void;
}) {
  const paramsTooltip = showParams ? "Hide the parameters" : "Parameters";
  return (
    <div className="flex items-center gap-1.5">
      <Segmented
        aria-label="Mode of the mate solver"
        items={SOLVE_MODES.map((m) => ({ value: m.id, label: m.label }))}
        value={mode}
        onValueChange={onSelectMode}
      />
      <Tooltip>
        <TooltipTrigger asChild>
          {/* A span keeps the tooltip's data-state off the toggle, whose own
              data-state="on" colours it. */}
          <span className="ml-auto flex">
            <Toggle
              variant="outline"
              aria-label={paramsTooltip}
              className={`relative ${MATE_TOGGLE_ON_CLASS}`}
              pressed={showParams}
              onPressedChange={onToggleParams}
            >
              <SlidersHorizontal />
              {paramsChanged && !showParams && (
                // The parameters hidden are changed.
                <span className="absolute top-1 right-1 size-1.5 rounded-full bg-purple-500" />
              )}
            </Toggle>
          </span>
        </TooltipTrigger>
        <TooltipContent>{paramsTooltip}</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger asChild>
          {/* A span keeps the tooltip while the button is disabled. */}
          <span className="flex">
            <Button
              variant="outline"
              size="icon"
              aria-label="Reset the parameters"
              disabled={!paramsChanged}
              onClick={onResetParams}
            >
              <RotateCcw />
            </Button>
          </span>
        </TooltipTrigger>
        <TooltipContent>Reset the parameters</TooltipContent>
      </Tooltip>
    </div>
  );
}
