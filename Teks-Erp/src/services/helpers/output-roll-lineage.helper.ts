// =============================================================================
// ÇIKAN TOP KESİM SOYU — çok seviyeli kesim alt satırları (2026-12-03)
// =============================================================================
// Çıkan top kesilince (depo kesimi / tambur yeniden kesimi) çocukları ÇIKAN TOP
// SAYILMAZ (`producedOutputWhere` dışında, çift sayım yok); listede ana satırın
// altında açılan alt satırlardır. Kesim çok seviyeli olabilir (top → 5 parça,
// parçalardan biri yine kesilir): soy bağı durum tablosundaki `Roll.parentRollId`
// (index'li) üzerinden seviye seviye okunur — audit/olay geçmişi değil.
// Her düğümün "şu an"ı `describeNow` ile — kesilmiş çocuk da "Kesildi → N top" der.
// =============================================================================
import { Prisma, RollEntrySource, RollStatus, type PrismaClient } from "@prisma/client";
import { describeNow, type NowRow, type OutputNow } from "./output-roll-now.helper";

type ReadDb = PrismaClient | Prisma.TransactionClient;

/** Kesimle doğan (iptal edilmemiş) çocuk — "Kesildi → N top" ve alt satırlar bu kümeden. */
export const CUT_CHILD_WHERE = {
  entrySource: RollEntrySource.TAMBUR_SPLIT,
  status: { not: RollStatus.CANCELLED },
} satisfies Prisma.RollWhereInput;
export const CHILD_ORDER = [{ createdAt: "asc" }, { id: "asc" }] satisfies Prisma.RollOrderByWithRelationInput[];

/** "Şu an" cümlesinin okuduğu durum kolonları (çıkan top ve kesim çocuğu için ortak). */
export const NOW_SELECT = {
  status: true, shipmentId: true, currentQty: true, cancelledAt: true, cancelReason: true,
  shipment: { select: { shipmentNo: true, status: true } },
  directShipment: { select: { shipmentNo: true } },
  returns: { where: { cancelledAt: null }, select: { id: true }, take: 1 },
  // Aktif çuval üyeliği: durum kolonu `Roll.sackId` (audit değil).
  sack: { select: { sackNo: true, customer: { select: { name: true } } } },
} satisfies Prisma.RollSelect;
type NowCols = Prisma.RollGetPayload<{ select: typeof NOW_SELECT }>;

export function nowRowOf(r: NowCols, childBarcodes: (string | null)[]): NowRow {
  return {
    status: r.status, shipmentId: r.shipmentId, shipment: r.shipment, directShipment: r.directShipment,
    hasActiveReturn: r.returns.length > 0, cancelledAt: r.cancelledAt, cancelReason: r.cancelReason,
    childBarcodes, currentQty: Number(r.currentQty), sack: r.sack,
  };
}

export interface OutputCutNode {
  id: string;
  barcode: string | null;
  /** Kesimde doğduğu metre (`initialQty`). */
  qtyM: number;
  now: OutputNow;
  children: OutputCutNode[];
}

/** Soy derinliği tavanı — döngüye karşı emniyet (gerçek kesim zinciri birkaç seviye). */
const MAX_DEPTH = 20;

const NODE_SELECT = { ...NOW_SELECT, id: true, barcode: true, initialQty: true, parentRollId: true } satisfies Prisma.RollSelect;
type NodeRow = Prisma.RollGetPayload<{ select: typeof NODE_SELECT }>;

/**
 * Verilen çıkan topların kesim soyu: rootId → alt satır ağacı. Seviye başına TEK
 * sorgu (`parentRollId IN (...)`); sorgu sayısı soy derinliği kadardır, top sayısından bağımsız.
 */
export async function loadCutTrees(db: ReadDb, rootIds: string[]): Promise<Map<string, OutputCutNode[]>> {
  const byParent = new Map<string, NodeRow[]>();
  const seen = new Set(rootIds);
  let level = rootIds;
  for (let depth = 0; depth < MAX_DEPTH && level.length > 0; depth++) {
    const rows = await db.roll.findMany({
      where: { ...CUT_CHILD_WHERE, parentRollId: { in: level } },
      orderBy: CHILD_ORDER,
      select: NODE_SELECT,
    });
    const next: string[] = [];
    for (const r of rows) {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      const list = byParent.get(r.parentRollId!) ?? [];
      list.push(r);
      byParent.set(r.parentRollId!, list);
      next.push(r.id);
    }
    level = next;
  }
  const build = (parentId: string): OutputCutNode[] =>
    (byParent.get(parentId) ?? []).map((c) => {
      const kids = build(c.id);
      return {
        id: c.id,
        barcode: c.barcode,
        qtyM: Number(c.initialQty),
        // Çocuğun metresi doğuş metresidir; değişiklik sorusu ana satırda sorulur.
        now: describeNow(nowRowOf(c, kids.map((k) => k.barcode)), { qtyM: Number(c.currentQty), qualityLabel: null, currentQualityLabel: null }),
        children: kids,
      };
    });
  return new Map(rootIds.map((id) => [id, build(id)]));
}
