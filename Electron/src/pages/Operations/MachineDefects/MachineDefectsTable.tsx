// Makine Hataları — kompakt tezgâh tablosu: her sütun başlığı tıklanınca sıralar, üstünde bekleyince
// tek cümlelik açıklama (Tooltip). Sayılar sağa hizalı ve tabular; sıfır/boş hücre sönük; makinesiz
// satırlar (Belirtilmemiş · Makinesi bilinmiyor) sönük ve en altta.
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { fmtDateTime, fmtInt, fmtNum, fmtPercent } from "@/pages/Reports/_components/formatters";
import { ROW_KIND_NOTES, rowLabel, type SourceMachineRow } from "@/pages/Reports/Quality/sourceMachine";
import { eventRowKey, isQuiet, topProblem, type MachineSort, type MachineSortKey } from "./machineDefects";

interface Column {
  key: MachineSortKey | "top";
  label: string;
  hint: string;
  numeric: boolean;
  width?: string;
}

/** Başlık + baloncuk metni TEK yerde (Excel başlıkları da buradan). */
export const MACHINE_DEFECT_COLUMNS: readonly Column[] = [
  { key: "ad", label: "Tezgâh", hint: "Ham topun çıktığı tezgâh; Belirtilmemiş satırı KK1'de tezgâhı girilmemiş toplardır.", numeric: false, width: "w-[200px]" },
  { key: "hamTop", label: "Ham top", hint: "Seçili dönemde KK1'den giren ham top sayısı; iptal edilen toplar sayılmaz.", numeric: true, width: "w-[72px]" },
  { key: "girisMetre", label: "Metre", hint: "Bu ham topların KK1'deki giriş metresi toplamı.", numeric: true, width: "w-[84px]" },
  { key: "kk1SorunluTop", label: "KK1 sorunlu", hint: "KK1'de en az bir sorun işaretlenen ham top sayısı.", numeric: true, width: "w-[84px]" },
  { key: "kk1SorunAdedi", label: "KK1 sorun", hint: "KK1'de işaretlenen sorun sayısı; bir topta birden çok sorun olabilir.", numeric: true, width: "w-[76px]" },
  { key: "kk1SorunOrani", label: "KK1 %", hint: "KK1 sorunlu top sayısının ham top sayısına oranı.", numeric: true, width: "w-[64px]" },
  { key: "hataliTop", label: "Sonradan hata", hint: "Sonraki aşamalarda bulunup bu tezgâhın topuna bağlanan hatalar: hatalı top / hata adedi.", numeric: true, width: "w-[104px]" },
  { key: "hataOrani", label: "Hata %", hint: "Sonradan hata bulunan top sayısının ham top sayısına oranı.", numeric: true, width: "w-[64px]" },
  { key: "top", label: "En sık sorun", hint: "KK1 sorunları ve sonradan hatalar birlikte sayıldığında en çok görülen tür.", numeric: false },
  { key: "sonSorunAt", label: "Son sorun", hint: "Bu satırda görülen en son KK1 sorununun ya da sonradan hatanın tarihi ve saati.", numeric: false, width: "w-[128px]" },
];

function SortIcon({ active, dir }: { active: boolean; dir: MachineSort["dir"] }) {
  if (!active) return <ArrowUpDown className="h-3 w-3 opacity-30" aria-hidden />;
  return dir === "asc" ? <ArrowUp className="h-3 w-3" aria-hidden /> : <ArrowDown className="h-3 w-3" aria-hidden />;
}

function HeaderCell({ col, sort, onSort }: { col: Column; sort: MachineSort; onSort: (k: MachineSortKey) => void }) {
  const sortable = col.key !== "top";
  const active = sort.key === col.key;
  const inner = (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap", col.numeric && "flex-row-reverse")}>
      <span className="underline decoration-dotted decoration-muted-foreground/50 underline-offset-2">{col.label}</span>
      {sortable ? <SortIcon active={active} dir={sort.dir} /> : null}
    </span>
  );
  return (
    <th
      scope="col"
      aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
      className={cn("sticky top-0 z-10 border-b bg-muted/60 px-2 py-1.5 font-medium text-muted-foreground backdrop-blur", col.numeric ? "text-right" : "text-left", col.width)}
    >
      <Tooltip>
        <TooltipTrigger asChild>
          {sortable ? (
            <button type="button" onClick={() => onSort(col.key as MachineSortKey)} className={cn("flex w-full rounded hover:text-foreground", col.numeric ? "justify-end" : "justify-start", active && "text-foreground")}>
              {inner}
            </button>
          ) : (
            <span tabIndex={0} className="cursor-help">{inner}</span>
          )}
        </TooltipTrigger>
        <TooltipContent side="bottom" className="max-w-xs whitespace-normal font-normal">{col.hint}</TooltipContent>
      </Tooltip>
    </th>
  );
}

const Num = ({ v, text }: { v: number | null | undefined; text: string }) => (
  <td className={cn("px-2 py-1 text-right tabular-nums", isQuiet(v) && "text-muted-foreground/50")}>{text}</td>
);

function Row({ r, selected, onOpen }: { r: SourceMachineRow; selected: boolean; onOpen: (r: SourceMachineRow) => void }) {
  const clickable = eventRowKey(r) !== null;
  const dim = r.kind !== "MACHINE";
  const top = topProblem(r);
  const open = () => clickable && onOpen(r);
  return (
    <tr
      tabIndex={clickable ? 0 : undefined}
      onClick={open}
      onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), open())}
      aria-selected={selected || undefined}
      className={cn(
        "h-8 border-b last:border-0",
        clickable && "cursor-pointer hover:bg-accent/50 focus-visible:bg-accent/50 focus-visible:outline-none",
        selected && "bg-primary/10",
        dim && "text-muted-foreground",
      )}
    >
      <td className={cn("max-w-[220px] truncate px-2 py-1 font-medium", dim && "font-normal italic")}>
        {dim ? (
          <Tooltip>
            <TooltipTrigger asChild><span tabIndex={clickable ? -1 : 0} className={cn(!clickable && "cursor-help")}>{rowLabel(r)}</span></TooltipTrigger>
            <TooltipContent side="right" className="max-w-xs whitespace-normal">
              {ROW_KIND_NOTES[r.kind as "UNSPECIFIED" | "UNKNOWN"]}
              {clickable ? null : " Hatalar tek bir tezgâha bağlanamadığı için bu satırın son hareketleri listelenmez."}
            </TooltipContent>
          </Tooltip>
        ) : rowLabel(r)}
      </td>
      <Num v={r.hamTop} text={fmtInt(r.hamTop)} />
      <Num v={r.girisMetre} text={fmtNum(r.girisMetre)} />
      <Num v={r.kk1SorunluTop} text={fmtInt(r.kk1SorunluTop)} />
      <Num v={r.kk1SorunAdedi} text={fmtInt(r.kk1SorunAdedi)} />
      <Num v={r.kk1SorunOrani} text={fmtPercent(r.kk1SorunOrani)} />
      <Num v={r.hataliTop} text={r.hataliTop === 0 ? "0" : `${fmtInt(r.hataliTop)} / ${fmtInt(r.hataAdedi)}`} />
      <Num v={r.hataOrani} text={fmtPercent(r.hataOrani)} />
      <td className={cn("max-w-[200px] truncate px-2 py-1", !top && "text-muted-foreground/50")}>
        {top ? <>{top.ad} <span className="tabular-nums text-muted-foreground">({top.adet})</span></> : "—"}
      </td>
      <td className={cn("whitespace-nowrap px-2 py-1 tabular-nums", !r.sonSorunAt && "text-muted-foreground/50")}>{fmtDateTime(r.sonSorunAt ?? null)}</td>
    </tr>
  );
}

interface Props {
  rows: SourceMachineRow[];
  sort: MachineSort;
  onSort: (k: MachineSortKey) => void;
  selectedKey: string | null;
  onOpen: (r: SourceMachineRow) => void;
  isLoading: boolean;
  emptyLabel: string;
}

export function MachineDefectsTable({ rows, sort, onSort, selectedKey, onOpen, isLoading, emptyLabel }: Props) {
  return (
    <TooltipProvider delayDuration={200}>
      <div className="min-h-0 flex-1 overflow-auto rounded-md border">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr>{MACHINE_DEFECT_COLUMNS.map((c) => <HeaderCell key={c.key} col={c} sort={sort} onSort={onSort} />)}</tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <Row key={`${r.kind}:${r.machineId ?? ""}`} r={r} selected={selectedKey !== null && eventRowKey(r) === selectedKey} onOpen={onOpen} />
            ))}
          </tbody>
        </table>
        {!isLoading && rows.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">{emptyLabel}</p> : null}
        {isLoading ? <p className="p-6 text-center text-sm text-muted-foreground">Yükleniyor…</p> : null}
      </div>
    </TooltipProvider>
  );
}
