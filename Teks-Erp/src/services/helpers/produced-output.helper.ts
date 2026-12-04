// =============================================================================
// İŞ EMRİ ÜRETİM ÇIKTISI KÜMESİ — TEK KAYNAK
// =============================================================================
// Liste ÇIKAN metriği, detay "Üretilen Nihai Toplar" ve kapanış künyesi AYNI
// kümeyi sorar; künye bu tanımı dondurur, canlı başlık bugün okur — ikisi
// ancak aynı yüklemden doğarsa "kapanışta ↔ bugün" farkı gerçek farktır.
// =============================================================================
import { Prisma, RollEntrySource, RollStatus } from "@prisma/client";

/** (b) dalının nihai-ürün statüleri — çıkış kolonu doldurma betiği de bunu okur. */
export const PRODUCED_FINAL_STATUSES: readonly RollStatus[] = [
  RollStatus.WAREHOUSE,
  RollStatus.A1_STOCK,
  RollStatus.SCRAP,
  RollStatus.SHIPPED,
  RollStatus.AT_KARTELA,
  RollStatus.KARTELA_CONSUMED,
];

/**
 * WO ÜRETİM ÇIKTISI küme tanımı — liste (withProductionMeters) ve detay
 * (producedRolls) AYNI kümeyi kullanır (drift = iki ekranda farklı sayı).
 *
 * 2026-07-27 düzeltmesi: eski tanım `parent.entrySource=SUBCONTRACTOR_RETURN`
 * şartıyla YALNIZ fason-dönüşü açık kumaştan kesilen çocukları sayıyordu —
 * fasonsuz rota (stok top → KK1→KK2→Tambur) ve Tambur'suz biten rota
 * ("her rotanın son adımı final üretir": Kurşun/fason finalize) ÇIKAN=0
 * görünüyordu. Yeni küme iki daldan oluşur:
 *   a) Tambur birinci-nesil çocukları (entrySource=TAMBUR_SPLIT, bu WO'nun
 *      adımında doğmuş). AYNI WO içi re-cut torunları çift sayım nedeniyle
 *      hariç; ama BAŞKA WO'nun deposundan tüketilen TAMBUR_SPLIT parent'ın
 *      çocukları meşru çıktıdır (parent.producedInStepId kapsam şartı).
 *      Snapshot: sonradan TAMBUR_CONSUMED/CANCELLED olan çocuk listede kalır
 *      (detay rozet basar).
 *   b) Çocuğa bölünmeden nihai-ürün statüsüne ulaşan finalize çıktıları —
 *      rota Kurşun/QC2 veya fasonla bitti. Ara-tüketilenler
 *      (TAMBUR_CONSUMED/SUBCONTRACTOR_CONSUMED) ve canlı üretim bu dala giremez.
 */
export function producedOutputWhere(stepIds: string[]): Prisma.RollWhereInput {
  return producedOutputWhereIn({ producedInStepId: { in: stepIds } });
}

/**
 * Kümenin GÖVDESİ — "hangi adımlarda doğmuş" kapsamı (`inScope`) dışarıdan gelir:
 * kimlik listesi (`producedOutputWhere`) ya da iş emri where'i üzerinden ilişki süzgeci
 * (`summarizeProducedOutput`). İki çağıran aynı dalları paylaşır; ikinci kopya yazma.
 */
function producedOutputWhereIn(inScope: Prisma.RollWhereInput): Prisma.RollWhereInput {
  return {
    ...inScope,
    OR: [
      {
        entrySource: RollEntrySource.TAMBUR_SPLIT,
        NOT: {
          parent: {
            entrySource: RollEntrySource.TAMBUR_SPLIT,
            ...inScope,
          },
        },
      },
      {
        entrySource: { not: RollEntrySource.TAMBUR_SPLIT },
        status: { in: [...PRODUCED_FINAL_STATUSES] },
      },
    ],
  };
}

/**
 * "Fire DEĞİL" süzgeci — liste ÇIKAN metriği ve özet aynı yüklemi kullanır.
 * Postgres `NOT IN` NULL-hostile: null kalite (kaliteye bakılmadı) sağlam üretim
 * sayılır; katalogda fire kodu yoksa süzgeç HİÇ yazılmaz (`notIn: []` üretme).
 */
export function notFireGradeWhere(fireCodes: readonly string[]): Prisma.RollWhereInput[] {
  return fireCodes.length
    ? [{ OR: [{ qualityGrade: null }, { qualityGrade: { notIn: [...fireCodes] } }] }]
    : [];
}

type SummaryClient = Pick<Prisma.TransactionClient, "roll">;

/**
 * Süzülmüş iş emri KÜMESİNİN fire hariç çıkan metresi + top adedi — liste altı özeti.
 *
 * Tanım iş emri BAŞINA kümenin (detay `producedRolls`) toplamıdır: re-cut torunu
 * yalnız ebeveyniyle AYNI iş emrinde doğduysa düşer. Küme geneline tek
 * `producedOutputWhereIn` uygulamak, başka (ama yine süzgecin içindeki) bir iş
 * emrinin deposundan kesilen meşru çıktıyı da düşürürdü; o satırlar ikinci geçişte
 * (yalnız TAMBUR_SPLIT ebeveynli çocuklar, küçük küme) iş emri karşılaştırmasıyla
 * geri eklenir. Kimlik listesi taşınmaz: kapsam iş emri where'inin İLİŞKİ süzgecidir
 * (binlerce adım kimliği parametre sınırına takılmaz).
 */
export async function summarizeProducedOutput(
  db: SummaryClient,
  woWhere: Prisma.WorkOrderWhereInput,
  fireCodes: readonly string[],
): Promise<{ meters: Prisma.Decimal; rolls: number }> {
  const inScope: Prisma.RollWhereInput = { producedInStep: { is: { workOrder: { is: woWhere } } } };
  const sound = notFireGradeWhere(fireCodes);
  const [base, recut] = await Promise.all([
    db.roll.aggregate({
      where: { AND: [producedOutputWhereIn(inScope), ...sound] },
      _sum: { initialQty: true },
      _count: { _all: true },
    }),
    db.roll.findMany({
      where: {
        AND: [
          inScope,
          { entrySource: RollEntrySource.TAMBUR_SPLIT, parent: { is: { entrySource: RollEntrySource.TAMBUR_SPLIT, ...inScope } } },
          ...sound,
        ],
      },
      select: {
        initialQty: true,
        producedInStep: { select: { workOrderId: true } },
        parent: { select: { producedInStep: { select: { workOrderId: true } } } },
      },
    }),
  ]);
  let meters = base._sum.initialQty ?? new Prisma.Decimal(0);
  let rolls = base._count._all;
  for (const r of recut) {
    if (r.producedInStep?.workOrderId === r.parent?.producedInStep?.workOrderId) continue;
    meters = meters.plus(r.initialQty);
    rolls += 1;
  }
  return { meters, rolls };
}
