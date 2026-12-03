// İş emri yan paneli künyesi — saf türetmeler (panelin elindeki veriden; sunucu çağrısı yok).
import type { WorkOrder } from "../types";

/** Bağlı siparişlerin carileri (tekil, sırayla); detayda yoksa liste satırının `customers`ı. */
export function sheetCustomers(wo: Pick<WorkOrder, "orderLinks" | "customers">): string[] {
  const names: string[] = [];
  for (const l of wo.orderLinks ?? []) {
    const n = l.orderLine?.order?.customer?.name;
    if (n && !names.includes(n)) names.push(n);
  }
  if (names.length === 0) for (const c of wo.customers ?? []) if (!names.includes(c.name)) names.push(c.name);
  return names;
}

/** Bağlı siparişler (tekil). */
export function sheetOrders(wo: Pick<WorkOrder, "orderLinks">): { id: string; orderNumber: string }[] {
  const out: { id: string; orderNumber: string }[] = [];
  for (const l of wo.orderLinks ?? []) {
    const o = l.orderLine?.order;
    if (o && !out.some((x) => (x.id ?? x.orderNumber) === (o.id ?? o.orderNumber))) out.push({ id: o.id, orderNumber: o.orderNumber });
  }
  return out;
}

/** Üretimin gerçek başlangıcı: adımların en erken `startedAt`ı (yoksa null). */
export function sheetStartedAt(wo: Pick<WorkOrder, "steps">): string | null {
  let best: string | null = null;
  for (const s of wo.steps ?? []) {
    if (s.startedAt && (!best || s.startedAt < best)) best = s.startedAt;
  }
  return best;
}

/** Fasonda bekleyen mal: fasoncu + son sevkten bu yana gün. Yalnız malı olan dış adımlar. */
export function sheetFasonLines(
  wo: Pick<WorkOrder, "steps" | "status">,
  now: number = Date.now(),
): { stepId: string; firm: string; days: number | null }[] {
  if (wo.status !== "IN_PROGRESS") return [];
  const out: { stepId: string; firm: string; days: number | null }[] = [];
  for (const s of wo.steps ?? []) {
    if (s.station?.type !== "EXTERNAL" || (s.currentRolls?.count ?? 0) === 0) continue;
    const last = [...(s.dispatches ?? [])].sort((a, b) => (a.dispatchedAt < b.dispatchedAt ? 1 : -1))[0];
    const firm = last?.subcontractor?.name ?? s.plannedSubcontractor?.name ?? s.station?.name ?? "—";
    const days = last ? Math.max(0, Math.floor((now - new Date(last.dispatchedAt).getTime()) / 86_400_000)) : null;
    out.push({ stepId: s.id, firm, days });
  }
  return out;
}
