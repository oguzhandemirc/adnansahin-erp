// =============================================================================
// "BU SEVKİYATTA ELLE SİPARİŞ DÜZELTMESİ YAPILDI MI?" — TEK KAYNAK (2026-12-03)
// =============================================================================
// Tahsisi yeniden yazan yollar (storno + yeniden sevk, Sevk Tahsis Onarımı "Onar")
// karşılamayı sevkiyatın sipariş kümesinden FIFO ile yeniden hesaplar;
// `shipping.preferWorkOrderOrder` KAPALIYKEN bu, elle düzeltilmiş metreyi eski
// siparişe döndürebilir. Kullanıcı kararı: ENGEL YOK, yalnız uyarı — bu helper
// önizleme yanıtlarına konan `allocationCorrected` alanının tek tanımıdır.
// Kaynak: düzeltme makbuzu (`SackAllocationCorrection.result.shipments[].shipmentId`).
// Önizlemeye girmiş ama uygulanmamış düzeltme makbuz yazmaz → sayılmaz.
// =============================================================================
import { Prisma } from "@prisma/client";
import { readShippingPreferWorkOrderOrder } from "../system-setting.service";

export interface AllocationCorrectedMark {
  /** Bu sevkiyata dokunan uygulanmış düzeltme sayısı. */
  count: number;
  /** En son düzeltmenin zamanı (ISO). */
  lastAt: string;
  /** `shipping.preferWorkOrderOrder` açık mı — açıkken geri dönme riski düşük, panel uyarmaz. */
  workOrderPriorityOn: boolean;
}

/** Düzeltme yoksa `null`. Salt okur; tx içinde ya da dışında çağrılabilir. */
export async function loadAllocationCorrectedMark(
  db: Pick<Prisma.TransactionClient, "$queryRaw" | "systemSetting">,
  shipmentId: string,
): Promise<AllocationCorrectedMark | null> {
  const rows = await db.$queryRaw<{ n: number; last_at: Date | null }[]>`
    SELECT count(*)::int AS n, max("createdAt") AS last_at
    FROM sack_allocation_corrections
    WHERE result->'shipments' @> jsonb_build_array(jsonb_build_object('shipmentId', ${shipmentId}::text))
  `;
  const r = rows[0];
  if (!r || r.n === 0 || !r.last_at) return null;
  return {
    count: r.n,
    lastAt: r.last_at.toISOString(),
    workOrderPriorityOn: await readShippingPreferWorkOrderOrder(db),
  };
}
