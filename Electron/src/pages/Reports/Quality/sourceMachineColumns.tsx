import type { ColumnDef } from "@tanstack/react-table";
import { Info } from "lucide-react";
import { cn } from "@/lib/utils";
import { fmtInt, fmtNum, fmtPercent } from "../_components/formatters";
import { ROW_KIND_NOTES, fullDefectList, isMachineRow, rowLabel, topDefectsSummary, type SourceMachineRow } from "./sourceMachine";

/** Makinesiz satırlar (Belirtilmemiş · Makinesi bilinmiyor) her hücrede SOLUK çizilir. */
const tone = (r: SourceMachineRow) => (isMachineRow(r) ? "" : "text-muted-foreground");

const right = (r: SourceMachineRow, text: string) => <div className={cn("text-right tabular-nums", tone(r))}>{text}</div>;

function MachineCell({ r }: { r: SourceMachineRow }) {
  if (isMachineRow(r)) {
    return (
      <div className={cn(r.aktif === false && "text-muted-foreground")}>
        {rowLabel(r)}
        {r.machineCode ? <div className="font-mono text-[10px] text-muted-foreground">{r.machineCode}</div> : null}
      </div>
    );
  }
  const note = r.kind === "UNKNOWN" ? ROW_KIND_NOTES.UNKNOWN : ROW_KIND_NOTES.UNSPECIFIED;
  return (
    <div className="flex items-center gap-1 italic text-muted-foreground" title={note}>
      {r.ad}
      <Info className="h-3 w-3 shrink-0" aria-label={note} />
    </div>
  );
}

function DefectsCell({ r }: { r: SourceMachineRow }) {
  if (r.kk1SorunluTop === null) return <span className="text-muted-foreground">—</span>;
  const full = fullDefectList(r.kk1SorunKirilimi);
  return (
    <div className={cn("max-w-[16rem] truncate", tone(r))} title={full === "—" ? undefined : full}>
      {topDefectsSummary(r.kk1SorunKirilimi)}
    </div>
  );
}

export const sourceMachineColumns: ColumnDef<SourceMachineRow, unknown>[] = [
  { id: "machine", header: "Makine", cell: ({ row }) => <MachineCell r={row.original} /> },
  { id: "hamTop", header: () => <div className="text-right">Top</div>, cell: ({ row }) => right(row.original, fmtInt(row.original.hamTop)) },
  {
    id: "girisMetre",
    header: () => <div className="text-right">Metre</div>,
    cell: ({ row }) => right(row.original, row.original.girisMetre === null ? "—" : `${fmtNum(row.original.girisMetre)} m`),
  },
  {
    id: "kk1SorunluTop",
    header: () => <div className="text-right">KK1 sorunlu top</div>,
    cell: ({ row }) => right(row.original, fmtInt(row.original.kk1SorunluTop)),
  },
  {
    id: "kk1SorunOrani",
    header: () => <div className="text-right">KK1 sorun %</div>,
    cell: ({ row }) => right(row.original, fmtPercent(row.original.kk1SorunOrani)),
  },
  { id: "kk1Kirilim", header: "En sık KK1 sorunu", cell: ({ row }) => <DefectsCell r={row.original} /> },
  {
    id: "hataliTop",
    header: () => <div className="text-right">Sonraki aşama hatalı top</div>,
    cell: ({ row }) => (
      <div className={cn("text-right tabular-nums", tone(row.original))} title={fullDefectList(row.original.hataTipleri)}>
        {fmtInt(row.original.hataliTop)}
      </div>
    ),
  },
  { id: "hataOrani", header: () => <div className="text-right">Hata %</div>, cell: ({ row }) => right(row.original, fmtPercent(row.original.hataOrani)) },
];
