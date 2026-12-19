import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Segmented } from "@/components/ui/segmented";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { PresetDto } from "@/engine/types";
import { cn } from "@/lib/utils";

export interface PresetBarProps {
  presets: PresetDto[];
  /** The preset both colours are set to, or `null` for Custom. */
  preset: PresetDto | null;
  onSelectPreset: (preset: PresetDto) => void;
  /** Custom: the players' settings are no single preset; opens Settings. */
  onSelectCustom: () => void;
}

/** The engine's time control, at the top of the Engine tab: a preset for
 * both colours, and at the right Custom, which opens Settings. */
export function PresetBar({
  presets,
  preset,
  onSelectPreset,
  onSelectCustom,
}: PresetBarProps) {
  return (
    <div className="flex items-center gap-2">
      <Segmented
        aria-label="Time control"
        items={presets.map((p) => ({
          value: p.name,
          label: p.label,
          hint: p.summary,
        }))}
        value={preset?.name ?? null}
        onValueChange={(name) => {
          const p = presets.find((p) => p.name === name);
          if (p) onSelectPreset(p);
        }}
      />
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="outline"
            size="icon"
            aria-label="Custom"
            aria-pressed={preset === null}
            className={cn(
              "ml-auto shrink-0",
              // Chosen like a segment: the settings are no single preset.
              preset === null && "bg-muted dark:bg-muted",
            )}
            onClick={onSelectCustom}
          >
            <SlidersHorizontal />
          </Button>
        </TooltipTrigger>
        <TooltipContent>
          Custom: engine, time control and parameters per colour
        </TooltipContent>
      </Tooltip>
    </div>
  );
}
