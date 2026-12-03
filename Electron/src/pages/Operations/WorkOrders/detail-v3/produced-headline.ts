// Üretilen toplar başlığı — kalite kapsamı (2026-12-03). Sunucu `headline`ı sayar
// (varsayılan yalnız 1. kalite; ayar açıksa 1.+2.). Eski sunucuda alan yoktur → eski
// tanım (canlı: depo + A1; künye: depo + A1 metresi). Künye ↔ bugün karşılaştırması
// iki tarafta da AYNI tanımı kullanır; biri yeni biri eski tanımla karşılaştırılmaz.
import type { OutputHeadline } from "../types";

export interface Totals {
  count: number;
  meters: number;
}

/** Kapsam etiketi ("1. kalite" / "1.+2. kalite"); eski sunucuda null. */
export function headlineScopeLabel(h: OutputHeadline | null | undefined): string | null {
  if (!h) return null;
  return h.includeSecond ? "1.+2. kalite" : "1. kalite";
}

/** Açık iş emri başlığı. */
export function liveHeadline(p: { count: number; totalMeters: number; headline?: OutputHeadline } | undefined): Totals {
  if (p?.headline) return { count: p.headline.count, meters: p.headline.meters };
  return { count: p?.count ?? 0, meters: Number(p?.totalMeters ?? 0) };
}

/**
 * Kapanmış iş emri: künye ve bugün yan yana. İki tarafta da `headline` varsa onlar,
 * yoksa ikisi de eski tanım (künye depo + A1 · canlı count/totalMeters).
 */
export function closedHeadlines(
  snap: { rollCount: number; warehouseM: number; a1M: number; headline?: OutputHeadline | null },
  live: { count: number; totalMeters: number; headline?: OutputHeadline } | undefined,
): { snap: Totals; live: Totals; scope: string | null } {
  if (snap.headline && live?.headline) {
    return {
      snap: { count: snap.headline.count, meters: snap.headline.meters },
      live: { count: live.headline.count, meters: live.headline.meters },
      scope: headlineScopeLabel(live.headline),
    };
  }
  return {
    snap: { count: snap.rollCount, meters: snap.warehouseM + snap.a1M },
    live: { count: live?.count ?? 0, meters: Number(live?.totalMeters ?? 0) },
    scope: null,
  };
}
