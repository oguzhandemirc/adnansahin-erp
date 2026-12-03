import type { SystemLogDomainAction } from "@/types/systemLog";

// Backend `tableName` → Türkçe modül adı: TEK KAYNAK `@/lib/audit-labels`
// (Reports/Audit ile paylaşılır — iki harita drift etmesin). Re-export.
export { tableLabel } from "@/lib/audit-labels";

// Aktivite akışında geçmiş-zaman fiil ("... kaydını oluşturdu"). Reports/Audit
// aynı action'ları emir kipiyle ("Oluştur") gösterir — o yüzden action etiketi
// tableName'in aksine ekrana ÖZEL, paylaşılmaz.
export const actionLabels: Record<SystemLogDomainAction, string> = {
  CREATE: "oluşturdu",
  UPDATE: "düzenledi",
  DELETE: "sildi",
};

export const actionVariants: Record<
  SystemLogDomainAction,
  "default" | "secondary" | "destructive"
> = {
  CREATE: "default",
  UPDATE: "secondary",
  DELETE: "destructive",
};

const DOMAIN_ACTIONS: SystemLogDomainAction[] = ["CREATE", "UPDATE", "DELETE"];

function isDomainAction(action: string): action is SystemLogDomainAction {
  return (DOMAIN_ACTIONS as string[]).includes(action);
}

export function actionLabel(action: string): string {
  return isDomainAction(action) ? actionLabels[action] : action;
}

/**
 * Elle yazılmış audit yüklerinin `newData.kind` alanı → Türkçe "ne yapıldı"
 * cümlesi. Genel "Sevkiyat kaydını düzenledi" satırı sipariş bağının kurulduğunu
 * söylemez; detayda bu cümle görünür. Bilinmeyen kind → null (satır çizilmez).
 * Sipariş numarası yükte (`orderNumbers`) varsa o basılır, yoksa id kalır.
 */
export function auditKindLabel(tableName: string, data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  if (tableName === "SHIPMENT" && d.kind === "SET_ORDERS") {
    const ids = Array.isArray(d.orderIds) ? d.orderIds.filter((x): x is string => typeof x === "string") : [];
    if (ids.length === 0) return "Sevkiyatın sipariş bağı kaldırıldı";
    const nums = Array.isArray(d.orderNumbers)
      ? d.orderNumbers.filter((x): x is string => typeof x === "string" && x.length > 0)
      : [];
    const refs = nums.length === ids.length ? nums : ids;
    return `Sevkiyat siparişe bağlandı: ${refs.join(", ")}${d.dispatched === true ? " (sevk sonrası)" : ""}`;
  }
  return null;
}

export function actionVariant(
  action: string,
): "default" | "secondary" | "destructive" {
  return isDomainAction(action) ? actionVariants[action] : "secondary";
}
