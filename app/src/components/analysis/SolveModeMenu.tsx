import { ChevronDown } from "lucide-react";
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
import {
  SOLVE_MODES,
  solveModeLabel,
  type SolveModeDto,
} from "@/engine/types";

/** The mate solver's mode, at the top of the Mate tab. */
export function SolveModeMenu({
  mode,
  onSelectMode,
}: {
  mode: SolveModeDto;
  onSelectMode: (mode: SolveModeDto) => void;
}) {
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" className="shrink-0">
              {solveModeLabel(mode)}
              <ChevronDown />
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>Mode of the mate solver</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="start" side="bottom" className="w-40">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Mode</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={mode}
            onValueChange={(id) => onSelectMode(id as SolveModeDto)}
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
  );
}
