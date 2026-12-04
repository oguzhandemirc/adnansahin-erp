import { unitLabel } from "@/lib/item-unit";
import type { OrderStats } from "./service";

const DEC_FMT = new Intl.NumberFormat("tr-TR", { useGrouping: false, maximumFractionDigits: 1 });

/**
 * Liste altı toplam satırı (2026-12-04 kullanıcı isteği: "cari seçince toplam sipariş metresi").
 * Kaynak `GET /api/orders/stats` — listeyle AYNI where (`buildListWhere`); sayfadaki satırları
 * TOPLAMAZ (sayfalama yüzünden yanlış olurdu). Metre yalnız metre birimli kalemdir; KG/ADET
 * kalem birim başına ayrı yazılır. Gönderilen BRÜT (iade düşülmez). Veri yoksa `null`.
 */
export function orderFooterSummary(s: OrderStats | undefined): string | null {
  if (!s) return null;
  const parts = [`${DEC_FMT.format(s.totalOrderedQty)} m sipariş`, `${DEC_FMT.format(s.totalShippedQty)} m gönderilen`];
  const other = Object.entries(s.unmeasuredOrderedByUnit ?? {})
    .filter(([, q]) => q > 0)
    .map(([u, q]) => `${DEC_FMT.format(q)} ${unitLabel(u)}`);
  if (other.length > 0) parts.push(`ayrıca ${other.join(" + ")} sipariş (metreye katılmadı)`);
  return parts.join(" · ");
}

/** Satırın üzerine gelince çıkan açıklama — sayının neyi saydığı. */
export const ORDER_FOOTER_SUMMARY_HINT =
  "Uygulanan filtrelere uyan tüm siparişlerin toplamı (yalnız yüklü satırlar değil). " +
  "Yalnız metre birimli kalemler toplanır; iptal edilen sipariş ve kalemin kalanı katılmaz. " +
  "Gönderilen brüttür: iade düşülmez.";
