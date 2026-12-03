// =============================================================================
// SEVK TAHSİSİ DÜZELTME — yanlış siparişe sayılmış sevkleri asıl kaleme taşır (2026-12-03)
// =============================================================================
// Uçlar: POST /api/shipping/repair/misallocated/preview · …/apply. Teşhis listesi
// `misallocated-allocation.service.ts`; aday kümesinin TEK tanımı
// `helpers/misallocation-candidates.helper.ts` (tx içinde id kipiyle YENİDEN ölçülür).
//
// TX SIRASI (writeShipmentAllocationsTx ile aynı kilit düzeni):
//   ① sevkiyat advisory kilidi (8023) — SIRALI, tx'in ilk ifadeleri (storno ile serileşir)
//   ② aday kümesi taze ölçülür → bayat 409 `ALLOCATION_STALE`, aday dışı 400 (fail-closed)
//   ③ ATOMİK CLAIM: seçili tahsisler `clearedAt IS NULL` + DISPATCHED koşuluyla damgalanır
//      (eksik sayım → 409); hedef kalemde aynı çuvalın etkin tahsisi varsa o da damgalanıp
//      TEK yeni satırda birleşir (partial unique `sack_allocations_active_uq`)
//   ④ yeni etkin satırlar · ⑤ etkilenen siparişlerin TAM kalem kümesi kilitlenir
//   ⑥ ShipmentOrder: hedef sipariş EKLENİR (storno/yeniden sevk onu yeniden hesaplasın),
//      bu sevkiyatta etkin tahsisi kalmayan kaynak sipariş ÇIKARILIR (sonraki FIFO düzeltmeyi
//      geri bozmasın) ⑦ recompute (elle kapalı + defter yetiyor → otomatik COMPLETED)
//   ⑧ irsaliye v+1 (hiç sürümü yoksa ① sonrası değişiklik ÖNCESİ içerik v1 reconstructed,
//      `ensureBaselineVersionTx`) · ⑨ makbuz (clientToken). Önizleme aynı motoru koşup GERİ SARAR.
// Bütün tahsis taşınır (hedef kalem kapasitesi aşılsa da — önizleme `exceedsLine` der).
// =============================================================================
import { PrintedDocType, Prisma } from "@prisma/client";
import prisma from "../lib/prisma";
import { AppError } from "../utils/app-error";
import type { ApiResponse } from "../types/api.types";
import { AuditService } from "./audit.service";
import { printedDocumentService } from "./printed-document.service";
import { readShippingAllocWidthToleranceCm } from "./system-setting.service";
import { lockShipmentScopeTx } from "./helpers/shipment-locks.helper";
import { ACTIVE_SACK_ALLOCATION, clearAllocationsByIdTx } from "./helpers/sack-allocation.helper";
import { recomputeOrderStatusForOrdersTx, touchOrderLinesTx } from "./helpers/order-status.helper";
import { loadMisallocationRows, type MisallocationRawRow } from "./helpers/misallocation-candidates.helper";
import { tokenReplay } from "./helpers/token-replay.helper";
import {
  correctionOrderDtos,
  readOrderSnaps,
  validateCorrectionPlan,
  type CorrectionMove,
  type CorrectionShipmentDto,
  type CorrectionResultDto,
  type PlannedMove,
} from "./helpers/allocation-correction.helper";

export type { CorrectionMove, CorrectionResultDto } from "./helpers/allocation-correction.helper";

export const CORRECTION_REASON_MIN = 10;
export const CORRECTION_MAX_MOVES = 200;
/**
 * UYGULAMA isteği başına sevkiyat tavanı (2026-12-03 ölçümü): her sevkiyat kilit + irsaliye
 * dondurma (+ gerekirse tembel v1) taşır; 100+ sevkiyatlık tek tx 20 sn tavanına yaklaşıyordu.
 * Panel seçimi sevkiyat sınırından PARÇALAYIP ardışık gönderir (her parça kendi clientToken'ı).
 * Önizleme yazmaz/dondurmaz → tek istekte kalır (birleşik önce→sonra doğru olsun diye).
 */
export const CORRECTION_MAX_SHIPMENTS_PER_APPLY = 10;

/** Önizlemenin tx'i geri sarmak için fırlattığı taşıyıcı — dışarı sızmaz. */
class PreviewRollback extends Error {
  constructor(readonly result: CorrectionResultDto) {
    super("misallocation-preview-rollback");
  }
}

/** Biçim doğrulaması (tx DIŞI): boş/çok/tekrarlı liste 400. Sıralı kopya + replay kimliği döner. */
export function normalizeCorrectionMoves(moves: CorrectionMove[]): { moves: CorrectionMove[]; movesKey: string } {
  if (moves.length === 0) throw AppError.badRequest("Taşınacak tahsis seçilmedi", { code: "NO_MOVES" });
  if (moves.length > CORRECTION_MAX_MOVES) {
    throw AppError.badRequest(`Tek seferde en çok ${CORRECTION_MAX_MOVES} tahsis düzeltilebilir`, { code: "TOO_MANY_MOVES" });
  }
  const seen = new Set<string>();
  for (const m of moves) {
    if (seen.has(m.allocationId)) {
      throw AppError.badRequest("Aynı tahsis listede iki kez var — her tahsis tek hedefe taşınır", {
        code: "DUPLICATE_ALLOCATION", allocationId: m.allocationId,
      });
    }
    seen.add(m.allocationId);
  }
  const sorted = [...moves].sort((a, b) => a.allocationId.localeCompare(b.allocationId));
  return { moves: sorted, movesKey: sorted.map((m) => `${m.allocationId}>${m.toOrderLineId}`).join(",") };
}

export function normalizeCorrectionReason(reason: string | undefined): string {
  const t = (reason ?? "").trim();
  if (t.length < CORRECTION_REASON_MIN) {
    throw AppError.badRequest(`Düzeltme gerekçesi zorunlu (en az ${CORRECTION_REASON_MIN} karakter)`, { code: "REASON_REQUIRED" });
  }
  return t;
}

/** Kilit kümesi — tx DIŞI ön okuma; tx içinde aday sorgusu sevkiyatı yeniden doğrular. */
async function shipmentIdsOf(allocationIds: string[]): Promise<string[]> {
  const rows = await prisma.sackAllocation.findMany({
    where: { id: { in: allocationIds }, ...ACTIVE_SACK_ALLOCATION },
    select: { sack: { select: { shipmentId: true } } },
  });
  return [...new Set(rows.map((r) => r.sack?.shipmentId).filter((s): s is string => !!s))].sort();
}

/**
 * ⑥ Sevkiyat ↔ sipariş kümesi — hedef EKLENİR (pasif; sevkiyat DISPATCHED), bu sevkiyatta etkin
 * tahsisi kalmayan KAYNAK ÇIKAR. İkisi de şart: storno ve yeniden sevk karşılamayı YALNIZ bu
 * kümeden hesaplar — hedef yoksa sevki bayat kalır, kaynak kalırsa FIFO malı yine yanlış
 * siparişe yazar (bekçi §4/§6). İz: audit `addedOrderIds`/`removedOrderIds`.
 */
async function syncShipmentOrdersTx(
  tx: Prisma.TransactionClient,
  plan: PlannedMove[],
  orderOfLine: Map<string, string>,
): Promise<CorrectionShipmentDto[]> {
  const out: CorrectionShipmentDto[] = [];
  const shipmentIds = [...new Set(plan.map((p) => p.row.shipmentId))].sort();
  for (const sid of shipmentIds) {
    const mine = plan.filter((p) => p.row.shipmentId === sid);
    const targets = [...new Set(mine.map((p) => orderOfLine.get(p.move.toOrderLineId)!))].sort();
    const existing = new Set((await tx.shipmentOrder.findMany({ where: { shipmentId: sid }, select: { orderId: true } })).map((o) => o.orderId));
    const added = targets.filter((o) => !existing.has(o));
    if (added.length > 0) {
      await tx.shipmentOrder.createMany({ data: added.map((orderId) => ({ shipmentId: sid, orderId, isActive: false })), skipDuplicates: true });
    }
    const removed: string[] = [];
    for (const src of [...new Set(mine.map((p) => p.row.curOrderId))].sort()) {
      if (targets.includes(src) || !existing.has(src)) continue;
      const left = await tx.sackAllocation.count({
        where: { sack: { shipmentId: sid }, orderLine: { orderId: src }, ...ACTIVE_SACK_ALLOCATION },
      });
      if (left > 0) continue;
      await tx.shipmentOrder.deleteMany({ where: { shipmentId: sid, orderId: src } });
      removed.push(src);
    }
    out.push({ shipmentId: sid, shipmentNo: mine[0]!.row.shipmentNo, addedOrderIds: added, removedOrderIds: removed, documentVersion: null });
  }
  return out;
}

/** ③ + ④ — claim (birleşen etkin satırlar dahil) ve yeni satırlar. */
async function moveAllocationsTx(tx: Prisma.TransactionClient, plan: PlannedMove[], userId?: string): Promise<void> {
  const movedIds = plan.map((p) => p.row.allocId);
  const pairs = new Set(plan.map((p) => `${p.row.sackId}|${p.move.toOrderLineId}`));
  const existing = (
    await tx.sackAllocation.findMany({
      where: {
        sackId: { in: [...new Set(plan.map((p) => p.row.sackId))] },
        orderLineId: { in: [...new Set(plan.map((p) => p.move.toOrderLineId))] },
        id: { notIn: movedIds },
        ...ACTIVE_SACK_ALLOCATION,
      },
      select: { id: true, sackId: true, orderLineId: true, qty: true },
    })
  ).filter((e) => pairs.has(`${e.sackId}|${e.orderLineId}`));

  const byShipment = new Map<string, string[]>();
  const shipmentOfSack = new Map(plan.map((p) => [p.row.sackId, p.row.shipmentId]));
  for (const p of plan) byShipment.set(p.row.shipmentId, [...(byShipment.get(p.row.shipmentId) ?? []), p.row.allocId]);
  for (const e of existing) {
    const sid = shipmentOfSack.get(e.sackId!)!;
    byShipment.set(sid, [...(byShipment.get(sid) ?? []), e.id]);
  }
  for (const sid of [...byShipment.keys()].sort()) {
    const ids = byShipment.get(sid)!;
    const n = await clearAllocationsByIdTx(tx, sid, ids, userId);
    if (n !== ids.length) {
      throw AppError.conflict("Tahsis bu sırada değişti (storno ya da yeniden hesap) — listeyi yenileyip tekrar deneyin", {
        code: "ALLOCATION_STALE", shipmentId: sid,
      });
    }
  }

  const merged = new Map<string, { sackId: string; sackNo: string | null; orderLineId: string; qty: Prisma.Decimal }>();
  const add = (sackId: string, sackNo: string | null, orderLineId: string, qty: Prisma.Decimal.Value): void => {
    const k = `${sackId}|${orderLineId}`;
    const cur = merged.get(k);
    merged.set(k, { sackId, sackNo: cur?.sackNo ?? sackNo, orderLineId, qty: (cur?.qty ?? new Prisma.Decimal(0)).plus(qty) });
  };
  for (const p of plan) add(p.row.sackId, p.row.sackNo, p.move.toOrderLineId, p.row.qty);
  for (const e of existing) add(e.sackId!, null, e.orderLineId, e.qty);
  await tx.sackAllocation.createMany({ data: [...merged.values()] });
}

/** Çekirdek — önizleme ve uygulama AYNI yoldan geçer; `apply` yalnız belge + makbuz ekler. */
async function correctTx(
  tx: Prisma.TransactionClient,
  input: { moves: CorrectionMove[]; shipmentIds: string[]; enTolerans: number },
  userId?: string,
  /** Kilitlerden SONRA, ilk yazımdan ÖNCE — uygulama tembel irsaliye v1'ini burada garantiler. */
  onLocked?: () => Promise<void>,
): Promise<CorrectionResultDto> {
  for (const sid of input.shipmentIds) await lockShipmentScopeTx(tx, sid);
  if (onLocked) await onLocked();
  const rows: MisallocationRawRow[] = await loadMisallocationRows(
    tx, { mode: "ids", allocationIds: input.moves.map((m) => m.allocationId) }, input.enTolerans,
  );
  const plan = validateCorrectionPlan(input.moves, rows, input.shipmentIds);
  await moveAllocationsTx(tx, plan, userId);

  const targetLines = await tx.orderLine.findMany({
    where: { id: { in: [...new Set(plan.map((p) => p.move.toOrderLineId))] } },
    select: { id: true, orderId: true },
  });
  const orderOfLine = new Map(targetLines.map((l) => [l.id, l.orderId]));
  const orderIds = [...new Set([...plan.map((p) => p.row.curOrderId), ...targetLines.map((l) => l.orderId)])];
  const lockRows = await tx.orderLine.findMany({ where: { orderId: { in: orderIds } }, select: { id: true } });
  await touchOrderLinesTx(tx, lockRows.map((l) => l.id));
  const before = await readOrderSnaps(tx, orderIds);

  const shipments = await syncShipmentOrdersTx(tx, plan, orderOfLine);
  await recomputeOrderStatusForOrdersTx(tx, orderIds, { releaseManualCloseIfMet: true });
  const after = await readOrderSnaps(tx, orderIds);
  const lineAfter = new Map(
    (await tx.orderLine.findMany({ where: { id: { in: [...orderOfLine.keys()] } }, select: { id: true, quantity: true, shippedQty: true } }))
      .map((l) => [l.id, l]),
  );
  return correctionOrderDtos({ plan, orderOfLine, before, after, lineAfter, shipments });
}

/** ÖNİZLEME — aynı motor, tx sonda GERİ SARILIR (yazma yok, makbuz/belge yok). */
export async function previewMisallocationCorrection(
  input: { moves: CorrectionMove[] },
): Promise<ApiResponse<CorrectionResultDto>> {
  const { moves } = normalizeCorrectionMoves(input.moves);
  const shipmentIds = await shipmentIdsOf(moves.map((m) => m.allocationId));
  const enTolerans = await readShippingAllocWidthToleranceCm();
  try {
    await prisma.$transaction(async (tx) => {
      throw new PreviewRollback(await correctTx(tx, { moves, shipmentIds, enTolerans }));
    });
  } catch (e) {
    if (e instanceof PreviewRollback) return { success: true, data: e.result };
    throw e;
  }
  throw AppError.internal("Önizleme geri sarılamadı");
}

type ReceiptRow = { movesKey: string; result: Prisma.JsonValue };

/** UYGULA — tek tx; çift gönderim (aynı clientToken) tek düzeltmedir. */
export async function applyMisallocationCorrection(
  input: { moves: CorrectionMove[]; reason: string; clientToken: string },
  userId?: string,
): Promise<ApiResponse<CorrectionResultDto>> {
  const { moves, movesKey } = normalizeCorrectionMoves(input.moves);
  const reason = normalizeCorrectionReason(input.reason);
  const respond = (result: CorrectionResultDto): ApiResponse<CorrectionResultDto> => ({
    success: true, data: result, message: `${result.moves.length} tahsis asıl siparişine taşındı — sipariş defteri güncellendi`,
  });
  const replay = tokenReplay<ReceiptRow, ApiResponse<CorrectionResultDto>>({
    find: (db, token) => db.sackAllocationCorrection.findUnique({ where: { clientToken: token }, select: { movesKey: true, result: true } }),
    alive: { neverDies: "düzeltme makbuzu geri alınmaz — iş sonucu SackAllocation defterinde" },
    identity: (p) => [{ ad: "moves", mevcut: p.movesKey, gelen: movesKey }],
    collision: "Bu işlem anahtarı başka bir taşıma listesiyle kullanılmış — ekranı yenileyip yeniden deneyin.",
    respond: (p) => respond(p.result as unknown as CorrectionResultDto),
  });
  return replay.run(input.clientToken, async () => {
    const shipmentIds = await shipmentIdsOf(moves.map((m) => m.allocationId));
    if (shipmentIds.length > CORRECTION_MAX_SHIPMENTS_PER_APPLY) {
      throw AppError.badRequest(
        `Tek seferde en çok ${CORRECTION_MAX_SHIPMENTS_PER_APPLY} sevkiyat düzeltilebilir (seçimde ${shipmentIds.length} var) — seçimi parçalara bölün`,
        { code: "TOO_MANY_SHIPMENTS", max: CORRECTION_MAX_SHIPMENTS_PER_APPLY, count: shipmentIds.length },
      );
    }
    const enTolerans = await readShippingAllocWidthToleranceCm();
    const baselines: { id: string; documentNo: string; shipmentId: string }[] = [];
    const result = await prisma.$transaction(async (tx) => {
      // ⑧ öncesi: hiç donmuş irsaliyesi olmayan (eski) sevkiyatta değişiklik ÖNCESİ içerik
      // v1 (reconstructed) doğar, aşağıdaki freeze v2'yi yazar — eski hâl tarihsel kalır.
      const r = await correctTx(tx, { moves, shipmentIds, enTolerans }, userId, async () => {
        for (const sid of shipmentIds) {
          const b = await printedDocumentService.ensureBaselineVersionTx(tx, PrintedDocType.SHIPMENT_DISPATCH, sid);
          if (b) baselines.push({ ...b, shipmentId: sid });
        }
      });
      for (const s of r.shipments) {
        await printedDocumentService.freezeForSource(tx, PrintedDocType.SHIPMENT_DISPATCH, s.shipmentId, userId);
        const v = await tx.printedDocument.findFirst({
          where: { docType: PrintedDocType.SHIPMENT_DISPATCH, sourceId: s.shipmentId },
          orderBy: { version: "desc" }, select: { version: true },
        });
        s.documentVersion = v?.version ?? null;
      }
      await tx.sackAllocationCorrection.create({
        data: { clientToken: input.clientToken, reason, movesKey, result: r as unknown as Prisma.InputJsonValue, createdById: userId ?? null },
      });
      return r;
    });
    await auditCorrection(result, reason, userId);
    for (const b of baselines) {
      await AuditService.log({
        userId: undefined, action: "CREATE", tableName: "PRINTED_DOCUMENT", recordId: b.id,
        newData: { docType: PrintedDocType.SHIPMENT_DISPATCH, sourceId: b.shipmentId, documentNo: b.documentNo, event: "LAZY_RECONSTRUCT" },
      });
    }
    return respond(result);
  });
}

/** Audit — tx DIŞINDA, best-effort: her sevkiyat + her etkilenen sipariş, gerekçeyle. */
async function auditCorrection(r: CorrectionResultDto, reason: string, userId?: string): Promise<void> {
  for (const s of r.shipments) {
    await AuditService.log({
      userId, action: "UPDATE", tableName: "SHIPMENT", recordId: s.shipmentId,
      newData: {
        kind: "ALLOCATION_CORRECTION", reason, shipmentNo: s.shipmentNo,
        moves: r.moves.filter((m) => m.shipmentId === s.shipmentId),
        addedOrderIds: s.addedOrderIds, removedOrderIds: s.removedOrderIds, documentVersion: s.documentVersion,
      },
    });
  }
  for (const o of r.orders) {
    await AuditService.log({
      userId, action: "UPDATE", tableName: "ORDER", recordId: o.orderId,
      oldData: { shippedQty: o.before.shippedQty, status: o.before.status, manualClosed: o.before.manualClosed },
      newData: {
        kind: "ALLOCATION_CORRECTION", reason, shippedQty: o.after.shippedQty, status: o.after.status,
        manualClosed: o.after.manualClosed, manualCloseReleased: o.before.manualClosed && !o.after.manualClosed,
      },
    });
  }
}

