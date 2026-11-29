// Makine Hataları — tezgâh ÇOKLU seçici: düğme doğrudan pencere açar (combobox yok). Seçim pencerede
// taslak olarak tutulur, "Uygula" ile URL'e yazılır; "Tümü" seçimin yokluğudur (boş liste).
// Seçenekler raporun kendi `meta.secenekler.sourceMachineId`inden gelir (süzgeçten bağımsız).
import { useState } from "react";
import { ChevronsUpDown, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { matchesPickerQuery, type ListPickerOption } from "@/components/forms/ListPickerModal";
import { cn } from "@/lib/utils";
import { pickerSummary } from "./machineDefects";

interface Props {
  value: string[];
  onChange: (ids: string[]) => void;
  options: readonly ListPickerOption[];
}

export function MachineMultiPickerModal({ value, onChange, options }: Props) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string[]>(value);
  const [q, setQ] = useState("");
  const shown = options.filter((o) => matchesPickerQuery(o, q));
  const chosen = new Set(draft);
  const openPicker = () => {
    setDraft(value);
    setQ("");
    setOpen(true);
  };
  const toggle = (id: string) => setDraft((d) => (d.includes(id) ? d.filter((x) => x !== id) : [...d, id]));
  const apply = () => {
    onChange(draft);
    setOpen(false);
  };
  return (
    <>
      <button
        type="button"
        onClick={openPicker}
        aria-label="Tezgâh seç"
        className={cn("flex h-7 w-36 items-center gap-1.5 rounded-md border bg-background px-2 text-left text-xs hover:bg-accent/40", value.length > 0 && "border-primary/60")}
      >
        <span className="text-muted-foreground">Tezgâh</span>
        <span className={cn("min-w-0 flex-1 truncate", value.length === 0 && "text-muted-foreground")}>{pickerSummary(value, options)}</span>
        <ChevronsUpDown className="h-3 w-3 shrink-0 text-muted-foreground" />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex max-h-[80vh] max-w-md flex-col">
          <DialogHeader className="shrink-0">
            <DialogTitle>Tezgâh seç</DialogTitle>
            <DialogDescription>Birden çok tezgâh seçebilirsiniz; hiçbiri seçilmezse bütün tezgâhlar gösterilir.</DialogDescription>
          </DialogHeader>
          <div className="relative shrink-0">
            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input placeholder="Tezgâh adı ya da kodu" value={q} onChange={(e) => setQ(e.target.value)} className="h-9 pl-8 text-sm" autoFocus />
          </div>
          <ul className="min-h-0 flex-1 divide-y overflow-auto rounded-md border">
            {shown.map((o) => (
              <li key={o.id}>
                <label className="flex cursor-pointer items-center gap-2 px-3 py-2 text-sm hover:bg-accent/50">
                  <Checkbox checked={chosen.has(o.id)} onCheckedChange={() => toggle(o.id)} />
                  <span className="min-w-0 flex-1 truncate">{o.label}</span>
                  {o.sub ? <span className="shrink-0 text-[11px] text-muted-foreground">{o.sub}</span> : null}
                </label>
              </li>
            ))}
            {shown.length === 0 ? (
              <li className="p-4 text-center text-xs italic text-muted-foreground">
                {q.trim() ? `"${q}" ile eşleşen tezgâh yok.` : "Bu dönemde tezgâhı girilmiş top yok."}
              </li>
            ) : null}
          </ul>
          <DialogFooter className="shrink-0 items-center gap-2 sm:justify-between">
            <span className="text-xs text-muted-foreground">{draft.length === 0 ? "Bütün tezgâhlar" : `${draft.length} tezgâh seçili`}</span>
            <div className="flex gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setDraft([])} disabled={draft.length === 0}>Temizle</Button>
              <Button type="button" size="sm" onClick={apply}>Uygula</Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
