import { Table, TableBody, TableCell, TableRow } from "@/components/ui/table";
import {
  formatBest,
  formatValue,
  summaryNodes,
  summaryTime,
  type AnalysisState,
} from "@/engine/types";

export interface PositionSummaryProps {
  current: AnalysisState | undefined;
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <TableRow className="hover:bg-transparent">
      <TableCell className="w-1/4 text-muted-foreground">{label}</TableCell>
      <TableCell className="w-3/4 truncate font-mono">{value}</TableCell>
    </TableRow>
  );
}

export function PositionSummary({ current }: PositionSummaryProps) {
  const latest = current?.done ?? current?.iterations.at(-1);
  const valueText = current
    ? formatValue(latest?.result.value ?? null, current.turn)
    : "—";
  const bestText = current
    ? formatBest(latest?.result.best ?? null, current.turn)
    : "—";
  const nodesText = summaryNodes(current);
  const timeText = summaryTime(current);

  return (
    <Table className="table-fixed bg-muted">
      <TableBody>
        <SummaryRow label="Value" value={valueText} />
        <SummaryRow label="Best Move" value={bestText} />
        <SummaryRow label="Nodes" value={nodesText} />
        <SummaryRow label="Time" value={timeText} />
      </TableBody>
    </Table>
  );
}
