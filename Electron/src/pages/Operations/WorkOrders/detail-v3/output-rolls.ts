// İş emri "Çıkan Toplar" — sözleşme tipleri ve saf yardımcılar (2026-12-03).
// Uç: GET /api/work-orders/:id/output-rolls. Süzme · arama · sıralama · sayfalama ·
// özet SUNUCUDA; panel yalnız parametre yollar (docs/kurallar/raporlar.md).

/** Detay sayfasındaki bölümün kimliği (yan panel "Listeyi aç" buraya götürür). */
export const OUTPUT_ROLLS_ANCHOR = "cikan-toplar";

export type OutputQualityKey ="FIRST" | "SECOND" | "SCRAP" | "OTHER";
export type OutputNowKey =
  | "DEPODA" | "SEVKIYATTA" | "SEVK_EDILDI" | "IADE" | "FASONDA"
  | "KESILDI" | "DUSULDU" | "FIRE" | "KARTELA" | "DIGER";
export type OutputSortKey = "exitAt" | "barcode" | "batch" | "exitQty" | "now";

export interface OutputNow {
  key: OutputNowKey;
  /** Ekrandaki tek cümle (sunucu kurar). */
  label: string;
  /** Cümleye sığmayan ek değişiklik sayısı ("+N değişiklik"). */
  more: number;
  /** Bugünkü durum + her değişiklik. İlk öğe durum cümlesidir. */
  details: string[];
}

/** Kesimle doğan çocuk — alt satır (çıkan top sayılmaz, başlığa eklenmez). */
export interface OutputCutNode {
  id: string;
  barcode: string | null;
  qtyM: number;
  now: OutputNow;
  children: OutputCutNode[];
}

export interface OutputRollItem {
  id: string;
  barcode: string | null;
  batchId: string | null;
  batchNumber: string | null;
  exitAt: string;
  exitQtyM: number;
  exitQualityLabel: string;
  exitQualityKey: OutputQualityKey;
  now: OutputNow;
  /** Eski sunucuda alan yok → kesim alt satırı gösterilmez. */
  cutChildren?: OutputCutNode[];
}

export interface OutputBatchTotal {
  batchId: string | null;
  batchNumber: string | null;
  count: number;
  exitMeters: number;
}

export interface OutputRollsResult {
  items: OutputRollItem[];
  nextCursor: string | null;
  total: number;
  summary: { count: number; exitMeters: number; byBatch: OutputBatchTotal[] };
  options: {
    batches: { id: string | null; batchNumber: string | null; count: number }[];
    quality: { key: OutputQualityKey; count: number }[];
    now: { key: OutputNowKey; count: number }[];
  };
  applied: { quality: OutputQualityKey[]; defaultQuality: OutputQualityKey[]; includeSecond: boolean };
}

export interface OutputRollsParams {
  /** Parti kimlikleri; partisiz top için "none". */
  batchIds?: string[];
  /** Verilmezse sunucunun varsayılanı (ayar kapalı 1. kalite, açık 1.+2.). */
  quality?: OutputQualityKey[];
  now?: OutputNowKey[];
  search?: string;
  sortBy?: OutputSortKey;
  sortOrder?: "asc" | "desc";
  cursor?: string;
  pageSize?: number;
}

export const QUALITY_LABEL: Record<OutputQualityKey, string> = {
  FIRST: "1. kalite",
  SECOND: "2. kalite",
  SCRAP: "Fire",
  OTHER: "Diğer",
};

export const NOW_LABEL: Record<OutputNowKey, string> = {
  DEPODA: "Depoda",
  SEVKIYATTA: "Sevkiyatta",
  SEVK_EDILDI: "Sevk edildi",
  IADE: "İade",
  FASONDA: "Fasonda",
  KESILDI: "Kesildi",
  DUSULDU: "Stoktan düşüldü",
  FIRE: "Fire",
  KARTELA: "Kartela",
  DIGER: "Diğer",
};

/** İstek sorgu dizgesi — süzgeçler `filter[x]` sarmalında CSV (çıplak ad sunucuda 400). */
export function buildOutputRollsQuery(p: OutputRollsParams): string {
  const qs = new URLSearchParams();
  if (p.batchIds && p.batchIds.length > 0) qs.set("filter[batchId]", p.batchIds.join(","));
  if (p.quality) qs.set("filter[quality]", p.quality.join(","));
  if (p.now && p.now.length > 0) qs.set("filter[now]", p.now.join(","));
  const s = p.search?.trim();
  if (s) qs.set("search", s);
  if (p.sortBy) qs.set("sortBy", p.sortBy);
  if (p.sortOrder) qs.set("sortOrder", p.sortOrder);
  if (p.cursor) qs.set("cursor", p.cursor);
  if (p.pageSize) qs.set("pageSize", String(p.pageSize));
  return qs.toString();
}

/** Çıkıştan bu yana değişiklik sayısı (durum cümlesi hariç) — satırdaki küçük işaret. */
export function changeCount(now: OutputNow): number {
  return Math.max(0, now.details.length - 1);
}

/** Alt satırları derinlikle düzleştir (çok seviyeli kesim). */
export function flattenCut(nodes: OutputCutNode[] | undefined, depth = 1): { node: OutputCutNode; depth: number }[] {
  if (!nodes) return [];
  return nodes.flatMap((n) => [{ node: n, depth }, ...flattenCut(n.children, depth + 1)]);
}

/** Eski sunucu (uç yok) → 404; bölüm kibarca gizlenir. */
export function isMissingEndpoint(err: unknown): boolean {
  const status = (err as { response?: { status?: number } } | null)?.response?.status;
  return status === 404 || status === 405;
}

/** Varsayılan kalite seçimiyle aynı mı (sıra önemsiz). */
export function sameKeys<T extends string>(a: readonly T[], b: readonly T[]): boolean {
  return a.length === b.length && a.every((k) => b.includes(k));
}
