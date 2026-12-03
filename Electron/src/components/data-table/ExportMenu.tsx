import { useState, type ReactNode } from "react";
import { Download, FileSpreadsheet, FileText, FileType2, ChevronDown, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  ExportColumnsDialog,
  ExportColumnsMenuItem,
  type ExportColumnChoice,
  type ExportKind,
} from "./ExportColumnsDialog";

/** İndirme aksiyonu; `columnIds` yalnız "Sütunları seç…" modalından gelir (yoksa hatırlanan seçim). */
type ExportAction = (columnIds?: string[]) => unknown;

/** Tek seferde tek indirme; çalışırken düğme pasif. */
function useBusyRun() {
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => unknown) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

interface ExportMenuProps {
  label?: string;
  /** Verilirse listenin BAŞINA "Yazdır" maddesi eklenir (kağıt çıktı). */
  onPrint?: () => unknown;
  onPdf: ExportAction;
  onExcel: ExportAction;
  /** Verilirse listeye "CSV" maddesi eklenir (; ayraçlı, Türkçe Excel uyumlu). */
  onCsv?: ExportAction;
  /** Verilirse menüye "Sütunları seç…" girer: dosyaya girecek sütunlar modalda seçilir. */
  columnChoice?: ExportColumnChoice;
  disabled?: boolean;
  size?: "sm" | "default";
  variant?: "outline" | "default" | "secondary";
  align?: "start" | "end";
  /** Çalışırken "İndiriliyor…" yerine gösterilecek metin (ör. "12.500 / ~30.000").
   *  Büyük "tümünü indir"de ilerleme için — çağıran reaktif olarak günceller. */
  busyLabel?: string;
  /** Tetikleyici ikonu (varsayılan indirme oku) — aynı çubuktaki başka bir export
   *  menüsünden görsel olarak ayrışmak için. */
  icon?: ReactNode;
  /** Tetikleyici tooltip'i — iki export menüsü yan yanaysa hangisinin ne indirdiğini
   *  söyler (etiketler kısa olmak zorunda). */
  title?: string;
  /** Aksiyonların ALTINA ayraçla eklenen ek maddeler (ör. opt-in onay kutusu). */
  footer?: ReactNode;
}

/**
 * "İndir ▾" → format seçimi (PDF / Excel, opsiyonel Yazdır). Seçilen aksiyonun
 * callback'ini çağırır; İKİSİNİ BİRDEN indirmez (kullanıcı her seferinde seçer).
 * Callback async olabilir; çalışırken buton "İndiriliyor…" ve pasif olur.
 */
export function ExportMenu({
  label = "İndir",
  onPrint,
  onPdf,
  onExcel,
  onCsv,
  disabled,
  size = "sm",
  variant = "outline",
  align = "end",
  busyLabel,
  icon,
  title,
  footer,
  columnChoice,
}: ExportMenuProps) {
  const { busy, run } = useBusyRun();
  const [pickerOpen, setPickerOpen] = useState(false);
  return (
    <>
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          size={size}
          variant={variant}
          className="gap-1.5"
          disabled={disabled || busy}
          title={title}
        >
          {icon ?? <Download className="h-4 w-4" />} {busy ? busyLabel ?? "İndiriliyor…" : label}
          <ChevronDown className="h-3.5 w-3.5 opacity-60" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align={align}>
        {onPrint && (
          <DropdownMenuItem onSelect={() => void run(onPrint)} className="gap-2">
            <Printer className="h-4 w-4" /> Yazdır
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={() => void run(() => onPdf())} className="gap-2">
          <FileText className="h-4 w-4 text-destructive" /> PDF{onPrint ? " indir" : ""}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void run(() => onExcel())} className="gap-2">
          <FileSpreadsheet className="h-4 w-4 text-success" /> Excel{onPrint ? " indir" : ""}
        </DropdownMenuItem>
        {onCsv && (
          <DropdownMenuItem onSelect={() => void run(() => onCsv())} className="gap-2">
            <FileType2 className="h-4 w-4 text-muted-foreground" /> CSV{onPrint ? " indir" : ""}
          </DropdownMenuItem>
        )}
        {columnChoice && (
          <>
            <DropdownMenuSeparator />
            <ExportColumnsMenuItem choice={columnChoice} onOpen={() => setPickerOpen(true)} />
          </>
        )}
        {footer && (
          <>
            <DropdownMenuSeparator />
            {footer}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
    {columnChoice && (
      <ExportColumnsDialog
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        choice={columnChoice}
        formats={onCsv ? ["xlsx", "pdf", "csv"] : ["xlsx", "pdf"]}
        onExport={(kind, ids) => {
          const fn = ({ xlsx: onExcel, pdf: onPdf, csv: onCsv } as Record<ExportKind, ExportAction | undefined>)[kind];
          if (fn) void run(() => fn(ids));
        }}
      />
    )}
    </>
  );
}
