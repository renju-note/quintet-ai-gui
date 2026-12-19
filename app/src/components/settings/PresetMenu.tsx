import {
  ChevronDown,
  Infinity as NoTimeLimit,
  SlidersHorizontal,
  Timer,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type { PresetDto } from "@/engine/types";

/** The menu's value for "Custom". */
const CUSTOM_PRESET = "";

export interface PresetMenuProps {
  presets: PresetDto[];
  /** The preset both colours are set to, or `null` for Custom. */
  preset: PresetDto | null;
  onSelectPreset: (preset: PresetDto) => void;
  /** "Custom": the players' settings are no single preset; opens Settings. */
  onSelectCustom: () => void;
}

/** The engine's time control, at the top of the Notebook and Engine tabs:
 * a preset for both colours, or Custom for Settings. */
export function PresetMenu({
  presets,
  preset,
  onSelectPreset,
  onSelectCustom,
}: PresetMenuProps) {
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" className="shrink-0">
              {preset === null ? (
                <SlidersHorizontal />
              ) : preset.turnMs > 0 ? (
                <Timer />
              ) : (
                <NoTimeLimit />
              )}
              {preset?.label ?? "Custom"}
              <ChevronDown />
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>
          {preset
            ? `Time control: ${preset.summary}`
            : "Custom: engine, time control and parameters per colour"}
        </TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="start" side="bottom" className="w-40">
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
  );
}
