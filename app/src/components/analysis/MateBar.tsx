import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { SOLVE_MODES, type SolveModeDto } from "@/engine/types";

/** The top row of the Mate tab: the solver's mode, and at the right its
 * settings. */
export function MateBar({
  mode,
  onSelectMode,
  onOpenSettings,
}: {
  mode: SolveModeDto;
  onSelectMode: (mode: SolveModeDto) => void;
  onOpenSettings: () => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <Segmented
        aria-label="Mode of the mate solver"
        items={SOLVE_MODES.map((m) => ({ value: m.id, label: m.label }))}
        value={mode}
        onValueChange={onSelectMode}
      />
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="outline"
            size="icon"
            className="ml-auto"
            aria-label="Mate solver settings"
            onClick={onOpenSettings}
          >
            <SlidersHorizontal />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Mate solver settings</TooltipContent>
      </Tooltip>
    </div>
  );
}
