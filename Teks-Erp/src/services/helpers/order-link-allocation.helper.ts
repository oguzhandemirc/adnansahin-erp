// =============================================================================
// İŞ EMRİ METRESİNİN SİPARİŞLERE PAYLAŞTIRILMASI — TEK KAYNAK (2026-11-16)
// =============================================================================
// Paylaştırma yalnız PLANDIR: açık bağ satırının `allocatedQty` kolonunda durur.
// Top↔sipariş bağı YARATMAZ; `SackAllocation`, `OrderLine.shippedQty`, iş emri
// `orderedMeters` ve patron bulutu `siparisMetre` bundan OKUNMAZ. Bulut yalnız
// gösterim için `siparisPaylari`/`isEmriPaylari` taşır (2.13.2, `plannedQtyOf`; `siparisPaylari`
// 2026-11-29'dan beri ETKİN payla — örtük tam pay dahil; `isEmriPaylari` saklananla, bkz. katalog notu).
// Liste sütunları (2026-11-28): iş emri `allocation` = `summarizeAllocations`, sipariş
// `allocatedMeters`/`measuredMeters` = `summarizeOrderAllocations` — gösterim, where'e girmez.
//
// Kurallar (kullanıcı kararı 2026-11-16):
//   • Tavan = iş emrine giren ham metre (`computeWoInput`); top yoksa `targetQuantity`;
//     ikisi de yoksa tavan yok. Σ açık bağ `allocatedQty` > tavan → 400 `ALLOCATION_OVER_BASIS`.
//   • Sipariş satırının açığını (miktar − sevk) aşmak ENGEL DEĞİL, uyarıdır.
//   • MT dışı satıra metre (> 0) paylaştırılamaz → 400 `ALLOCATION_UNIT_NOT_MEASURED`.
//   • Yalnız AÇIK bağa yazılır; bağlı olmayan satır 400 `ORDER_LINK_NOT_ACTIVE`,
//     yazım anında bağ koparılmışsa 409 `ORDER_LINK_CHANGED`.
//   • CANCELLED/SUPERSEDED iş emri 409 `WO_PLAN_FROZEN`.
// Yazan her yol tx'in İLK ifadesi olarak `touchWorkOrderTx` ile iş emri satırını kilitler.
//
// ÖRTÜK TAM PAY (kullanıcı kararı 2026-11-29): iş emrinin TAM OLARAK BİR açık bağı varsa, o
// bağda elle metre yoksa (`allocatedQty` = 0), kalem aktif + metre birimliyse ve tavan
// biliniyorsa → ETKİN pay = tavanın tamamı (sipariş açığıyla kırpılmaz). TÜRETİLİR, SAKLANMAZ
// (`loadImplicitAllocations`); okuma yüzleri (liste/detay özeti, sipariş `allocatedMeters`,
// bulut `is-emri.siparisPaylari`) etkin değeri okur. Tavan kapısı ve yazma yolu yalnız
// SAKLANAN `allocatedQty`ye bakar — örtük pay hiçbir kapıya girmez.
// =============================================================================

import { Prisma, WorkOrderStatus } from "@prisma/client";
import prisma from "../../lib/prisma";
import { AppError } from "../../utils/app-error";
import { computeWoInput, type WoInput } from "./coverage.helper";
import { ACTIVE_ORDER_LINK } from "./order-link.helper";
import { ACTIVE_LINE, isActiveLine, isMeasuredLine, MEASURED_LINE } from "./order-line-scope.helper";
import { recordWorkOrderFieldChangesTx, type WorkOrderEventCtx } from "./workorder-event.helper";

type Tx = Prisma.TransactionClient;
type Db = Tx | typeof prisma;

export const ALLOCATION_OVER_BASIS_CODE = "ALLOCATION_OVER_BASIS";
export const ALLOCATION_UNIT_NOT_MEASURED_CODE = "ALLOCATION_UNIT_NOT_MEASURED";
export const ORDER_LINK_NOT_ACTIVE_CODE = "ORDER_LINK_NOT_ACTIVE";
export const ORDER_LINK_CHANGED_CODE = "ORDER_LINK_CHANGED";
/** İş emri hareket defterindeki alan adı (FIELD_CHANGED, satır başına bir olay). */
export const ORDER_ALLOCATION_FIELD = "orderAllocation";
export const ORDER_ALLOCATION_TRIGGER = "ORDER_ALLOCATION";

const ALLOCATION_FROZEN: WorkOrderStatus[] = [WorkOrderStatus.CANCELLED, WorkOrderStatus.SUPERSEDED];

/** INPUT = giren ham metre · TARGET = hedef metre (top yok) · NONE = tavan yok. */
export type AllocationBasisKind = "INPUT" | "TARGET" | "NONE";

export interface AllocationSummary {
  basis: number | null;
  basisKind: AllocationBasisKind;
  /** Σ açık bağ `allocatedQty` — örtük tam payda (`implicit`) tavanın tamamı. */
  allocated: number;
  /** basis − allocated (tavan yoksa null). Negatif olabilir: tavan sonradan düştüyse (top çıkarıldı). */
  remaining: number | null;
  /** true = tek açık bağ, elle metre yok → `allocated` tavandan TÜRETİLDİ (saklanmadı). */
  implicit: boolean;
}

export interface AllocationEntry {
  orderLineId: string;
  allocatedQty: number;
}

const D = (v: Prisma.Decimal.Value): Prisma.Decimal => new Prisma.Decimal(v);
const fmt = (d: Prisma.Decimal): string => `${Number(d.toDecimalPlaces(3)).toLocaleString("tr-TR")} m`;

/**
 * Bağın PLANLANAN metresi (okuma yüzü, tek tanım): `allocatedQty` > 0 ise o, 0 = paylaştırma yok → null.
 * Tambur bağlamı `plannedQty` ve patron bulutu `paylastirilanMetre` bunu çağırır.
 */
export function plannedQtyOf(allocatedQty: Prisma.Decimal.Value | null | undefined): number | null {
  const n = allocatedQty == null ? 0 : Number(allocatedQty);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Ön planda gösterilecek metre — tablet Tambur kuralının (`mobil/src/screens/Modules/Tambur/orderLineDisplayQty.ts`)
 * SUNUCU İKİZİ; iki tanımın eşitliğini `test_patron_bulut_is_emri` aynı matriste ölçer. Planlanan > 0 ise o,
 * yoksa siparişin metresi (negatif/boş → 0).
 */
export function orderLineDisplayQty(line: { orderedQty: number; plannedQty: number | null | undefined }): { qty: number; planned: boolean } {
  const planned = line.plannedQty;
  if (typeof planned === "number" && Number.isFinite(planned) && planned > 0) return { qty: planned, planned: true };
  return { qty: Math.max(0, line.orderedQty || 0), planned: false };
}

export type AllocationBasis = { basis: Prisma.Decimal | null; basisKind: AllocationBasisKind };

/**
 * Paylaştırma tavanı — tek tanım, iş emri kümesi için (liste sayfası tek turda).
 * `input` verilirse (`computeWoInput` sonucu, aynı küme) yeniden hesaplanmaz.
 */
async function readAllocationBases(
  db: Db,
  workOrderIds: string[],
  input?: Map<string, WoInput>,
): Promise<Map<string, AllocationBasis>> {
  const out = new Map<string, AllocationBasis>();
  const ids = [...new Set(workOrderIds)];
  if (ids.length === 0) return out;
  const inputByWo = input ?? (await computeWoInput(db, ids));
  const needTarget = ids.filter((id) => !((inputByWo.get(id)?.count ?? 0) > 0));
  const targets = needTarget.length
    ? await db.workOrder.findMany({ where: { id: { in: needTarget } }, select: { id: true, targetQuantity: true } })
    : [];
  const targetById = new Map(targets.map((w) => [w.id, w.targetQuantity]));
  for (const id of ids) {
    const inp = inputByWo.get(id);
    if (inp && inp.count > 0) { out.set(id, { basis: D(inp.meters), basisKind: "INPUT" }); continue; }
    const t = targetById.get(id);
    if (t != null && D(t).gt(0)) { out.set(id, { basis: D(t), basisKind: "TARGET" }); continue; }
    out.set(id, { basis: null, basisKind: "NONE" });
  }
  return out;
}

/** Paylaştırma tavanı — tek iş emri (yazım yolu). */
export async function readAllocationBasis(db: Db, workOrderId: string): Promise<AllocationBasis> {
  return (await readAllocationBases(db, [workOrderId])).get(workOrderId)!;
}

/** Σ açık bağ `allocatedQty`, iş emri başına (tek groupBy). */
async function sumAllocatedByWorkOrder(db: Db, workOrderIds: string[]): Promise<Map<string, Prisma.Decimal>> {
  const out = new Map<string, Prisma.Decimal>();
  const ids = [...new Set(workOrderIds)];
  if (ids.length === 0) return out;
  const rows = await db.workOrderToOrderLine.groupBy({
    by: ["workOrderId"],
    where: { workOrderId: { in: ids }, ...ACTIVE_ORDER_LINK },
    _sum: { allocatedQty: true },
  });
  for (const r of rows) out.set(r.workOrderId, D(r._sum.allocatedQty ?? 0));
  return out;
}

function toSummary({ basis, basisKind }: AllocationBasis, allocated: Prisma.Decimal, implicit = false): AllocationSummary {
  return {
    basis: basis ? Number(basis) : null,
    basisKind,
    allocated: Number(allocated),
    remaining: basis ? Number(basis.minus(allocated)) : null,
    implicit,
  };
}

/** Tek siparişe bağlı iş emrinin örtük payı: hangi bağ, kaç metre (= tavan). */
export interface ImplicitAllocation {
  orderLineId: string;
  qty: Prisma.Decimal;
}

/**
 * ÖRTÜK TAM PAY — tek tanım (2026-11-29). İş emri başına: TAM OLARAK BİR açık bağ ∧ o bağda
 * `allocatedQty` = 0 ∧ kalem aktif + metre birimli ∧ tavan biliniyor → {bağ, tavan}. Koşulu
 * tutmayan iş emri haritada YOKTUR. Saklanmaz; top girdikçe tavanla birlikte kendiliğinden değişir.
 * `opts.bases`/`opts.input` = çağıranın zaten okuduğu tavan/giren (aynı küme, ikinci tur yok).
 */
export async function loadImplicitAllocations(
  db: Db,
  workOrderIds: string[],
  opts: { bases?: Map<string, AllocationBasis>; input?: Map<string, WoInput> } = {},
): Promise<Map<string, ImplicitAllocation>> {
  const out = new Map<string, ImplicitAllocation>();
  const ids = [...new Set(workOrderIds)];
  if (ids.length === 0) return out;
  const links = await db.workOrderToOrderLine.findMany({
    where: { workOrderId: { in: ids }, ...ACTIVE_ORDER_LINK },
    select: { workOrderId: true, orderLineId: true, allocatedQty: true, orderLine: { select: { unit: true, cancelledAt: true } } },
  });
  const byWo = new Map<string, typeof links>();
  for (const l of links) byWo.set(l.workOrderId, [...(byWo.get(l.workOrderId) ?? []), l]);
  const candidates = new Map<string, string>();
  for (const [wo, ls] of byWo) {
    if (ls.length !== 1) continue;
    const l = ls[0]!;
    if (D(l.allocatedQty).gt(0) || !isMeasuredLine(l.orderLine) || !isActiveLine(l.orderLine)) continue;
    candidates.set(wo, l.orderLineId);
  }
  if (candidates.size === 0) return out;
  const bases = opts.bases ?? (await readAllocationBases(db, [...candidates.keys()], opts.input));
  for (const [wo, orderLineId] of candidates) {
    const b = bases.get(wo);
    if (b?.basis && b.basis.gt(0)) out.set(wo, { orderLineId, qty: b.basis });
  }
  return out;
}

/** Bağın ETKİN payı: örtük tam payın bağıysa tavan, değilse saklanan `allocatedQty`. */
export function effectiveAllocatedQty(
  link: { orderLineId: string; allocatedQty: Prisma.Decimal.Value },
  implicit: ImplicitAllocation | undefined,
): Prisma.Decimal {
  return implicit && implicit.orderLineId === link.orderLineId ? implicit.qty : D(link.allocatedQty);
}

/**
 * Okuma yüzü, iş emri KÜMESİ için (liste: sayfa başına sabit sorgu) — detay
 * `summarizeAllocation` bunun tek elemanlı hâlidir; iki yüzey aynı sayıyı söyler.
 * `opts.input` = çağıranın zaten hesapladığı `computeWoInput` (aynı küme).
 * Örtük tam payda `allocated` = tavan, `implicit` = true.
 */
export async function summarizeAllocations(
  db: Db,
  workOrderIds: string[],
  opts: { input?: Map<string, WoInput> } = {},
): Promise<Map<string, AllocationSummary>> {
  const bases = await readAllocationBases(db, workOrderIds, opts.input);
  const sums = await sumAllocatedByWorkOrder(db, workOrderIds);
  const implicit = await loadImplicitAllocations(db, workOrderIds, { bases });
  const out = new Map<string, AllocationSummary>();
  for (const [id, b] of bases) {
    const imp = implicit.get(id);
    out.set(id, imp ? toSummary(b, imp.qty, true) : toSummary(b, sums.get(id) ?? D(0)));
  }
  return out;
}

/** Okuma yüzü (detay) — sunucu hesaplar, istemci hesaplamaz. */
export async function summarizeAllocation(
  db: Db,
  workOrderId: string,
): Promise<AllocationSummary> {
  return (await summarizeAllocations(db, [workOrderId])).get(workOrderId)!;
}

/**
 * Sipariş tarafında SAYILAN bağ: açık bağ (`ACTIVE_ORDER_LINK`) VE iş emri paylaştırmaya
 * kapalı değil (`ALLOCATION_FROZEN` dışı). İptal edilen iş emri bağını koparmaz ve
 * `allocatedQty`si donar; o metre artık üretilmeyeceği için siparişe "bağlanan" sayılmaz.
 * İş emri yüzü (`summarizeAllocations`) kendi iş emrini statüsünden bağımsız özetler.
 */
export const COUNTED_ORDER_ALLOCATION_LINK = {
  ...ACTIVE_ORDER_LINK,
  workOrder: { status: { notIn: ALLOCATION_FROZEN } },
} satisfies Prisma.WorkOrderToOrderLineWhereInput;

export interface OrderAllocationTotals {
  /** Σ sayılan bağın ETKİN payı (`effectiveAllocatedQty`: örtük tam pay dahil), yalnız aktif + metre birimli kalemlerde. */
  allocatedMeters: number;
  /** Σ aktif + metre birimli kalem miktarı; metre birimli aktif kalem yoksa null. */
  measuredMeters: number | null;
}

/**
 * Sipariş başına "iş emirlerine bağlanan / metre toplamı" — tek kaynak (liste sütunu).
 * Tek sorgu: aktif (`ACTIVE_LINE`) ve ölçülen (`MEASURED_LINE`) kalemler + sayılan bağları.
 */
export async function summarizeOrderAllocations(
  db: Db,
  orderIds: string[],
): Promise<Map<string, OrderAllocationTotals>> {
  const out = new Map<string, OrderAllocationTotals>();
  const ids = [...new Set(orderIds)];
  if (ids.length === 0) return out;
  for (const id of ids) out.set(id, { allocatedMeters: 0, measuredMeters: null });
  const lines = await db.orderLine.findMany({
    where: { orderId: { in: ids }, ...ACTIVE_LINE, ...MEASURED_LINE },
    select: {
      id: true,
      orderId: true,
      quantity: true,
      workOrderLinks: { where: COUNTED_ORDER_ALLOCATION_LINK, select: { workOrderId: true, allocatedQty: true } },
    },
  });
  // Örtük tam pay yalnız elle metresi olmayan bağın iş emrinde aranır (tek tanım, saklanmaz).
  const zeroWos = lines.flatMap((l) => l.workOrderLinks.filter((k) => !D(k.allocatedQty).gt(0)).map((k) => k.workOrderId));
  const implicit = await loadImplicitAllocations(db, zeroWos);
  const acc = new Map<string, { allocated: Prisma.Decimal; measured: Prisma.Decimal }>();
  for (const l of lines) {
    const a = acc.get(l.orderId) ?? { allocated: D(0), measured: D(0) };
    a.measured = a.measured.plus(l.quantity);
    for (const k of l.workOrderLinks) {
      a.allocated = a.allocated.plus(effectiveAllocatedQty({ orderLineId: l.id, allocatedQty: k.allocatedQty }, implicit.get(k.workOrderId)));
    }
    acc.set(l.orderId, a);
  }
  for (const [id, a] of acc) out.set(id, { allocatedMeters: Number(a.allocated), measuredMeters: Number(a.measured) });
  return out;
}

/**
 * Tavan aşımı → 400 (tx içinde çağrılır; fırlatınca yazım geri alınır). Yalnız SAKLANAN
 * `allocatedQty`yi sayar; dönen özet de saklananı söyler (`implicit` hep false) — örtük pay kapıya girmez.
 */
export async function assertAllocationWithinBasisTx(tx: Tx, workOrderId: string): Promise<AllocationSummary> {
  const { basis, basisKind } = await readAllocationBasis(tx, workOrderId);
  const allocated = (await sumAllocatedByWorkOrder(tx, [workOrderId])).get(workOrderId) ?? D(0);
  if (basis && allocated.gt(basis)) {
    const label = basisKind === "INPUT" ? "iş emrine giren" : "iş emrinin hedef";
    throw AppError.badRequest(
      `Paylaştırılan toplam ${fmt(allocated)}, ${label} metre ${fmt(basis)} — ${fmt(allocated.minus(basis))} fazla. ` +
        "Siparişlere en fazla giren metre kadar paylaştırabilirsiniz.",
      {
        code: ALLOCATION_OVER_BASIS_CODE,
        basis: Number(basis),
        basisKind,
        allocated: Number(allocated),
        remaining: Number(basis.minus(allocated)),
      },
    );
  }
  return toSummary({ basis, basisKind }, allocated);
}

export interface AllocationChange {
  orderLineId: string;
  orderNumber: string;
  from: number;
  to: number;
}

/**
 * Paylaştırmayı yazar — ÇAĞIRAN tx'i açar ve İLK ifade olarak `touchWorkOrderTx` koşar.
 * Gönderilmeyen açık bağın miktarı KORUNUR (kısmi güncelleme). Yazım satır başına
 * `updateMany WHERE {id, unlinkedAt:null}`, sıralı; 0 satır = bağ koparıldı → 409.
 */
export async function applyOrderLinkAllocationsTx(
  tx: Tx,
  workOrderId: string,
  entries: AllocationEntry[],
  ctx: WorkOrderEventCtx,
): Promise<{ changes: AllocationChange[]; warnings: string[]; summary: AllocationSummary }> {
  const wo = await tx.workOrder.findUnique({
    where: { id: workOrderId },
    select: { id: true, workOrderNumber: true, status: true },
  });
  if (!wo) throw AppError.notFound("İş emri bulunamadı");
  if (ALLOCATION_FROZEN.includes(wo.status)) {
    throw AppError.conflict(
      `${wo.workOrderNumber} iptal edilmiş/devredilmiş durumda (${wo.status}) — paylaştırma değiştirilemez.`,
      { code: "WO_PLAN_FROZEN", status: wo.status },
    );
  }

  const seen = new Set<string>();
  for (const e of entries) {
    if (seen.has(e.orderLineId)) throw AppError.badRequest("Aynı sipariş satırı iki kez gönderildi.");
    seen.add(e.orderLineId);
  }

  const links = await tx.workOrderToOrderLine.findMany({
    where: { workOrderId, orderLineId: { in: [...seen] }, ...ACTIVE_ORDER_LINK },
    select: {
      id: true,
      orderLineId: true,
      allocatedQty: true,
      orderLine: { select: { unit: true, quantity: true, shippedQty: true, order: { select: { orderNumber: true } } } },
    },
  });
  const byLine = new Map(links.map((l) => [l.orderLineId, l]));
  const missing = entries.filter((e) => !byLine.has(e.orderLineId));
  if (missing.length > 0) {
    throw AppError.badRequest(
      `${missing.length} sipariş satırı bu iş emrine bağlı değil — ekranı yenileyip tekrar deneyin.`,
      { code: ORDER_LINK_NOT_ACTIVE_CODE, orderLineIds: missing.map((m) => m.orderLineId) },
    );
  }

  const changes: AllocationChange[] = [];
  const warnings: string[] = [];
  for (const e of entries) {
    const link = byLine.get(e.orderLineId)!;
    const to = D(e.allocatedQty).toDecimalPlaces(3);
    const orderNumber = link.orderLine.order.orderNumber;
    if (to.gt(0) && !isMeasuredLine(link.orderLine)) {
      throw AppError.badRequest(
        `${orderNumber}: metre dışı birimli sipariş satırına metre paylaştırılamaz (${link.orderLine.unit}).`,
        { code: ALLOCATION_UNIT_NOT_MEASURED_CODE, orderLineId: e.orderLineId },
      );
    }
    if (isMeasuredLine(link.orderLine)) {
      const open = Prisma.Decimal.max(0, D(link.orderLine.quantity).minus(link.orderLine.shippedQty));
      if (to.gt(open)) warnings.push(`${orderNumber}: paylaştırılan ${fmt(to)}, siparişin açığı ${fmt(open)}.`);
    }
    const from = D(link.allocatedQty);
    if (from.equals(to)) continue;
    const w = await tx.workOrderToOrderLine.updateMany({
      where: { id: link.id, ...ACTIVE_ORDER_LINK },
      data: { allocatedQty: to },
    });
    if (w.count === 0) {
      throw AppError.conflict(`${orderNumber} bağı bu sırada koparıldı — ekranı yenileyin.`, { code: ORDER_LINK_CHANGED_CODE });
    }
    changes.push({ orderLineId: e.orderLineId, orderNumber, from: Number(from), to: Number(to) });
  }

  const summary = await assertAllocationWithinBasisTx(tx, workOrderId);

  if (changes.length > 0) {
    await recordWorkOrderFieldChangesTx(
      tx,
      workOrderId,
      changes.map((c) => ({
        field: ORDER_ALLOCATION_FIELD,
        from: String(c.from),
        to: String(c.to),
        fromLabel: `${c.orderNumber}: ${fmt(D(c.from))}`,
        toLabel: `${c.orderNumber}: ${fmt(D(c.to))}`,
      })),
      ctx,
    );
  }
  return { changes, warnings, summary };
}
