import { Cpu, Database, type LucideIcon, NotebookPen, Swords } from "lucide-react";

/** The tabs beside the board (below it in portrait), each with the icon
 * that stands for it in the tab bar and on the toolbar's tab button. */
export const TABS = [
  { id: "notebook", label: "Notebook", icon: NotebookPen },
  { id: "engine", label: "Engine", icon: Cpu },
  { id: "mate", label: "Mate", icon: Swords },
  { id: "database", label: "Database", icon: Database },
] as const satisfies readonly { id: string; label: string; icon: LucideIcon }[];

export type TabId = (typeof TABS)[number]["id"];
