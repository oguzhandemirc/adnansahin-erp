import { useState } from "react";
import { Check, ChevronsUpDown, Search } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { lowerTr } from "@/lib/tr-case";

export interface ListPickerOption {
  id: string;
  label: string;
  /** Satır altındaki küçük metin (kod, istasyon…). Aramaya da girer. */
  sub?: string | null;
}

interface Props {
  id?: string;
  value: string | null;
  onChange: (id: string | null) => void;
  options: readonly ListPickerOption[];
  title: string;
  description?: string;
  /** Seçimin YOKLUĞU satırı ("Tümü", "Makine yok"); verilmezse çizilmez. */
  noneLabel?: string;
  /** Tetikleyici solundaki kısa etiket ("Makine"). */
  label?: string;
  disabled?: boolean;
  emptyLabel?: string;
  /** Tetikleyici boyutu (kompakt süzgeç şeridinde `h-7 text-xs`); varsayılan h-9. */
  triggerClassName?: string;
}

/** Arama: Türkçe küçük harf (İ/ı doğru eşleşir), boşluk kırpılmış. */
export function matchesPickerQuery(o: ListPickerOption, q: string): boolean {
  const needle = lowerTr(q.trim());
  if (!needle) return true;
  return lowerTr(`${o.label} ${o.sub ?? ""}`).includes(needle);
}

/**
 * Bellekteki kısa bir listeden TEK seçim — düğme doğrudan modal açar (combobox yok).
 * Liste zaten elde (rapor `meta.secenekler`i, küçük uç yanıtı) olduğunda kullanılır;
 * sunucu taraflı arama gereken büyük listeler `EntityPickerModal`dır.
 */
export function ListPickerModal({ id, value, onChange, options, title, description, noneLabel, label, disabled, emptyLabel, triggerClassName }: Props) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const selected = options.find((o) => o.id === value) ?? null;
  const shown = options.filter((o) => matchesPickerQuery(o, q));
  const choose = (next: string | null) => {
    onChange(next);
    setOpen(false);
    setQ("");
  };
  return (
    <>
      <button
        id={id}
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
        className={cn("flex h-9 min-w-[12rem] items-center gap-2 rounded-md border bg-background px-3 text-left text-sm hover:bg-accent/40 disabled:opacity-50", triggerClassName)}
      >
        {label ? <span className="text-xs text-muted-foreground">{label}</span> : null}
        <span className={cn("min-w-0 flex-1 truncate", !selected && "text-muted-foreground")}>
          {selected ? selected.label : (noneLabel ?? "Seç...")}
        </span>
        <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex max-h-[80vh] max-w-md flex-col">
          <DialogHeader className="shrink-0">
            <DialogTitle>{title}</DialogTitle>
            {description ? <DialogDescription>{description}</DialogDescription> : null}
          </DialogHeader>
          {options.length > 8 ? (
            <div className="relative shrink-0">
              <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input placeholder="Ara..." value={q} onChange={(e) => setQ(e.target.value)} className="h-9 pl-8 text-sm" autoFocus />
            </div>
          ) : null}
          <ul className="min-h-0 flex-1 divide-y overflow-auto rounded-md border">
            {noneLabel ? <Row selected={!value} label={noneLabel} dimmed onClick={() => choose(null)} /> : null}
            {shown.map((o) => (
              <Row key={o.id} selected={o.id === value} label={o.label} sub={o.sub} onClick={() => choose(o.id)} />
            ))}
            {shown.length === 0 ? (
              <li className="p-4 text-center text-xs italic text-muted-foreground">{q.trim() ? `"${q}" eşleşmedi.` : (emptyLabel ?? "Kayıt yok.")}</li>
            ) : null}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  );
}

function Row({ selected, label, sub, dimmed, onClick }: { selected: boolean; label: string; sub?: string | null; dimmed?: boolean; onClick: () => void }) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className={cn("flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-accent/50", selected && "bg-primary/10")}
      >
        <div className="min-w-0 flex-1">
          <div className={cn("truncate", dimmed && !selected && "italic text-muted-foreground")}>{label}</div>
          {sub ? <div className="truncate text-[11px] text-muted-foreground">{sub}</div> : null}
        </div>
        {selected ? <Check className="h-4 w-4 shrink-0 text-primary" /> : null}
      </button>
    </li>
  );
}
