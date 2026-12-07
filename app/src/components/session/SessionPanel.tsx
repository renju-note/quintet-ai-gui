import { EvalGraph } from "@/components/analysis/EvalGraph";
import type { PointDto } from "@/engine/types";

export interface SessionPanelProps {
  /** Every move of the game, including those after the current ply. */
  allMoves: PointDto[];
  ply: number;
  evalHistory: Record<string, number>;
  onSelectPly: (ply: number) => void;
}

/** The Session tab: the evaluation graph of the game. */
export function SessionPanel(props: SessionPanelProps) {
  return (
    <div className="flex flex-col gap-4">
      <EvalGraph
        moves={props.allMoves}
        ply={props.ply}
        evalHistory={props.evalHistory}
        onSelectPly={props.onSelectPly}
      />
    </div>
  );
}
