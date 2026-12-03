// =============================================================================
// İş emri ikincil eylemlerinin GÖRÜNÜRLÜĞÜ — tek kaynak (2026-12-04)
// =============================================================================
// Tam sayfa başlık (`WorkOrderDetailHeader`) ve yan panel menüsü (`sheetMenuItems`)
// aynı soruyu sorar: "bu düğme bu iş emrinde çizilir mi?". İki yüzey ayrışırsa
// kullanıcı işi bir ekranda bulup diğerinde bulamaz; kural yalnız burada yazılır.

import type { WorkOrder } from "./types";

/**
 * Bağ işlemlerine kapalı statüler — backend aynası (is-emri.md: yalnız CANCELLED +
 * SUPERSEDED). COMPLETED BİLEREK yok: tamamlanmış iş emrine uyumlu "Sipariş Bağla" açık.
 */
export const LINK_CLOSED_STATUSES: ReadonlySet<string> = new Set(["CANCELLED", "SUPERSEDED"]);

type Has = (perm: string) => boolean;

/** "Sipariş Bağla": yazma izni ∧ iş emri iptal/devredilmiş değil. */
export function canShowLinkOrder(wo: Pick<WorkOrder, "status">, has: Has): boolean {
  return has("workorder:write") && !LINK_CLOSED_STATUSES.has(wo.status);
}

/**
 * "Fason Kabul": yazma izni ∧ Üretimde ∧ rotada fason (EXTERNAL) adım var. Backend kabulü
 * yalnız ACTIVE fason adımına yapar; iptal ve kapanış (elle de) açık adımları SKIPPED'a
 * çektiği için CANCELLED / SUPERSEDED / COMPLETED iş emrinde kabul reddedilir → düğme yok.
 */
export function canShowFasonReceive(wo: Pick<WorkOrder, "status" | "steps">, has: Has): boolean {
  return (
    has("workorder:write") &&
    wo.status === "IN_PROGRESS" &&
    (wo.steps ?? []).some((s) => s.station?.type === "EXTERNAL")
  );
}
