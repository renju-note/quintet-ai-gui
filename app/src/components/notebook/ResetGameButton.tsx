import { RotateCcw } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

/** Resets the board, once confirmed: for a game of a file, back to the moves
 * recorded in it; otherwise to an empty board for a new game. */
export function ResetGameButton({
  ofFile,
  disabled,
  onReset,
}: {
  /** The game is a file's. */
  ofFile: boolean;
  disabled?: boolean;
  onReset: () => void;
}) {
  return (
    <AlertDialog>
      <Tooltip>
        <TooltipTrigger asChild>
          {/* A span keeps the tooltip while the button is disabled. */}
          <span className="flex">
            <AlertDialogTrigger asChild>
              <Button
                variant="outline"
                size="icon"
                aria-label="Reset"
                disabled={disabled}
              >
                <RotateCcw />
              </Button>
            </AlertDialogTrigger>
          </span>
        </TooltipTrigger>
        <TooltipContent>
          {ofFile
            ? "Back to the game as saved in its file"
            : "Reset the board for a new game"}
        </TooltipContent>
      </Tooltip>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>
            {ofFile ? "Go back to the saved game?" : "Reset the board?"}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {ofFile
              ? "The changes since the file was opened or saved are discarded."
              : "The moves on the board are discarded."}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={onReset}>Reset</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
