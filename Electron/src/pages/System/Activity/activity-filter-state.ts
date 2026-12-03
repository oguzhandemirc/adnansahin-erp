// =============================================================================
// AKTİVİTE FİLTRE DURUMU — saf kurallar (bileşenden ayrı, test edilir)
// =============================================================================
// ⚠️ Tarih sınırı YEREL gündür (seçilen günün 00:00 / 23:59:59.999 → ISO).
// Eskiden `T00:00:00.000Z` yazılıyordu: İstanbul'da gün 3 saat kayık başlıyor,
// gece 00:00–03:00 arası kayıtlar bir önceki güne düşüyordu.
// ⚠️ Cihaz filtresi tarih penceresi İSTER (deviceId index'siz; backend 400):
// cihaz seçiliyken tarih boşalırsa "Bu hafta" otomatik kurulur.
// =============================================================================

import { addDaysToKey, dayEndIso, dayStartIso, localDayKey } from "@/components/data-table/filter-row/date-preset";
import type { SystemLogDomainAction, SystemLogListParams, SystemLogSort } from "@/types/systemLog";

export type QuickDateId = "today" | "yesterday" | "thisWeek" | "last7";

export const QUICK_DATE_LABELS: Record<QuickDateId, string> = {
  today: "Bugün",
  yesterday: "Dün",
  thisWeek: "Bu hafta",
  last7: "Son 7 gün",
};

export interface ActivityFilterState {
  q?: string;
  userId?: string;
  tableName?: string;
  action?: SystemLogDomainAction;
  deviceId?: string;
  dateFrom?: string;
  dateTo?: string;
  /** Hangi hızlı tarih çipinin seçili olduğu (yalnız arayüz; sunucuya gitmez). */
  datePreset?: QuickDateId;
  sort?: SystemLogSort;
}

export const SORT_LABELS: Record<SystemLogSort, string> = {
  newest: "En yeni önce",
  oldest: "En eski önce",
};

/** Hızlı tarih çipi → yerel gün sınırlarıyla ISO aralık. Hafta pazartesi başlar. */
export function quickDateRange(id: QuickDateId, now: Date = new Date()): { dateFrom: string; dateTo: string } {
  const today = localDayKey(now);
  switch (id) {
    case "today":
      return { dateFrom: dayStartIso(today), dateTo: dayEndIso(today) };
    case "yesterday": {
      const y = addDaysToKey(today, -1);
      return { dateFrom: dayStartIso(y), dateTo: dayEndIso(y) };
    }
    case "thisWeek": {
      const sinceMonday = (now.getDay() + 6) % 7;
      return { dateFrom: dayStartIso(addDaysToKey(today, -sinceMonday)), dateTo: dayEndIso(today) };
    }
    case "last7":
      return { dateFrom: dayStartIso(addDaysToKey(today, -6)), dateTo: dayEndIso(today) };
  }
}

/** Tarih kutusundaki `yyyy-MM-dd` → yerel gün başı/sonu ISO. */
export function dayBoundIso(day: string, edge: "start" | "end"): string | undefined {
  if (!day) return undefined;
  return edge === "start" ? dayStartIso(day) : dayEndIso(day);
}

/**
 * Her değişiklikten sonra çağrılır: cihaz seçiliyken başlangıç tarihi yoksa
 * "Bu hafta" kurulur (backend kuralı); boş değerler atılır.
 */
export function normalizeFilters(next: ActivityFilterState, now: Date = new Date()): ActivityFilterState {
  const out: ActivityFilterState = {};
  for (const [k, v] of Object.entries(next) as [keyof ActivityFilterState, unknown][]) {
    if (v !== undefined && v !== null && v !== "") (out as Record<string, unknown>)[k] = v;
  }
  if (out.deviceId && !out.dateFrom) {
    const week = quickDateRange("thisWeek", now);
    out.dateFrom = week.dateFrom;
    out.dateTo = out.dateTo ?? week.dateTo;
    out.datePreset = out.dateTo === week.dateTo ? "thisWeek" : undefined;
  }
  return out;
}

/** Filtre durumu → sunucu parametresi (arayüz alanları düşer, `sort` varsayılanda gönderilmez). */
export function activityListParams(state: ActivityFilterState): SystemLogListParams {
  const { sort, q, ...rest } = state;
  const params: SystemLogListParams = { ...rest };
  delete (params as ActivityFilterState).datePreset; // yalnız arayüz alanı
  if (q && q.trim()) params.q = q.trim().slice(0, 64);
  if (sort && sort !== "newest") params.sort = sort;
  return params;
}

/** Sıralama dışında etkin filtre var mı? */
export function hasActiveFilter(state: ActivityFilterState): boolean {
  return Boolean(
    state.q || state.userId || state.tableName || state.action || state.deviceId || state.dateFrom || state.dateTo,
  );
}
