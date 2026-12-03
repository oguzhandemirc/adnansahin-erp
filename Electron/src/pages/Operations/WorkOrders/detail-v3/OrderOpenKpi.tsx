import { formatNumber } from "@/lib/format";
import type { LinkedFulfillment } from "../order-fulfillment";

/** Kutunun başlığı — ana sayı BAKİYE (2026-11-29). */
export const ORDER_OPEN_KPI_LABEL = "Açık Sipariş";

/**
 * İş emri detayındaki sipariş kutusunun içi (yan panel + tam sayfa aynı): ana sayı bağlı metre
 * kalemlerinin AÇIK metresi, altında küçük "istenen · sevk"; metre dışı kalem varsa ayrıca yazılır.
 */
export function OrderOpenKpiBody({ fulfill }: { fulfill: LinkedFulfillment }) {
  return (
    <>
      <div className="big num">
        {formatNumber(fulfill.open, 0)}
        <small>m</small>
      </div>
      <div className="kpi-sub" style={{ gap: "6px", flexWrap: "wrap" }}>
        <span className="num" style={{ color: "var(--muted)", fontSize: "0.75rem" }}>
          {formatNumber(fulfill.requested, 0)} istendi · {formatNumber(fulfill.shipped, 0)} sevk
        </span>
        {fulfill.unmeasured > 0 && (
          <span style={{ color: "var(--muted)", fontSize: "0.75rem" }}>
            · {fulfill.unmeasured} kalem metre dışı
          </span>
        )}
      </div>
    </>
  );
}
