// =============================================================================
// MAKİNE HATALARI (Operasyon) — servis + SAF mantık (sıralama, dönem ön ayarı, süzgeç ↔ URL ↔ istek)
// =============================================================================
// Veri Makine Karnesi'nin ucundan gelir (`GET /api/reports/quality/source-machine`, aynı rapor kapısı
// ve `report:quality`); süzme SUNUCUDA (tezgâh · tür · yalnız sorunlu · arama), özet şeridi aynı
// cevabın `ozet`i (liste ile tek evren). Liste tamdır (tezgâh sayısı kadar, sayfasız): SIRALAMA
// istemcide yapılır — yeniden istek atmadan başlığa tıklanır. Son hareketler ayrı uçtan, cursor'lu.
// =============================================================================
import { reportsClient } from "@/pages/Reports/_services/reportsClient";
import { backWindowIso, endOfDayIso, startOfDayIso, toYmd } from "@/pages/Reports/_lib/report-date";
import type { SourceMachineDefectCount, SourceMachineReport, SourceMachineRow } from "@/pages/Reports/Quality/sourceMachine";
import type { ReportAxisOption } from "@/pages/Reports/_services/types";

/** Seçici seçeneği (`ListPickerOption` ile aynı biçim; bileşen içe aktarmadan saf kalsın). */
export interface PickerOption { id: string; label: string; sub?: string | null }

export const MACHINE_DEFECTS_REPORT_KEY = "quality/source-machine" as const;

// ── Servis ────────────────────────────────────────────────────────────────────
export type MachineEventType = "KK1" | "HATA";
export interface MachineEvent {
  tur: MachineEventType;
  id: string;
  at: string;
  rollId: string;
  barkod: string | null;
  /** KK1: giriş metresi · HATA: hatanın metre noktası. */
  metre: number;
  sorunlar: string[];
  istasyon: string | null;
  kullanici: string | null;
}
export interface MachineEventsPage {
  items: MachineEvent[];
  nextCursor: string | null;
}
type Params = Record<string, string | undefined>;

export const machineDefectsApi = {
  list: (p: Params) => reportsClient.get<SourceMachineReport>(MACHINE_DEFECTS_REPORT_KEY, p),
  events: (rowKey: string, p: Params) =>
    reportsClient.get<MachineEventsPage>(`${MACHINE_DEFECTS_REPORT_KEY}/${encodeURIComponent(rowKey)}/events`, p),
};

// ── Süzgeç ↔ URL ↔ istek ──────────────────────────────────────────────────────
export interface MachineDefectFilters {
  machineIds: string[];
  defectTypeId: string | null;
  onlyProblem: boolean;
  q: string;
}
/** URL anahtarları = sunucu sorgu anahtarları (tek sözlük). */
export const FILTER_PARAMS = { machines: "sourceMachineId", type: "defectTypeId", onlyProblem: "sorunlu", q: "q" } as const;

export function readFilters(sp: URLSearchParams): MachineDefectFilters {
  const csv = sp.get(FILTER_PARAMS.machines) ?? "";
  return {
    machineIds: csv.split(",").map((s) => s.trim()).filter(Boolean),
    defectTypeId: sp.get(FILTER_PARAMS.type) || null,
    onlyProblem: sp.get(FILTER_PARAMS.onlyProblem) === "true",
    q: sp.get(FILTER_PARAMS.q) ?? "",
  };
}

/** Süzgeci URL'e yazar; boş değer anahtarı tamamen düşürür ("Tümü" = seçimin yokluğu). */
export function writeFilters(sp: URLSearchParams, f: MachineDefectFilters): URLSearchParams {
  const next = new URLSearchParams(sp);
  const set = (k: string, v: string | null) => (v ? next.set(k, v) : next.delete(k));
  set(FILTER_PARAMS.machines, f.machineIds.join(","));
  set(FILTER_PARAMS.type, f.defectTypeId);
  set(FILTER_PARAMS.onlyProblem, f.onlyProblem ? "true" : null);
  set(FILTER_PARAMS.q, f.q.trim() || null);
  return next;
}

interface RangeParams { dateFrom?: string; dateTo?: string }

export function buildListParams(range: RangeParams, f: MachineDefectFilters): Params {
  return {
    ...range,
    sourceMachineId: f.machineIds.join(",") || undefined,
    defectTypeId: f.defectTypeId ?? undefined,
    sorunlu: f.onlyProblem ? "true" : undefined,
    q: f.q.trim() || undefined,
  };
}

export type EventView = "all" | "problem" | "kk1" | "hata";
export const EVENT_VIEWS: ReadonlyArray<{ key: EventView; label: string }> = [
  { key: "all", label: "Tümü" },
  { key: "problem", label: "Yalnız sorunlu" },
  { key: "kk1", label: "KK1 girişi" },
  { key: "hata", label: "Sonradan hata" },
];
export const EVENT_PAGE_SIZE = 30;

/** Yan panelin açılış görünümü: ana tabloda "yalnız sorunlu" açıksa panel de sorunlularla açılır. */
export const initialEventView = (f: Pick<MachineDefectFilters, "onlyProblem">): EventView => (f.onlyProblem ? "problem" : "all");

/**
 * Yan panel isteği — ana tablonun tür süzgecini taşır (tezgâh/arama satırın kendisidir). "Yalnız sorunlu"
 * yalnız KK1 girişlerini daraltır (sonradan hata zaten sorundur); KK1 görünümünde ana tablonun anahtarı da geçerlidir.
 */
export function buildEventParams(range: RangeParams, f: MachineDefectFilters, view: EventView, cursor?: string): Params {
  const problem = view === "problem" || (view === "kk1" && f.onlyProblem);
  return {
    ...range,
    limit: String(EVENT_PAGE_SIZE),
    cursor,
    tur: view === "kk1" || view === "hata" ? view : undefined,
    sorunlu: problem ? "true" : undefined,
    defectTypeId: f.defectTypeId ?? undefined,
  };
}

/** Son hareketler ucu anahtarı: makine kimliği, Belirtilmemiş → `unspecified`; "Makinesi bilinmiyor" tıklanamaz. */
export function eventRowKey(r: Pick<SourceMachineRow, "kind" | "machineId">): string | null {
  if (r.kind === "MACHINE") return r.machineId;
  return r.kind === "UNSPECIFIED" ? "unspecified" : null;
}

// ── Dönem ön ayarları ─────────────────────────────────────────────────────────
export type PeriodPreset = "today" | "week" | "30d";
export const PERIOD_PRESETS: ReadonlyArray<{ key: PeriodPreset; label: string }> = [
  { key: "today", label: "Bugün" },
  { key: "week", label: "Bu hafta" },
  { key: "30d", label: "Son 30 gün" },
];

/** Hafta pazartesi başlar (TR); "Son 30 gün" rapor hook'unun varsayılanıyla AYNI pencere. */
export function presetRange(kind: PeriodPreset, now = new Date()): { dateFrom: string; dateTo: string } {
  if (kind === "30d") return backWindowIso(30, now);
  const today = toYmd(now);
  if (kind === "today") return { dateFrom: startOfDayIso(today), dateTo: endOfDayIso(today) };
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  return { dateFrom: startOfDayIso(toYmd(monday)), dateTo: endOfDayIso(today) };
}

export function activePreset(dateFrom: string, dateTo: string, now = new Date()): PeriodPreset | null {
  return PERIOD_PRESETS.find((p) => {
    const r = presetRange(p.key, now);
    return r.dateFrom === dateFrom && r.dateTo === dateTo;
  })?.key ?? null;
}

// ── Sıralama ──────────────────────────────────────────────────────────────────
export type MachineSortKey =
  | "ad" | "hamTop" | "girisMetre" | "kk1SorunluTop" | "kk1SorunAdedi" | "kk1SorunOrani" | "hataliTop" | "hataOrani" | "sonSorunAt";
export interface MachineSort { key: MachineSortKey; dir: "asc" | "desc" }
export const DEFAULT_SORT: MachineSort = { key: "kk1SorunOrani", dir: "desc" };

const collator = new Intl.Collator("tr-TR", { numeric: true, sensitivity: "base" });
const KIND_ORDER = { MACHINE: 0, UNSPECIFIED: 1, UNKNOWN: 2 } as const;

function sortValue(r: SourceMachineRow, key: MachineSortKey): number | null {
  if (key === "ad") return null;
  if (key === "sonSorunAt") return r.sonSorunAt ? Date.parse(r.sonSorunAt) : null;
  return r[key];
}

/**
 * Tezgâhlar seçilen sütuna göre; boş (`null`) değer yöne bakmadan sona; eşitlikte ad sayı-duyarlı
 * (Tezgâh 2 < Tezgâh 10). Makinesiz satırlar (Belirtilmemiş, Makinesi bilinmiyor) her zaman en altta.
 */
export function sortMachineRows(rows: readonly SourceMachineRow[], sort: MachineSort): SourceMachineRow[] {
  const sign = sort.dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const k = KIND_ORDER[a.kind] - KIND_ORDER[b.kind];
    if (k !== 0) return k;
    if (sort.key === "ad") return sign * collator.compare(a.ad, b.ad);
    const va = sortValue(a, sort.key);
    const vb = sortValue(b, sort.key);
    if (va !== vb) {
      if (va === null) return 1;
      if (vb === null) return -1;
      return sign * (va - vb);
    }
    return collator.compare(a.ad, b.ad);
  });
}

/** Başlık tıklaması: aynı sütun → yön değişir; yeni sütun → ad artan, sayılar azalan başlar. */
export function toggleSort(cur: MachineSort, key: MachineSortKey): MachineSort {
  if (cur.key === key) return { key, dir: cur.dir === "asc" ? "desc" : "asc" };
  return { key, dir: key === "ad" ? "asc" : "desc" };
}

// ── Hücre özeti ───────────────────────────────────────────────────────────────
/** Birleşik tür kırılımı: KK1 gözlemi + sonradan hata aynı türde toplanır; adet azalan, eşitlikte ad; en sık `n`. */
export function topProblems(r: Pick<SourceMachineRow, "kk1SorunKirilimi" | "hataTipleri">, n = 5): SourceMachineDefectCount[] {
  const m = new Map<string, SourceMachineDefectCount>();
  for (const d of [...r.kk1SorunKirilimi, ...r.hataTipleri]) {
    const k = d.defectTypeId ?? `ad:${d.ad}`;
    m.set(k, { defectTypeId: d.defectTypeId, ad: d.ad, adet: (m.get(k)?.adet ?? 0) + d.adet });
  }
  return [...m.values()].sort((a, b) => b.adet - a.adet || collator.compare(a.ad, b.ad)).slice(0, n);
}

/** Tablonun "En sık sorun" hücresi; hiç yoksa `null`. */
export const topProblem = (r: Pick<SourceMachineRow, "kk1SorunKirilimi" | "hataTipleri">): SourceMachineDefectCount | null =>
  topProblems(r, 1)[0] ?? null;

/** Sıfır/boş hücre sönük çizilir. */
export const isQuiet = (v: number | null | undefined): boolean => v === null || v === undefined || v === 0;

// ── Seçici + yan panel metinleri ──────────────────────────────────────────────
/** Rapor `meta.secenekler` ekseni → seçici seçeneği (kimliksiz satır düşer). */
export function toPickerOptions(list: readonly ReportAxisOption[] | undefined): PickerOption[] {
  return (list ?? []).filter((o) => Boolean(o.id)).map((o) => ({ id: o.id!, label: o.ad, sub: o.kod ?? null }));
}

/** Tezgâh düğmesinin özeti: hiç seçim yok → "Tümü", tek → adı, çok → "3 tezgâh". */
export function pickerSummary(ids: readonly string[], options: readonly PickerOption[]): string {
  if (ids.length === 0) return "Tümü";
  if (ids.length === 1) return options.find((o) => o.id === ids[0])?.label ?? "1 tezgâh";
  return `${ids.length} tezgâh`;
}

/** Çıktı başlığına düşen süzgeç notları (ekrandaki seçimle aynı cümleler); süzgeç yoksa boş. */
export function filterNotes(f: MachineDefectFilters, o: { machines: readonly PickerOption[]; types: readonly PickerOption[] }): string[] {
  const out: string[] = [];
  if (f.machineIds.length) out.push(`FİLTRE — Tezgâh: ${f.machineIds.map((id) => o.machines.find((m) => m.id === id)?.label ?? id).join(", ")}.`);
  if (f.defectTypeId) out.push(`FİLTRE — Tür: ${o.types.find((t) => t.id === f.defectTypeId)?.label ?? f.defectTypeId}.`);
  if (f.onlyProblem) out.push("FİLTRE — Yalnız sorunlu tezgâhlar.");
  if (f.q.trim()) out.push(`FİLTRE — Arama: "${f.q.trim()}".`);
  return out;
}

export const EVENT_TYPE_LABELS: Record<MachineEventType, string> = { KK1: "KK1 girişi", HATA: "Sonradan hata" };

/** Satırın döneminde hiç hareketi yoksa yan panel isteği atılmaz, düz cümle gösterilir. */
export const rowHasActivity = (r: Pick<SourceMachineRow, "hamTop" | "hataAdedi">): boolean =>
  (r.hamTop ?? 0) > 0 || r.hataAdedi > 0;

/** Birden çok sayfa birleşir; aynı olay iki sayfada görünürse (eşzamanlı yazma) bir kez sayılır. */
export function mergeEventPages(pages: readonly MachineEventsPage[]): MachineEvent[] {
  const seen = new Set<string>();
  const out: MachineEvent[] = [];
  for (const p of pages) {
    for (const e of p.items) {
      const k = `${e.tur}:${e.id}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(e);
    }
  }
  return out;
}
