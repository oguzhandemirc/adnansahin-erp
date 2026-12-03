// =============================================================================
// "Bu iş emrinin topları" — TEK TANIM (2026-08-21)
// =============================================================================
// `Roll.workOrderId` diye bir kolon YOK. Bir topun iş emrine bağı üç yoldan
// kurulur ve üçü de meşru: üretildiği adım, şu an durduğu adım, ya da üyesi
// olduğu parti. `batch` dahil çünkü finalize olup adımdan düşmüş toplar da
// "bu iş emrinin malı"dır (düzeltme adayı, dağılım bandı, kısmi-boya sayımı).
//
// Eskiden `workorder-link.service` içinde özel bir fonksiyondu; renk değişikliği
// bekçisi (`workorder-target-color.helper`) de aynı kümeyi sayınca buraya alındı.
// İki yerde iki tanım yaşasaydı bant "12 top kırmızı" derken bekçi 9 sayardı.
// =============================================================================
import type { Prisma } from "@prisma/client";

export function whereRollsOfWorkOrder(workOrderId: string): Prisma.RollWhereInput {
  return {
    OR: [
      { producedInStep: { workOrderId } },
      { currentStep: { workOrderId } },
      { batch: { workOrderId } },
    ],
  };
}

/** Çok iş emrinin topları — aynı üç yol, `in` listesiyle (sayfa başına tek sorgu için). */
export function whereRollsOfWorkOrders(workOrderIds: string[]): Prisma.RollWhereInput {
  const workOrderId = { in: workOrderIds };
  return {
    OR: [
      { producedInStep: { workOrderId } },
      { currentStep: { workOrderId } },
      { batch: { workOrderId } },
    ],
  };
}

/**
 * Topun iş emri bağları için `select` — aynı üç yol, TOP tarafından okuma. Patron
 * bulutu (`cloud-sync/work-order-facts`) ve sevk tahsisi önceliği buradan okur.
 */
export const ROLL_WORK_ORDER_SELECT = {
  producedInStep: { select: { workOrderId: true } },
  currentStep: { select: { workOrderId: true } },
  batch: { select: { workOrderId: true } },
} as const;

export type RollWoLinks = {
  producedInStep: { workOrderId: string } | null;
  currentStep: { workOrderId: string } | null;
  batch: { workOrderId: string } | null;
};

/** Topun bütün iş emirleri (üç yolun birleşimi, tekil). */
export function workOrdersOfRoll(r: RollWoLinks): string[] {
  return [...new Set([r.currentStep?.workOrderId, r.batch?.workOrderId, r.producedInStep?.workOrderId].filter((x): x is string => !!x))];
}

/** İş emri tarafından bakış: "bu İE'nin `rollWhere`e uyan en az bir topu var" — aynı üç yol. */
export function workOrderHasRollWhere(rollWhere: Prisma.RollWhereInput): Prisma.WorkOrderWhereInput {
  return {
    OR: [
      { steps: { some: { producedRolls: { some: rollWhere } } } },
      { steps: { some: { currentRolls: { some: rollWhere } } } },
      { batches: { some: { rolls: { some: rollWhere } } } },
    ],
  };
}
