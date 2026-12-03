import { useEffect, useMemo, useState } from "react";
import { Columns3, FileSpreadsheet, FileText, FileType2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { InfoHint } from "@/components/ui/info-hint";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  clearExportSelection,
  loadExportSelection,
  resolveExportSelection,
  saveExportSelection,
  type ExportColumnOption,
} from "@/lib/export-columns";
import { tableExportKey, tableExportOptions, tableVisibleExportIds } from "@/lib/table-export";
import { cn } from "@/lib/utils";
import type { Table } from "@tanstack/react-table";

export type ExportKind = "xlsx" | "pdf" | "csv";

/**
 * Dışa aktarım sütun seçimi — menülere verilen tek paket. Ekrandaki sütun görünürlüğünden
 * BAĞIMSIZDIR: burada çıkarılan sütun ekranda kalır, ekranda gizli sütun buradan seçilebilir.
 */
export interface ExportColumnChoice {
  /** Seçilebilir TÜM sütunlar, ekran sırasıyla. */
  options: ExportColumnOption[];
  /** Ekranda görünenler — verilirse "Ekrandakiler" kısayolu çıkar. */
  visibleIds?: string[];
  /** Bugün geçerli seçim (hatırlanan → ekrandakiler). */
  selectedIds: string[];
  /** Kayıtlı özel seçim var mı? Yoksa seçim ekranı İZLER (ekranda açılan sütun dosyaya girer). */
  hasSaved: boolean;
  /** Seçimi hatırlar (localStorage). */
  save: (ids: string[]) => void;
  /** Kayıtlı seçimi siler → ekranı izle kipi. */
  clear: () => void;
}

/** Tablo başına hatırlanan seçim. `storageKey` null ise hatırlanmaz (her açılışta ekrandakiler). */
export function useExportColumnChoice(
  storageKey: string | null,
  options: ExportColumnOption[],
  visibleIds?: string[],
): ExportColumnChoice {
  const [version, setVersion] = useState(0);
  const optionsSig = options.map((o) => `${o.id}\u0001${o.label}`).join("\u0002");
  const visibleSig = visibleIds?.join("\u0002") ?? "";
  const { selectedIds, hasSaved } = useMemo(() => {
    const stored = loadExportSelection(storageKey);
    return { selectedIds: resolveExportSelection(options, visibleIds, stored), hasSaved: stored != null };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- imza dizeleri dizilerin içeriğini temsil eder
  }, [storageKey, optionsSig, visibleSig, version]);
  return {
    options,
    visibleIds,
    selectedIds,
    hasSaved,
    save: (ids) => {
      saveExportSelection(storageKey, ids);
      setVersion((v) => v + 1);
    },
    clear: () => {
      clearExportSelection(storageKey);
      setVersion((v) => v + 1);
    },
  };
}

/** TanStack tablosu için seçim: anahtar `useDataTable` kimliği (yoksa dosya adı tabanı). */
export function useTableExportChoice<T>(table: Table<T>, fallbackName?: string): ExportColumnChoice {
  return useExportColumnChoice(
    tableExportKey(table, fallbackName),
    tableExportOptions(table),
    tableVisibleExportIds(table),
  );
}

/** Menü maddesi: "Sütunları seç…" — sayaç "(8 / 12)" YALNIZ kayıtlı özel seçim varken. */
export function ExportColumnsMenuItem({
  choice,
  onOpen,
}: {
  choice: ExportColumnChoice;
  onOpen: () => void;
}) {
  return (
    <DropdownMenuItem
      className="gap-2"
      title="Dosyaya girecek sütunları seçin (ekrandaki sütunlar değişmez)"
      onSelect={onOpen}
    >
      <Columns3 className="h-4 w-4 text-muted-foreground" /> Sütunları seç…
      {choice.hasSaved && (
        <span className="ml-auto pl-3 text-xs tabular-nums text-muted-foreground">
          {choice.selectedIds.length} / {choice.options.length}
        </span>
      )}
    </DropdownMenuItem>
  );
}

const KIND_META: Record<ExportKind, { label: string; icon: React.ReactNode }> = {
  xlsx: { label: "Excel", icon: <FileSpreadsheet className="h-4 w-4 text-success" /> },
  pdf: { label: "PDF", icon: <FileText className="h-4 w-4 text-destructive" /> },
  csv: { label: "CSV", icon: <FileType2 className="h-4 w-4 text-muted-foreground" /> },
};

function FormatPicker({
  formats,
  value,
  onChange,
}: {
  formats: ExportKind[];
  value: ExportKind;
  onChange: (k: ExportKind) => void;
}) {
  return (
    <div className="flex items-center gap-2" role="radiogroup" aria-label="Biçim">
      <span className="text-sm text-muted-foreground">Biçim</span>
      {formats.map((k) => (
        <Button
          key={k}
          type="button"
          size="sm"
          role="radio"
          aria-checked={value === k}
          variant={value === k ? "secondary" : "ghost"}
          className={cn("h-7 gap-1.5", value === k && "ring-1 ring-border")}
          onClick={() => onChange(k)}
        >
          {KIND_META[k].icon} {KIND_META[k].label}
        </Button>
      ))}
    </div>
  );
}

/**
 * "Dışa aktarılacak sütunlar" — onay kutulu liste + biçim + "Aktar". Aktar seçimi hatırlar
 * ve indirmeyi başlatır. En az bir sütun zorunlu.
 */
export function ExportColumnsDialog({
  open,
  onOpenChange,
  choice,
  formats = ["xlsx", "pdf", "csv"],
  onExport,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  choice: ExportColumnChoice;
  formats?: ExportKind[];
  onExport: (kind: ExportKind, columnIds: string[]) => unknown;
}) {
  const [picked, setPicked] = useState<Set<string>>(() => new Set(choice.selectedIds));
  /**
   * "Ekranı izle" kipi: Aktar KAYDETMEZ, kayıtlı seçimi SİLER — sonraki indirmeler ekranda
   * o an ne varsa onu alır (sonradan açılan / kodda eklenen sütun dahil). "Ekrandakiler"e
   * basınca ya da hiç kayıt yokken açılınca başlar; elle işaret/Tümü özel seçime geçirir.
   */
  const [followScreen, setFollowScreen] = useState(!choice.hasSaved && choice.visibleIds != null);
  const [kind, setKind] = useState<ExportKind>(formats[0] ?? "xlsx");
  // Her açılışta hatırlanan seçimden başla (vazgeçilen değişiklik bir sonrakine taşınmaz).
  useEffect(() => {
    if (open) {
      setPicked(new Set(choice.selectedIds));
      setFollowScreen(!choice.hasSaved && choice.visibleIds != null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- yalnız açılış anı
  }, [open]);

  const toggle = (id: string, on: boolean) => {
    setFollowScreen(false);
    setPicked((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  };
  const ordered = choice.options.filter((o) => picked.has(o.id)).map((o) => o.id);
  const submit = () => {
    if (ordered.length === 0) return;
    if (followScreen) choice.clear();
    else choice.save(ordered);
    onOpenChange(false);
    void onExport(kind, ordered);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <div className="flex items-center gap-1.5">
            <DialogTitle>Dışa aktarılacak sütunlar</DialogTitle>
            <InfoHint text="Seçiminiz bu liste için hatırlanır. Ekrandaki sütunlar değişmez." />
          </div>
          <DialogDescription className="sr-only">
            Seçiminiz bu liste için hatırlanır. Ekrandaki sütunlar değişmez.
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7"
            onClick={() => {
              setFollowScreen(false);
              setPicked(new Set(choice.options.map((o) => o.id)));
            }}
          >
            Tümü
          </Button>
          {choice.visibleIds && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              aria-pressed={followScreen}
              className={cn("h-7", followScreen && "border-primary bg-primary/10 font-medium text-primary hover:bg-primary/15")}
              onClick={() => {
                setFollowScreen(true);
                setPicked(new Set(choice.visibleIds));
              }}
            >
              Ekrandakiler
            </Button>
          )}
          {choice.visibleIds && (
            <InfoHint text="Ekrandakiler seçiliyken seçim kaydedilmez; dosya her seferinde ekranda görünen sütunları alır." />
          )}
          <span className="ml-auto text-xs tabular-nums text-muted-foreground">
            {ordered.length} / {choice.options.length} sütun
          </span>
        </div>
        <ul className="max-h-72 space-y-0.5 overflow-y-auto rounded-md border p-1" aria-label="Sütunlar">
          {choice.options.map((o) => (
            <li key={o.id}>
              <label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent">
                <Checkbox
                  checked={picked.has(o.id)}
                  onCheckedChange={(v) => toggle(o.id, Boolean(v))}
                  aria-label={o.label}
                />
                <span className="truncate">{o.label}</span>
              </label>
            </li>
          ))}
        </ul>
        <FormatPicker formats={formats} value={kind} onChange={setKind} />
        <DialogFooter className="items-center gap-2">
          {ordered.length === 0 && (
            <span className="mr-auto text-xs text-destructive">En az bir sütun seçin.</span>
          )}
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Vazgeç
          </Button>
          <Button type="button" disabled={ordered.length === 0} onClick={submit}>
            Aktar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
