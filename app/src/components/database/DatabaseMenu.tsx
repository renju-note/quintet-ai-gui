import { Database, FolderOpen, LoaderCircle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

export interface DatabaseMenuProps {
  /** The open file's name, games and date, or `null` with none open. */
  file: { name: string; games: number; date: string } | null;
  /** A file is being read. */
  opening: boolean;
  onOpen: () => void;
  onClose: () => void;
}

/** The Database tab's file menu, an icon at the start of its search row:
 * the open file, and Open and Close. */
export function DatabaseMenu(database: DatabaseMenuProps) {
  const { file } = database;
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="icon" aria-label="Database">
              {database.opening ? (
                <LoaderCircle className="animate-spin" />
              ) : (
                <Database />
              )}
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>
          {file === null ? "Database: none open" : `Database: ${file.name}`}
        </TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="start" side="bottom" className="w-64">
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
