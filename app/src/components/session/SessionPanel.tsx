import { Copy, Download, FolderOpen, Save, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { EvalGraph } from "@/components/analysis/EvalGraph";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  pointToNotation,
  type PointDto,
  type RecordDto,
} from "@/engine/types";

/** Moves per row of the move table. */
const COLUMNS = 10;

export interface SessionPanelProps {
  /** Every move of the game, including those after the current ply. */
  allMoves: PointDto[];
  ply: number;
  evalHistory: Record<string, number>;
  onSelectPly: (ply: number) => void;
  onCopyMoves: () => void;
  movesText: string;
  onChangeMovesText: (text: string) => void;
  /** Resolves to whether a game was loaded (not an error or a list of games). */
  onLoadText: (text: string) => Promise<boolean>;
  /** Games of the last multi-game load, to pick one from. */
  records: RecordDto[];
  onLoadRecord: (rec: RecordDto) => void;
  /** Tauri: open / save by path. Web: the browser's file picker / download. */
  native: boolean;
  onDownloadMoves: () => void;
  filePath: string;
  onChangeFilePath: (path: string) => void;
  onOpenPath?: () => Promise<boolean>;
  onSavePath?: () => Promise<boolean>;
}

/** The Session tab: load / export actions, the evaluation graph and the move table. */
export function SessionPanel(props: SessionPanelProps) {
  const { native, onSavePath } = props;
  const [loadOpen, setLoadOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);

  // A multi-game load (pasted, opened or dropped on the window) asks for a pick.
  useEffect(() => {
    if (props.records.length > 0) setLoadOpen(true);
  }, [props.records]);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => setLoadOpen(true)}>
          <Upload />
          Load
        </Button>
        {!native && (
          <Button variant="outline" onClick={props.onDownloadMoves}>
            <Download />
            Download
          </Button>
        )}
        {native && onSavePath && (
          <Button variant="outline" onClick={() => setSaveOpen(true)}>
            <Save />
            Save
          </Button>
        )}
        <Button
          variant="outline"
          className="ml-auto"
          onClick={props.onCopyMoves}
        >
          <Copy />
          Copy
        </Button>
      </div>
      <EvalGraph
        moves={props.allMoves}
        ply={props.ply}
        evalHistory={props.evalHistory}
        onSelectPly={props.onSelectPly}
      />
      <MoveTable
        moves={props.allMoves}
        ply={props.ply}
        onSelectPly={props.onSelectPly}
      />
      <LoadDialog {...props} open={loadOpen} onOpenChange={setLoadOpen} />
      {native && onSavePath && (
        <SaveDialog {...props} open={saveOpen} onOpenChange={setSaveOpen} />
      )}
    </div>
  );
}

function MoveTable({
  moves,
  ply,
  onSelectPly,
}: {
  moves: PointDto[];
  ply: number;
  onSelectPly: (ply: number) => void;
}) {
  const rows = Math.max(1, Math.ceil(moves.length / COLUMNS));
  return (
    <table className="w-full table-fixed border-collapse text-sm">
      <tbody>
        {Array.from({ length: rows }, (_, r) => (
          <tr key={r}>
            {Array.from({ length: COLUMNS }, (_, c) => {
              const i = r * COLUMNS + c;
              const p = moves[i];
              return (
                <td key={c} className="h-8 border p-0">
                  {p !== undefined && (
                    <MoveCell
                      n={i + 1}
                      point={p}
                      current={ply === i + 1}
                      onSelect={() => onSelectPly(i + 1)}
                    />
                  )}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function MoveCell({
  n,
  point,
  current,
  onSelect,
}: {
  n: number;
  point: PointDto;
  current: boolean;
  onSelect: () => void;
}) {
  const black = n % 2 === 1;
  return (
    <button
      type="button"
      title={`${n}. ${black ? "Black" : "White"} ${pointToNotation(point)}`}
      className={`flex h-full w-full items-center gap-1 px-1.5 hover:bg-accent hover:text-accent-foreground ${
        current ? "bg-secondary font-semibold" : ""
      }`}
      onClick={onSelect}
    >
      <span
        className={`size-2 shrink-0 rounded-full border border-foreground/70 ${
          black ? "bg-foreground" : "bg-background"
        }`}
      />
      <span className="text-xs text-muted-foreground tabular-nums">{n}</span>
      <span className="ml-auto">{pointToNotation(point)}</span>
    </button>
  );
}

type DialogProps = SessionPanelProps & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

function LoadDialog({
  open,
  onOpenChange,
  movesText,
  onChangeMovesText,
  onLoadText,
  records,
  onLoadRecord,
  native,
  filePath,
  onChangeFilePath,
  onOpenPath,
}: DialogProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const closeIfLoaded = (loaded: boolean) => {
    if (loaded) onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Load</DialogTitle>
          <DialogDescription>
            Paste moves (H8,I9,G7,… or TSV lines) or open a file.
          </DialogDescription>
        </DialogHeader>
        <Textarea
          className="min-h-32"
          value={movesText}
          onChange={(e) => onChangeMovesText(e.target.value)}
          placeholder="H8,I9,G7,... or TSV lines"
        />
        {!native && (
          <div>
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              accept=".txt,.tsv,.psq,.renju,text/plain"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  void file.text().then(onLoadText).then(closeIfLoaded);
                }
                e.target.value = "";
              }}
            />
            <Button
              variant="outline"
              onClick={() => fileInputRef.current?.click()}
            >
              <FolderOpen />
              Open File
            </Button>
          </div>
        )}
        {native && onOpenPath && (
          <div className="flex items-center gap-2">
            <Input
              value={filePath}
              onChange={(e) => onChangeFilePath(e.target.value)}
              placeholder="path, or drop a file on the window"
            />
            <Button
              variant="outline"
              disabled={!filePath.trim()}
              onClick={() => void onOpenPath().then(closeIfLoaded)}
            >
              <FolderOpen />
              Open
            </Button>
          </div>
        )}
        {records.length > 0 && (
          <div className="flex max-h-60 flex-col gap-1 overflow-y-auto">
            {records.map((rec, i) => (
              <Button
                key={i}
                variant="ghost"
                className="justify-start"
                onClick={() => {
                  onLoadRecord(rec);
                  onOpenChange(false);
                }}
              >
                {rec.label} ({rec.moves.length} moves)
              </Button>
            ))}
          </div>
        )}
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </DialogClose>
          <Button
            onClick={() => void onLoadText(movesText).then(closeIfLoaded)}
          >
            Load
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function SaveDialog({
  open,
  onOpenChange,
  filePath,
  onChangeFilePath,
  onSavePath,
}: DialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Save</DialogTitle>
          <DialogDescription>Write the moves to a file.</DialogDescription>
        </DialogHeader>
        <Input
          value={filePath}
          onChange={(e) => onChangeFilePath(e.target.value)}
          placeholder="path"
        />
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">Cancel</Button>
          </DialogClose>
          <Button
            disabled={!filePath.trim()}
            onClick={() =>
              void onSavePath?.().then((saved) => saved && onOpenChange(false))
            }
          >
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
