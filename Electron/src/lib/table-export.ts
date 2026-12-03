import type { Column, RowData, Table } from "@tanstack/react-table";
import {
  exportRowsToCsv,
  exportRowsToPdf,
  exportRowsToXlsx,
  buildCsvContent,
  type ExportColumn,
} from "./list-export";
import {
  loadExportSelection,
  resolveExportSelection,
  type ExportColumnOption,
} from "./export-columns";

// TanStack tablosunun dışa aktarım ADAPTÖRÜ. Üretimin kendisi `list-export.ts`te —
// tablosuz ekranlar (kullanıcılar, cihazlar, yetenek matrisi…) aynı motoru kullanır;
// iki ayrı üretici olsaydı aynı listenin PDF'i ile Excel'i zamanla ayrışırdı.

// Kolon meta'sını genişlet: dışa aktarma için özel değer + okunur etiket + toplanabilirlik.
declare module "@tanstack/react-table" {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface ColumnMeta<TData extends RowData, TValue> {
    /** CSV/etiket için okunur sütun adı (header bir bileşense). */
    label?: string;
    /** Sütun başlığının BALONCUĞU (üstüne gelince ve klavyeyle odaklanınca açılır; `DataTable` başlığı çizer).
     *  Tek, düz, tam cümle; örnek sayı içerir. Dışa aktarıma girmez. */
    description?: string;
    /** Türetilmiş/iç içe kolonlar için dışa aktarma değeri. */
    exportValue?: (row: TData) => unknown;
    /** true → Excel'de gerçek SAYI olarak yazılır + altına TOPLAM satırına eklenir
     *  (metre/kg/adet gibi). Diğer kolonlar metin. */
    summable?: boolean;
    /** Kolonun hemen ardına eklenen YALNIZ-EXPORT sütunlar (ör. "İE sayısı") —
     *  ekranda rozet içinde duran sayının dosyada ayrı, süzülebilir sütunu. */
    exportExtra?: { label: string; value: (row: TData) => unknown; summable?: boolean }[];
  }
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  interface TableMeta<TData extends RowData> {
    /** Dışa aktarım sütun seçiminin hatırlandığı tablo kimliği (`useDataTable` → `queryKey`,
     *  sütun görünürlüğü/kalıcı süzgeçle AYNI anahtar). */
    exportKey?: string;
  }
}

/** Sütun için insan-okunur etiket: meta.label → string header → id. */
export function columnLabel<T>(col: Column<T, unknown>): string {
  const label = col.columnDef.meta?.label;
  if (label) return label;
  const h = col.columnDef.header;
  if (typeof h === "string" && h.trim()) return h;
  return col.id;
}

/** Ham nesneden (TanStack Row DEĞİL) bir kolonun HAM değeri: meta.exportValue →
 *  accessorFn (accessorKey de buna dönüşür) → düz alan. Metne/sayıya çevirmeyi
 *  `list-export` yapar (tek yerde). */
function rawCellValue<T>(col: Column<T, unknown>, original: T): unknown {
  const exportValue = col.columnDef.meta?.exportValue;
  if (exportValue) return exportValue(original);
  if (col.accessorFn) {
    try {
      return col.accessorFn(original, 0);
    } catch {
      /* accessor patlarsa düz alana düş */
    }
  }
  return (original as Record<string, unknown>)?.[col.id];
}

const isDataColumn = <T,>(c: Column<T, unknown>) => c.id !== "select" && c.id !== "actions";

/** Dışa aktarılabilir TÜM kolonlar (ekranda gizliler dahil, select/actions hariç), EKRAN sırasıyla. */
function allExportCols<T>(table: Table<T>): Column<T, unknown>[] {
  // getAllLeafColumns kullanıcının sütun sırasını (columnOrder) uygular.
  return table.getAllLeafColumns().filter(isDataColumn);
}

/** Sütun seçim listesi (ekran sırası) — "Dışa aktarılacak sütunlar" modalı. */
export function tableExportOptions<T>(table: Table<T>): ExportColumnOption[] {
  return allExportCols(table).map((c) => ({ id: c.id, label: columnLabel(c) }));
}

/** Ekranda görünen dışa aktarılabilir kolon kimlikleri. */
export function tableVisibleExportIds<T>(table: Table<T>): string[] {
  return table.getVisibleLeafColumns().filter(isDataColumn).map((c) => c.id);
}

/** Seçimin hatırlandığı anahtar: tablonun kalıcı kimliği; yoksa dosya adı tabanı; ikisi de yoksa null. */
export function tableExportKey<T>(table: Table<T>, fallbackName?: string): string | null {
  const key = table.options.meta?.exportKey;
  if (key) return `t:${key}`;
  return fallbackName ? `n:${fallbackName}` : null;
}

/** Bu tablo için bugün geçerli dışa aktarım seçimi (hatırlanan → ekrandakiler). */
export function resolveTableExportIds<T>(table: Table<T>, fallbackName?: string): string[] {
  return resolveExportSelection(
    tableExportOptions(table),
    tableVisibleExportIds(table),
    loadExportSelection(tableExportKey(table, fallbackName)),
  );
}

/** Dışa aktarılacak kolonlar. `columnIds` verilirse o küme (ekran sırasıyla, gizliler dahil);
 *  verilmezse tablonun hatırlanan seçimi, o da yoksa görünür kolonlar. */
function tableExportCols<T>(table: Table<T>, columnIds?: string[]): Column<T, unknown>[] {
  const ids = columnIds ?? (table.options.meta?.exportKey ? resolveTableExportIds(table) : null);
  if (!ids) return table.getVisibleLeafColumns().filter(isDataColumn);
  const set = new Set(ids);
  return allExportCols(table).filter((c) => set.has(c.id));
}

/** Seçili TanStack kolonları → motorun anladığı sütun tarifleri. */
function toExportColumns<T>(table: Table<T>, columnIds?: string[]): ExportColumn<T>[] {
  return tableExportCols(table, columnIds).flatMap((c) => [
    {
      label: columnLabel(c),
      value: (row: T) => rawCellValue(c, row),
      summable: Boolean(c.columnDef.meta?.summable),
    },
    ...(c.columnDef.meta?.exportExtra ?? []).map((x) => ({
      label: x.label,
      value: x.value,
      summable: Boolean(x.summable),
    })),
  ]);
}

/** yyyy-MM-dd (dosya adına eklenen, sıralanabilir tarih damgası). */
function dateStamp(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/** ISO an → yyyy-MM-dd (YEREL gün). Filtre sınırları yerel 00:00/23:59 olarak
 *  gönderiliyor (`useReportDateRange` sözleşmesi) — UTC'ye çevirmek dosya adında
 *  günü kaydırırdı. Çözülemezse null (ad damgasız kalır, indirme düşmez). */
function isoToDayLabel(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : dateStamp(d);
}

/**
 * İndirilen liste dosya adı — içeriği belli eden ad + tarih damgası.
 * `range` verilirse damga İNDİRME günü değil VERİNİN dönemidir ("Siparişler
 * 2026-08-01_2026-08-19"): elden ele dolaşan dosyada asıl soru "bu hangi döneme
 * ait", "ne zaman indirildi" değil. Aralık yoksa eski davranış (indirme günü).
 */
export function exportListName(
  base: string,
  opts?: { selected?: boolean; range?: { from?: string | null; to?: string | null } },
): string {
  const from = isoToDayLabel(opts?.range?.from);
  const to = isoToDayLabel(opts?.range?.to);
  const stamp = from || to ? `${from ?? "…"}_${to ?? "…"}` : dateStamp();
  return `${base || "Liste"}${opts?.selected ? " (seçili)" : ""} ${stamp}`;
}

/**
 * Verilen satırları (ham T[]) GERÇEK .xlsx olarak indirir (biçimli tek sayfa) —
 * görünür sütunlar. summable kolonlar SAYI olarak yazılır (formatlı, Excel'de
 * toplanabilir) + en altta kalın TOPLAM satırı. `rows` çağıranca belirlenir:
 * "yüklenenler", "seçili" veya (fetchAll ile) "filtreye uyan TÜM kayıtlar".
 */
export async function exportTableToXlsx<T>(
  table: Table<T>,
  rows: T[],
  filename = "tablo",
  columnIds?: string[],
): Promise<void> {
  await exportRowsToXlsx(toExportColumns(table, columnIds), rows, filename);
}

/**
 * Verilen satırları (ham T[]) yazdırılabilir A4-yatay PDF tablosu olarak kaydeder
 * (Electron printToPDF → kaydet dialoğu). Görünür sütunlar + başlık + summable
 * kolonlarda TOPLAM satırı. Çok büyük listelerde Excel tercih edilmeli (PDF ağır).
 */
export async function exportTableToPdf<T>(
  table: Table<T>,
  rows: T[],
  filename = "tablo",
  columnIds?: string[],
): Promise<boolean> {
  return exportRowsToPdf(toExportColumns(table, columnIds), rows, filename);
}

/** Verilen satırları .csv olarak kaydeder (; ayraç + ondalık virgül + BOM). */
export async function exportTableToCsv<T>(
  table: Table<T>,
  rows: T[],
  filename = "tablo",
  columnIds?: string[],
): Promise<boolean> {
  return exportRowsToCsv(toExportColumns(table, columnIds), rows, filename);
}

/** CSV metni (dosyaya yazmadan) — test/önizleme için. */
export function buildCsv<T>(table: Table<T>, rows: T[], columnIds?: string[]): string {
  return buildCsvContent(toExportColumns(table, columnIds), rows);
}
