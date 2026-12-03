import { ExportMenu } from "./ExportMenu";
import { useExportColumnChoice } from "./ExportColumnsDialog";
import { exportRowsToCsv, exportRowsToPdf, exportRowsToXlsx, type ExportColumn } from "@/lib/list-export";
import { exportListName } from "@/lib/table-export";
import { useExportRange } from "@/hooks/useExportRange";

/**
 * TanStack tablosu OLMAYAN ekranlar için "İndir ▾" (PDF / Excel / CSV).
 * Kullanım: sütunları tarif et, elindeki satırları ver.
 *
 *   <ListExportMenu name="Kullanıcılar" rows={users} columns={USER_EXPORT_COLUMNS} />
 *
 * ⚠️ `rows` EKRANDA GÖRÜNEN satırlardır — sayfalı/sonsuz kaydırmalı bir listede
 * yalnız yüklenenler iner. Sunucudaki tümü gerekiyorsa çağıran önce hepsini
 * çeker (bkz. `useTableExportAll`), yoksa kullanıcı eksik dosya indirdiğini
 * fark etmez.
 */
export function ListExportMenu<T>({
  rows,
  columns,
  name,
  label = "İndir",
  notes,
  disabled,
  size,
  variant,
  title,
}: {
  rows: T[];
  columns: ExportColumn<T>[];
  /** Dosya adı tabanı (ör. "Kullanıcılar"). Tarih/aralık damgası otomatik eklenir. */
  name: string;
  label?: string;
  /** Tablonun altına yazılan bağlam notları (Excel + PDF) — "bu rakam neyi kapsar". */
  notes?: string[];
  disabled?: boolean;
  size?: "sm" | "default";
  variant?: "outline" | "default" | "secondary";
  title?: string;
}) {
  const range = useExportRange();
  const filename = () => exportListName(name, { range });
  // Tablosuz listede sütun kimliği = etiket; "ekrandaki" ayrımı yok (hepsi listede).
  const choice = useExportColumnChoice(
    `l:${name}`,
    columns.map((c) => ({ id: c.label, label: c.label })),
  );
  const pick = (ids?: string[]) => {
    const set = new Set(ids ?? choice.selectedIds);
    return columns.filter((c) => set.has(c.label));
  };
  return (
    <ExportMenu
      label={label}
      size={size ?? "sm"}
      variant={variant ?? "outline"}
      disabled={disabled || rows.length === 0}
      title={title ?? (rows.length === 0 ? "İndirilecek kayıt yok" : undefined)}
      onPdf={(ids) => exportRowsToPdf(pick(ids), rows, filename(), notes)}
      onExcel={(ids) => exportRowsToXlsx(pick(ids), rows, filename(), notes)}
      onCsv={(ids) => exportRowsToCsv(pick(ids), rows, filename())}
      columnChoice={choice}
    />
  );
}
