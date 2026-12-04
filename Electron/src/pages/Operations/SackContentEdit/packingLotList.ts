import { trCompare } from "@/lib/collate";
import { foldedIncludes } from "@/lib/search-fold";
import type { PackingGroup } from "./types";

/**
 * Parti listesi — süzme ve sıralama (saf; test ikizi `packingLotList.test.ts`).
 * Liste cari başınadır ve sunucu TAMAMINI döner (cursor yok) → istemcide süzmek
 * "kesilmiş diziyi süzme" tuzağına düşmez.
 */

export type LotStatusFilter = "OPEN" | "CLOSED" | "ALL";
export type LotSortKey = "code" | "name" | "sackCount" | "totalQty" | "weightKg" | "createdAt";
export interface LotSort {
  key: LotSortKey;
  dir: "asc" | "desc";
}

/** Varsayılan: en yeni parti üstte. */
export const DEFAULT_LOT_SORT: LotSort = { key: "createdAt", dir: "desc" };

/** Ad ya da notta geçen metin (tek kaynak katlama `foldedIncludes`) + durum. */
export function filterLots(rows: PackingGroup[], q: { query: string; status: LotStatusFilter }): PackingGroup[] {
  const needle = q.query.trim();
  return rows.filter((r) => {
    if (q.status !== "ALL" && r.status !== q.status) return false;
    if (!needle) return true;
    // Kod da aranır: "PRT-2609-0007" ya da yalnız "0007" (saha 2026-09-22).
    return foldedIncludes(r.name, needle) || foldedIncludes(r.note, needle) || foldedIncludes(r.code ?? "", needle);
  });
}

/**
 * Ad sıralaması SAYI-DUYARLI: "SP-2" < "SP-10" (düz metin sıralaması SP-10'u
 * SP-2'nin önüne koyardı). Elle adlandırılmış partiler (`seq` null) doğal sıralamayla
 * karışır. `weightKg` null (tartısız) sona düşer, yön ne olursa olsun.
 */
export function sortLots(rows: PackingGroup[], sort: LotSort): PackingGroup[] {
  const dir = sort.dir === "asc" ? 1 : -1;
  const cmp = (a: PackingGroup, b: PackingGroup): number => {
    switch (sort.key) {
      case "name":
        return trCompare(a.name, b.name) * dir; // sayı-duyarlı tek kaynak (`TR_COLLATOR`)
      case "code":
        return trCompare(a.code ?? "", b.code ?? "") * dir;
      case "sackCount":
        return (a.sackCount - b.sackCount) * dir;
      case "totalQty":
        return (a.totalQty - b.totalQty) * dir;
      case "weightKg": {
        if (a.weightKg == null && b.weightKg == null) return 0;
        if (a.weightKg == null) return 1;
        if (b.weightKg == null) return -1;
        return (a.weightKg - b.weightKg) * dir;
      }
      case "createdAt":
        return (Date.parse(a.createdAt) - Date.parse(b.createdAt)) * dir;
    }
  };
  return [...rows].sort(cmp);
}

/** Başlığa tıklama: aynı anahtar yön çevirir, yeni anahtar sayısal/tarihte DESC, adda ASC ile başlar. */
export function nextLotSort(current: LotSort, key: LotSortKey): LotSort {
  if (current.key === key) return { key, dir: current.dir === "asc" ? "desc" : "asc" };
  return { key, dir: key === "name" ? "asc" : "desc" };
}

export interface LotTotals {
  lotCount: number;
  sackCount: number;
  rollCount: number;
  totalQty: number;
  /** Tartılı partilerin kg toplamı; hiç tartılı parti yoksa null. */
  weightKg: number | null;
  /** Tartısız (kg null) parti sayısı — kg toplamı bunları içermez. */
  unweighedLots: number;
}

/**
 * Parti listesinin alt toplamı — EKRANDAKİ (aramaya uyan) partiler. Liste cari başına
 * tam gelir (cursor yok) → istemcide toplamak doğru kümeyi verir. Havuz satırı ("Partisiz
 * çuvallar") parti değildir, girmez. Çuval = partinin havuzdaki (sevk edilmemiş) çuvalı.
 */
export function summarizeLots(rows: PackingGroup[]): LotTotals {
  const t: LotTotals = { lotCount: rows.length, sackCount: 0, rollCount: 0, totalQty: 0, weightKg: null, unweighedLots: 0 };
  for (const r of rows) {
    t.sackCount += r.sackCount;
    t.rollCount += r.rollCount;
    t.totalQty += r.totalQty;
    if (r.weightKg == null) t.unweighedLots += 1;
    else t.weightKg = (t.weightKg ?? 0) + r.weightKg;
  }
  return t;
}
