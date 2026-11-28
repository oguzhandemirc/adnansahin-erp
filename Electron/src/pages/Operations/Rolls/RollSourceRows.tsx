import { useState } from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { RollSourceCorrectionDialog } from "./RollSourceCorrectionDialog";
import { isRawSourceRoll, sourceDefectsText, type RollSourceDefect } from "./rollSourceService";

interface Props {
  rollId: string;
  entrySource: string;
  status: string;
  sourceMachine: { id: string; code: string; name: string } | null | undefined;
  sourceDefects: RollSourceDefect[] | undefined;
  canEdit: boolean;
}

/**
 * "Giriş Bilgileri" ızgarasına iki satır: Kaynak makine · KK1 sorunları (yalnız ham topta).
 * `roll:manual-adjust` sahibine iptal olmayan topta küçük "Düzelt" eylemi.
 */
export function RollSourceRows({ rollId, entrySource, status, sourceMachine, sourceDefects, canEdit }: Props) {
  const [open, setOpen] = useState(false);
  if (!isRawSourceRoll(entrySource)) return null;
  const editable = canEdit && status !== "CANCELLED";
  return (
    <>
      <div className="text-xs text-muted-foreground">Kaynak makine</div>
      <div className="flex items-center gap-2 text-xs" data-testid="roll-source-machine">
        {sourceMachine ? (
          <span>
            {sourceMachine.name} <span className="font-mono text-muted-foreground">{sourceMachine.code}</span>
          </span>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
        {editable ? (
          <Button variant="ghost" size="sm" className="ml-auto h-6 gap-1 px-2 text-[11px]" title="Kaynak makineyi ve KK1 sorunlarını düzelt" onClick={() => setOpen(true)}>
            <Pencil className="h-3 w-3" /> Düzelt
          </Button>
        ) : null}
      </div>
      <div className="text-xs text-muted-foreground">KK1 sorunları</div>
      <div className="text-xs" data-testid="roll-source-defects">
        {sourceDefects && sourceDefects.length > 0 ? sourceDefectsText(sourceDefects) : <span className="text-muted-foreground">—</span>}
      </div>
      {open ? (
        <RollSourceCorrectionDialog
          rollId={rollId}
          current={{ machine: sourceMachine ? { id: sourceMachine.id, name: sourceMachine.name } : null, defects: sourceDefects ?? [] }}
          onOpenChange={setOpen}
        />
      ) : null}
    </>
  );
}
