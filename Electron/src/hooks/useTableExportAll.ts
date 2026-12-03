import { useState } from "react";
import type { Table } from "@tanstack/react-table";
import { toast } from "sonner";
import {
  exportListName,
  exportTableToCsv,
  exportTableToPdf,
  exportTableToXlsx,
} from "@/lib/table-export";
import {
  useTableExportChoice,
  type ExportColumnChoice,
} from "@/components/data-table/ExportColumnsDialog";
import { useExportRange } from "./useExportRange";

/**
 * "Tümünü İndir" — aktif filtreye uyan SUNUCUDAKİ tüm kayıtları çekip PDF/Excel/CSV
 * yazar. `DataTableTools` ile AYNI işi yapar; bu hook, indirmeyi araç menüsünde değil
 * kendi düğmesinde (ör. sayfalama çubuğunda `ExportMenu`) gösteren sayfalar içindir.
 * İki yerde ayrı ayrı yazılmıştı; ayrışınca "aynı listeden iki farklı dosya" olurdu.
 * Sütunlar: hatırlanan dışa aktarım seçimi (yoksa ekrandakiler); `columnChoice`
 * `ExportMenu`'ya verilince menüde "Sütunları seç…" çıkar.
 */
export function useTableExportAll<T>(opts: {
  table: Table<T>;
  fetchAll: (onProgress?: (loaded: number, total?: number) => void) => Promise<T[]>;
  /** Dosya adı tabanı (ör. "Envanter"). Tarih/aralık damgası otomatik eklenir. */
  name: string;
}): {
  /** İndirme sürerken "N / ~T indiriliyor…" — `ExportMenu.busyLabel`'a verilir. */
  busyLabel: string | undefined;
  onPdf: (columnIds?: string[]) => Promise<void>;
  onExcel: (columnIds?: string[]) => Promise<void>;
  onCsv: (columnIds?: string[]) => Promise<void>;
  /** `ExportMenu.columnChoice`'a verilir. */
  columnChoice: ExportColumnChoice;
} {
  const [progress, setProgress] = useState<{ loaded: number; total?: number } | null>(null);
  const range = useExportRange();
  const columnChoice = useTableExportChoice(opts.table, opts.name);

  const run = async (kind: "pdf" | "xlsx" | "csv", columnIds?: string[]): Promise<void> => {
    const ids = columnIds ?? columnChoice.selectedIds;
    setProgress(null);
    try {
      const rows = await opts.fetchAll((loaded, total) => setProgress({ loaded, total }));
      if (rows.length === 0) {
        toast.info("İndirilecek kayıt yok.");
        return;
      }
      const filename = exportListName(opts.name, { range });
      if (kind === "pdf") await exportTableToPdf(opts.table, rows, filename, ids);
      else if (kind === "csv") await exportTableToCsv(opts.table, rows, filename, ids);
      else await exportTableToXlsx(opts.table, rows, filename, ids);
    } catch {
      toast.error("İndirme hazırlanamadı.");
    } finally {
      setProgress(null);
    }
  };

  return {
    busyLabel: progress
      ? `${progress.loaded.toLocaleString("tr-TR")}${
          progress.total ? ` / ~${progress.total.toLocaleString("tr-TR")}` : ""
        } indiriliyor…`
      : undefined,
    onPdf: (ids) => run("pdf", ids),
    onExcel: (ids) => run("xlsx", ids),
    onCsv: (ids) => run("csv", ids),
    columnChoice,
  };
}
