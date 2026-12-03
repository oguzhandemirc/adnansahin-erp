// =============================================================================
// BEKÇİ — YANLIŞ SİPARİŞE SAYILMIŞ SEVK TAHSİSİ: TEŞHİS + DÜZELTME (2026-12-03)
// Çalıştır: npx tsx scripts/run-all-tests.ts test_shipment_allocation_correction
// =============================================================================
// Vaka (SIP2610260001): iki sipariş aynı kumaş; İE YENİ siparişe bağlı, sevkiyat ESKİ
// siparişe bağlı DISPATCHED, tahsis eskide. Eski sipariş COMPLETED görünür, yeni açık.
//
// §1 TEŞHİS   — satır + doğru öneri; İE'siz mal ve başka müşteri vakası dönmez; çok aday işaretli; cursor
// §2 ÖNİZLEME — aynı motor koşar, hiçbir şey yazılmaz
// §3 UYGULA   — yeni sipariş sevki = taşınan metre, eski COMPLETED→PARTIAL_SHIPPED, eski satır
//               damgalı (silinmedi), ShipmentOrder kümesi güncel, irsaliye v+1, audit
// §4 ELLE KAPALI — defter yetiyorsa otomatik COMPLETED (manualClosedById NULL), yetmiyorsa elle kalır;
//               etkin tahsisi kalmayan kaynak kümeden çıkar
// §5 KAPILAR  — aynı clientToken tek işlem; başka listeyle aynı token 409; bayat 409; aday dışı 400
// §6 STORNO + YENİDEN SEVK — FIFO düzeltmeyi geri bozmaz (hedef sipariş bayat kalmaz)
// §7 YARIŞ    — claim anında tahsis başka tx'te damgalanmışsa 409 (claim koşulu)
// §8 UYARI    — storno + onarım önizlemesi `allocationCorrected`: düzeltilmişte dolu,
//               düzeltilmemişte/yalnız önizlenmişte null; engel değil (canUndo)
// §9 TEMBEL v1 — hiç donmuş irsaliyesi olmayan sevkiyatta düzeltme: v1 reconstructed (ÖNCESİ)
//               + v2 (SONRASI); basılmışta yalnız v+1
// §10 TAVAN   — uygulama isteği başına en çok CORRECTION_MAX_SHIPMENTS_PER_APPLY sevkiyat (aşan 400
//               TOO_MANY_SHIPMENTS, yazmaz); önizleme tavansız; parçalı gönderim kabul
// §11 İPTAL KAYNAK — kısmen sevkli + "kalanı iptal" edilmiş kalemdeki yanlış tahsis listelenir ve taşınır
// =============================================================================
// ⭐ NEGATİF SONDALAR (2026-12-03, ölçüldü; her biri md5 ile geri alındı):
//   1) clearAllocationsByIdTx where'inden `...ACTIVE_SACK_ALLOCATION` kaldır → §7 KIRMIZI
//   2) validateCorrectionPlan'dan TARGET_NOT_CANDIDATE dalını kaldır → §5 aday dışı KIRMIZI
//   3) correctTx'ten recomputeOrderStatusForOrdersTx çağrısını kaldır → §3/§4 KIRMIZI
//   4) syncShipmentOrdersTx'te kaynak çıkarmayı kaldır → §4 küme + §6 KIRMIZI
//   5) loadAllocationCorrectedMark hep null dönsün → §8 iki satır KIRMIZI
//   6) correctTx'te `onLocked` (ensureBaselineVersionTx) çağrısını kaldır → §9 basılmamış KIRMIZI (yalnız v1)
//   7) applyMisallocationCorrection'dan sevkiyat tavanı kontrolünü kaldır → §10 KIRMIZI
//   8) helper `base` CTE'sinde kaynak kaleme `AND cl."cancelledAt" IS NULL` ekle → §11 iki satır KIRMIZI
//      (satır listelenmez; düzeltme 409 ALLOCATION_STALE)
// =============================================================================
import { randomUUID } from "node:crypto";
import { ItemType, RollStatus } from "@prisma/client";
import prisma, { pool } from "../src/lib/prisma";
import { ShippingService } from "../src/services/shipping.service";
import { listMisallocatedAllocations } from "../src/services/misallocated-allocation.service";
import { orderService } from "../src/routes/order.routes";
import {
  applyMisallocationCorrection,
  CORRECTION_MAX_SHIPMENTS_PER_APPLY,
  previewMisallocationCorrection,
} from "../src/services/shipment-allocation-correction.service";
import { fixtureWarehouseId } from "./fixture-warehouse";
import { ensureTestAdmin } from "./fixture-test-user";

let pass = 0;
let fail = 0;
function check(label: string, ok: boolean, detail = ""): void {
  if (ok) { pass++; console.log(`✅ ${label}${detail ? ` — ${detail}` : ""}`); }
  else { fail++; console.error(`❌ ${label}${detail ? ` — ${detail}` : ""}`); }
}
const kanon = (v: unknown): string => JSON.stringify(v, (_k, x: unknown) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const code = (e: unknown): string => String((e as { details?: { code?: string } })?.details?.code ?? (e as Error)?.message ?? e);
const status = (e: unknown): number => Number((e as { statusCode?: number })?.statusCode ?? 0);

const STAMP = `TSTSAC${Date.now().toString().slice(-7)}`;
const svc = new ShippingService();
const T = { customer: [] as string[], item: [] as string[], order: [] as string[], wo: [] as string[], batch: [] as string[], sack: [] as string[], roll: [] as string[], shipment: [] as string[] };
let ADMIN = "";
let ITEM = "";
let WH = "";
let n = 0;

async function mkOrder(customerId: string, qty: number, manualClosed = false): Promise<{ id: string; line: string }> {
  n++;
  const o = await prisma.order.create({
    data: {
      orderNumber: `${STAMP}-S${n}`, customerId,
      status: manualClosed ? "COMPLETED" : "APPROVED",
      ...(manualClosed ? { manualClosedById: ADMIN, manualCloseReason: "fikstür elle kapalı", completedAt: new Date() } : {}),
      lines: { create: [{ itemId: ITEM, quantity: qty, unit: "MT" }] },
    },
    select: { id: true, lines: { select: { id: true } } },
  });
  T.order.push(o.id);
  return { id: o.id, line: o.lines[0]!.id };
}
async function mkWoBatch(lineIds: string[]): Promise<string> {
  n++;
  const wo = await prisma.workOrder.create({
    data: { workOrderNumber: `${STAMP}-IE${n}`, status: "IN_PROGRESS", type: "ORDER_PRODUCTION", targetItemId: ITEM },
    select: { id: true },
  });
  T.wo.push(wo.id);
  for (const l of lineIds) await prisma.workOrderToOrderLine.create({ data: { workOrderId: wo.id, orderLineId: l } });
  const b = await prisma.batch.create({ data: { batchNumber: `${STAMP}-B${n}`, workOrderId: wo.id }, select: { id: true } });
  T.batch.push(b.id);
  return b.id;
}
async function mkSack(customerId: string, qty: number, batchId: string | null): Promise<string> {
  n++;
  const s = await prisma.sack.create({ data: { sackNo: `${STAMP}-C${n}`, customerId }, select: { id: true } });
  T.sack.push(s.id);
  const r = await prisma.roll.create({
    data: { warehouseId: WH, barcode: `${STAMP}-R${n}`, itemId: ITEM, initialQty: qty, currentQty: qty, status: RollStatus.WAREHOUSE, sackId: s.id, batchId, createdById: ADMIN },
    select: { id: true },
  });
  T.roll.push(r.id);
  return s.id;
}
async function mkShipment(customerId: string, sackIds: string[], orderIds: string[]): Promise<string> {
  const kur = (await svc.createShipment({ customerId, sackIds, orderIds }, ADMIN)) as { data: { id: string } };
  T.shipment.push(kur.data.id);
  const sh = await prisma.shipment.findUnique({ where: { id: kur.data.id }, select: { status: true } });
  if (sh?.status !== "DISPATCHED") await svc.dispatchShipment(kur.data.id, {}, ADMIN);
  return kur.data.id;
}
const allocOf = async (sackId: string) =>
  prisma.sackAllocation.findFirstOrThrow({ where: { sackId, clearedAt: null }, select: { id: true, orderLineId: true, qty: true } });
const ord = async (id: string) =>
  prisma.order.findUniqueOrThrow({ where: { id }, select: { status: true, shippedQty: true, manualClosedById: true, manualCloseReason: true } });
const setOf = async (shipmentId: string) =>
  (await prisma.shipmentOrder.findMany({ where: { shipmentId }, select: { orderId: true } })).map((o) => o.orderId).sort();
const docV = async (shipmentId: string) =>
  (await prisma.printedDocument.findFirst({ where: { docType: "SHIPMENT_DISPATCH", sourceId: shipmentId }, orderBy: { version: "desc" }, select: { version: true } }))?.version ?? 0;

async function main(): Promise<void> {
  ADMIN = (await ensureTestAdmin()).id;
  WH = await fixtureWarehouseId();
  const c1 = (await prisma.customer.create({ data: { code: `${STAMP}A`, name: `${STAMP} müşteri A` }, select: { id: true } })).id;
  const c2 = (await prisma.customer.create({ data: { code: `${STAMP}B`, name: `${STAMP} müşteri B` }, select: { id: true } })).id;
  T.customer.push(c1, c2);
  ITEM = (await prisma.item.create({ data: { code: `${STAMP}I`, name: `${STAMP} kumaş`, itemType: ItemType.FABRIC }, select: { id: true } })).id;
  T.item.push(ITEM);

  // Vaka 1 (SIP2610260001): A eski 400 m, B yeni 300 m; İE → B; sevkiyat A'ya bağlı.
  const A = await mkOrder(c1, 400);
  const B = await mkOrder(c1, 300);
  const s1 = await mkSack(c1, 300, await mkWoBatch([B.line]));
  const s2 = await mkSack(c1, 100, null); // İE'siz mal — hüküm yok
  const SH1 = await mkShipment(c1, [s1, s2], [A.id]);
  // Vaka 2: başka müşterinin sevkiyatı, İE c1'in siparişine bağlı → aday YOK.
  const X = await mkOrder(c1, 100);
  const Y = await mkOrder(c2, 100);
  const s3 = await mkSack(c2, 100, await mkWoBatch([X.line]));
  const SH2 = await mkShipment(c2, [s3], [Y.id]);
  // Vaka 3: çok aday (İE → D ve E); E elle kapalı 200 m; kaynak F EN ESKİ (FIFO onu seçerdi — §6 bunu ölçer).
  const F = await mkOrder(c1, 200);
  const D = await mkOrder(c1, 500);
  const E = await mkOrder(c1, 200, true);
  const s4 = await mkSack(c1, 200, await mkWoBatch([D.line, E.line]));
  const SH3 = await mkShipment(c1, [s4], [F.id]);
  // Vaka 4: hedef G elle kapalı 1000 m (150 m yetmez); kaynak H.
  const G = await mkOrder(c1, 1000, true);
  const H = await mkOrder(c1, 150);
  const s5 = await mkSack(c1, 150, await mkWoBatch([G.line]));
  const SH4 = await mkShipment(c1, [s5], [H.id]);
  // Vaka 5: yarış.
  const K = await mkOrder(c1, 100);
  const M = await mkOrder(c1, 100);
  const s6 = await mkSack(c1, 100, await mkWoBatch([M.line]));
  const SH5 = await mkShipment(c1, [s6], [K.id]);

  const a1 = await allocOf(s1);
  check("§0 körlük zemini: vaka 1 tahsisi ESKİ siparişte, A COMPLETED", a1.orderLineId === A.line && (await ord(A.id)).status === "COMPLETED");

  // ═══ §1 TEŞHİS ═══
  const l1 = await listMisallocatedAllocations({ customerId: c1, limit: 50 });
  const r1 = l1.data.find((r) => r.allocationId === a1.id);
  check("§1 vaka 1 satırı döner, öneri yeni sipariş kalemi", r1?.suggestedOrderLineId === B.line && r1?.needsChoice === false, JSON.stringify(r1?.candidates.map((c) => c.orderNumber)));
  check("§1 İE'siz mal (hüküm yok) dönmez", !l1.data.some((r) => r.sackId === s2));
  const l2 = await listMisallocatedAllocations({ customerId: c2 });
  check("§1 başka müşteri vakası dönmez", l2.data.length === 0 && !l1.data.some((r) => r.shipmentId === SH2), `${l2.data.length}`);
  const r3 = l1.data.find((r) => r.sackId === s4);
  check("§1 çok aday: needsChoice + iki aday, öneri yok", r3?.needsChoice === true && r3.candidates.length === 2 && r3.suggestedOrderLineId === null);
  const p1 = await listMisallocatedAllocations({ customerId: c1, limit: 1 });
  const p2 = await listMisallocatedAllocations({ customerId: c1, limit: 1, cursor: p1.pagination.nextCursor ?? undefined });
  check("§1 cursor: sayfa 2 farklı satır", p1.pagination.hasMore && p2.data.length === 1 && p2.data[0]!.allocationId !== p1.data[0]!.allocationId);

  // ═══ §2 ÖNİZLEME ═══
  const v0 = await docV(SH1);
  const pv = await previewMisallocationCorrection({ moves: [{ allocationId: a1.id, toOrderLineId: B.line }] });
  const pA = pv.data.orders.find((o) => o.orderId === A.id);
  check("§2 önizleme önce→sonra: A 400→100 PARTIAL", pA?.before.shippedQty === 400 && pA.after.shippedQty === 100 && pA.after.status === "PARTIAL_SHIPPED", JSON.stringify(pA));
  check("§2 önizleme yazmadı", (await allocOf(s1)).orderLineId === A.line && Number((await ord(A.id)).shippedQty) === 400 && (await docV(SH1)) === v0);
  check("§8a yalnız önizlenen düzeltme işaret DOĞURMAZ (storno önizlemesi allocationCorrected=null)", (await markOf(SH1)).undo === null);

  // ═══ §3 UYGULA ═══
  const tok1 = randomUUID();
  const ap = await applyMisallocationCorrection({ moves: [{ allocationId: a1.id, toOrderLineId: B.line }], reason: `${STAMP} İE yeni siparişe bağlı`, clientToken: tok1 }, ADMIN);
  const oA = await ord(A.id);
  const oB = await ord(B.id);
  check("§3 yeni sipariş sevki = taşınan metre (300) + COMPLETED", Number(oB.shippedQty) === 300 && oB.status === "COMPLETED", `${oB.shippedQty} ${oB.status}`);
  check("§3 eski sipariş düştü: COMPLETED→PARTIAL_SHIPPED (100)", Number(oA.shippedQty) === 100 && oA.status === "PARTIAL_SHIPPED", `${oA.shippedQty} ${oA.status}`);
  const eski = await prisma.sackAllocation.findUnique({ where: { id: a1.id }, select: { clearedAt: true, clearedShipmentId: true, clearedById: true } });
  check("§3 eski satır SİLİNMEDİ, damgalı", eski?.clearedAt != null && eski.clearedShipmentId === SH1 && eski.clearedById === ADMIN);
  check("§3 yeni etkin satır hedef kalemde", (await allocOf(s1)).orderLineId === B.line);
  check("§3 ShipmentOrder: B eklendi, A kaldı (S2 hâlâ A'da)", JSON.stringify(await setOf(SH1)) === JSON.stringify([A.id, B.id].sort()));
  check("§3 irsaliye sürümü +1", (await docV(SH1)) === v0 + 1 && ap.data.shipments[0]?.documentVersion === v0 + 1, `${v0}→${await docV(SH1)}`);
  const iz = await prisma.systemLog.findFirst({ where: { tableName: "SHIPMENT", recordId: SH1 }, orderBy: { createdAt: "desc" }, select: { newData: true } });
  check("§3 audit: SHIPMENT ALLOCATION_CORRECTION + gerekçe", JSON.stringify(iz?.newData ?? {}).includes("ALLOCATION_CORRECTION"));
  check("§3 düzeltilen satır listeden düştü", !(await listMisallocatedAllocations({ customerId: c1 })).data.some((r) => r.sackId === s1));

  // ═══ §5 KAPILAR ═══
  const again = await applyMisallocationCorrection({ moves: [{ allocationId: a1.id, toOrderLineId: B.line }], reason: `${STAMP} İE yeni siparişe bağlı`, clientToken: tok1 }, ADMIN);
  check("§5 aynı clientToken → tek işlem (replay aynı yanıt)", kanon(again.data) === kanon(ap.data) &&
    (await prisma.sackAllocationCorrection.count({ where: { clientToken: tok1 } })) === 1 && Number((await ord(B.id)).shippedQty) === 300);
  const coll = await applyMisallocationCorrection({ moves: [{ allocationId: (await allocOf(s4)).id, toOrderLineId: D.line }], reason: `${STAMP} başka liste`, clientToken: tok1 }, ADMIN).catch((e) => e);
  check("§5 aynı token başka listeyle → 409 CLIENT_TOKEN_COLLISION", status(coll) === 409 && code(coll) === "CLIENT_TOKEN_COLLISION", code(coll));
  const stale = await applyMisallocationCorrection({ moves: [{ allocationId: a1.id, toOrderLineId: B.line }], reason: `${STAMP} bayat deneme`, clientToken: randomUUID() }, ADMIN).catch((e) => e);
  check("§5 bayat (damgalı) tahsis → 409 ALLOCATION_STALE", status(stale) === 409 && code(stale) === "ALLOCATION_STALE", code(stale));
  const a3 = await allocOf(s3);
  const yabanci = await applyMisallocationCorrection({ moves: [{ allocationId: a3.id, toOrderLineId: X.line }], reason: `${STAMP} başka müşteri`, clientToken: randomUUID() }, ADMIN).catch((e) => e);
  check("§5 aday dışı hedef (başka müşteri) → 400 TARGET_NOT_CANDIDATE", status(yabanci) === 400 && code(yabanci) === "TARGET_NOT_CANDIDATE" && (await allocOf(s3)).orderLineId === Y.line, code(yabanci));
  const a4 = await allocOf(s4);
  const yanlisHedef = await applyMisallocationCorrection({ moves: [{ allocationId: a4.id, toOrderLineId: B.line }], reason: `${STAMP} yanlış hedef`, clientToken: randomUUID() }, ADMIN).catch((e) => e);
  check("§5 aynı müşteri ama İE'si bağlı olmayan kalem → 400", code(yanlisHedef) === "TARGET_NOT_CANDIDATE", code(yanlisHedef));

  // ═══ §4 ELLE KAPALI (iki sevkiyat tek çağrıda) ═══
  const a5 = await allocOf(s5);
  await applyMisallocationCorrection({
    moves: [{ allocationId: a4.id, toOrderLineId: E.line }, { allocationId: a5.id, toOrderLineId: G.line }],
    reason: `${STAMP} elle kapalı hedefler`, clientToken: randomUUID(),
  }, ADMIN);
  const oE = await ord(E.id);
  const oG = await ord(G.id);
  check("§4 defter yetiyor → otomatik COMPLETED, manualClosedById NULL", oE.status === "COMPLETED" && oE.manualClosedById === null && oE.manualCloseReason === null && Number(oE.shippedQty) === 200, JSON.stringify(oE));
  check("§4 defter yetmiyor → elle kapalı kalır, metre güncel", oG.status === "COMPLETED" && oG.manualClosedById === ADMIN && Number(oG.shippedQty) === 150, JSON.stringify(oG));
  check("§4 kaynak F/H düştü (APPROVED, 0)", (await ord(F.id)).status === "APPROVED" && Number((await ord(H.id)).shippedQty) === 0);
  check("§4 ShipmentOrder: etkin tahsisi kalmayan kaynak ÇIKTI, hedef girdi", JSON.stringify(await setOf(SH3)) === JSON.stringify([E.id]) && JSON.stringify(await setOf(SH4)) === JSON.stringify([G.id]));

  // ═══ §6 STORNO + YENİDEN SEVK ═══
  await svc.undoDispatch(SH3, `${STAMP} storno sonda`, ADMIN);
  check("§6 storno hedefi geri sardı (E 0)", Number((await ord(E.id)).shippedQty) === 0);
  await svc.dispatchShipment(SH3, {}, ADMIN);
  check("§6 yeniden sevk: tahsis yine hedefte (E 200, F 0)", Number((await ord(E.id)).shippedQty) === 200 && Number((await ord(F.id)).shippedQty) === 0 && (await allocOf(s4)).orderLineId === E.line);

  // ═══ §7 YARIŞ — claim koşulu ═══
  const a6 = await allocOf(s6);
  const holder = prisma.$transaction(async (tx) => {
    await tx.sackAllocation.updateMany({ where: { id: a6.id }, data: { clearedAt: new Date(), clearedShipmentId: SH5 } });
    await sleep(1500);
  }, { timeout: 15000 });
  await sleep(300);
  const race = await applyMisallocationCorrection({ moves: [{ allocationId: a6.id, toOrderLineId: M.line }], reason: `${STAMP} yarış sondası`, clientToken: randomUUID() }, ADMIN).catch((e) => e);
  await holder;
  check("§7 claim anında damgalanmış tahsis → 409 ALLOCATION_STALE", status(race) === 409 && code(race) === "ALLOCATION_STALE", code(race));
  check("§7 hedef siparişe hayalet sevk yazılmadı", Number((await ord(M.id)).shippedQty) === 0);

  // ═══ §8 UYARI İŞARETİ — storno + onarım önizlemesi `allocationCorrected` (ENGEL YOK) ═══
  const m1 = await markOf(SH1);
  check("§8 düzeltilmiş sevkiyat: storno önizlemesi işaret dolu (1 düzeltme, bayrak kapalı)",
    m1.undo?.count === 1 && m1.undo.workOrderPriorityOn === false && typeof m1.undo.lastAt === "string", JSON.stringify(m1.undo));
  check("§8 düzeltilmiş sevkiyat: onarım önizlemesi aynı işaret", kanon(m1.repair) === kanon(m1.undo), JSON.stringify(m1.repair));
  const m3 = await markOf(SH3);
  check("§8 iki sevkiyatlı düzeltme her iki sevkiyatı işaretler", m3.undo?.count === 1 && (await markOf(SH4)).undo?.count === 1);
  const m5 = await markOf(SH5);
  check("§8 düzeltilmemiş sevkiyat: iki önizlemede de null", m5.undo === null && m5.repair === null && (await markOf(SH2)).undo === null);
  check("§8 uyarı engel değil: düzeltilmiş sevkiyat geri alınabilir (canUndo)", m1.canUndo === true);

  // ═══ §9 İRSALİYE TEMBEL v1 — hiç donmuş sürümü olmayan (eski) sevkiyat ═══
  const docs = async (sid: string) => prisma.printedDocument.findMany({
    where: { docType: "SHIPMENT_DISPATCH", sourceId: sid }, orderBy: { version: "asc" },
    select: { version: true, reconstructed: true, status: true, snapshot: true },
  });
  const P = await mkOrder(c1, 100);
  const pNo = `${STAMP}-S${n}`;
  const Q = await mkOrder(c1, 100);
  const qNo = `${STAMP}-S${n}`;
  const s7 = await mkSack(c1, 100, await mkWoBatch([Q.line]));
  const SH6 = await mkShipment(c1, [s7], [P.id]);
  // Sevk anında donan v1'i sil → sevk-anı dondurmasından ÖNCEKİ dönemin sevkiyatı (fikstür).
  // Yüklem yalnız bu koşumun sevkiyat kimliğine bağlı (literal/öneke değil); taze SH6'nın
  // başka belgesi doğduysa o da gider — §9 yalnız SHIPMENT_DISPATCH sürümlerini okur.
  // @silme-baglami: SINANAN_SILME — MİRAS sevkiyat kuruluyor: donmuş v1'i olmayan eski sevkiyatta tembel v1 sınanıyor
  await prisma.printedDocument.deleteMany({ where: { sourceId: SH6 } });
  await applyMisallocationCorrection({ moves: [{ allocationId: (await allocOf(s7)).id, toOrderLineId: Q.line }], reason: `${STAMP} tembel v1 sondası`, clientToken: randomUUID() }, ADMIN);
  const d6 = await docs(SH6);
  const j = (s: unknown) => JSON.stringify(s);
  check("§9 basılmamış sevkiyat: v1 reconstructed (değişiklik ÖNCESİ: eski sipariş) + v2 (yeni sipariş)",
    d6.length === 2 && d6[0]!.version === 1 && d6[0]!.reconstructed === true && j(d6[0]!.snapshot).includes(pNo) && !j(d6[0]!.snapshot).includes(qNo) &&
    d6[1]!.version === 2 && d6[1]!.reconstructed === false && j(d6[1]!.snapshot).includes(qNo),
    d6.map((d) => `v${d.version}${d.reconstructed ? "R" : ""}`).join(","));
  const d1 = await docs(SH1);
  check("§9 basılmış sevkiyat: yalnız v+1, tembel kayıt doğmadı", d1.length === v0 + 1 && d1.every((d) => d.reconstructed === false), d1.map((d) => `v${d.version}${d.reconstructed ? "R" : ""}`).join(","));

  // ═══ §10 SEVKİYAT TAVANI — uygulama isteği başına en çok CORRECTION_MAX_SHIPMENTS_PER_APPLY ═══
  const MAXS = CORRECTION_MAX_SHIPMENTS_PER_APPLY;
  const R = await mkOrder(c1, 10000);
  const T2 = await mkOrder(c1, 10000);
  const bt = await mkWoBatch([T2.line]);
  const many: { allocationId: string; toOrderLineId: string }[] = [];
  for (let i = 0; i <= MAXS; i++) {
    const sk = await mkSack(c1, 10, bt);
    await mkShipment(c1, [sk], [R.id]);
    many.push({ allocationId: (await allocOf(sk)).id, toOrderLineId: T2.line });
  }
  const pv11 = await previewMisallocationCorrection({ moves: many }).catch((e) => e);
  check(`§10 önizleme tavan dışı: ${MAXS + 1} sevkiyat tek istekte önizlenir`, (pv11 as { data?: { moves?: unknown[] } }).data?.moves?.length === MAXS + 1, String((pv11 as { data?: { moves?: unknown[] } }).data?.moves?.length));
  const over = await applyMisallocationCorrection({ moves: many, reason: `${STAMP} tavan sondası`, clientToken: randomUUID() }, ADMIN).catch((e) => e);
  check(`§10 ${MAXS + 1} sevkiyat tek istekte → 400 TOO_MANY_SHIPMENTS, hiçbir şey yazılmadı`,
    status(over) === 400 && code(over) === "TOO_MANY_SHIPMENTS" && Number((await ord(T2.id)).shippedQty) === 0, code(over));
  await applyMisallocationCorrection({ moves: many.slice(0, MAXS), reason: `${STAMP} tavan parça 1`, clientToken: randomUUID() }, ADMIN);
  await applyMisallocationCorrection({ moves: many.slice(MAXS), reason: `${STAMP} tavan parça 2`, clientToken: randomUUID() }, ADMIN);
  check(`§10 parçalı gönderim (${MAXS} + 1) kabul, toplam metre hedefte`, Number((await ord(T2.id)).shippedQty) === 10 * (MAXS + 1), String((await ord(T2.id)).shippedQty));

  // ═══ §11 İPTAL KAYNAK KALEM — "kalanı iptal" edilmiş kalemde duran ETKİN tahsis ═══
  // Kısmen sevk edilmiş kalem iptal edilebilir (sevk edilen metre gerçektir, tahsis yerinde kalır).
  // O tahsis yanlış siparişe yazılmışsa da listelenir ve taşınabilir; kaynak kalem süzülseydi
  // vaka görünmez, düzeltme ucu ise ALLOCATION_STALE derdi (helper `aktif-kalem-muaf` gerekçesi).
  const U = await mkOrder(c1, 500);
  const V = await mkOrder(c1, 100);
  const s8 = await mkSack(c1, 100, await mkWoBatch([V.line]));
  const SH7 = await mkShipment(c1, [s8], [U.id]);
  await orderService.cancelOrderLine(U.id, U.line, ADMIN);
  const uLine = async () => prisma.orderLine.findUniqueOrThrow({ where: { id: U.line }, select: { cancelledAt: true, shippedQty: true } });
  check("§11 körlük zemini: kaynak kalem İPTAL ve 100 m sevkli, tahsis yerinde", (await uLine()).cancelledAt !== null && Number((await uLine()).shippedQty) === 100 && (await allocOf(s8)).orderLineId === U.line);
  const r11 = (await listMisallocatedAllocations({ customerId: c1 })).data.find((r) => r.sackId === s8);
  check("§11 ⭐ iptal kaynak kalemdeki yanlış tahsis listelenir, öneri asıl kalem", r11?.suggestedOrderLineId === V.line && r11.shipmentId === SH7, JSON.stringify(r11?.candidates.map((c) => c.orderNumber)));
  const ap11 = await applyMisallocationCorrection({ moves: [{ allocationId: (await allocOf(s8)).id, toOrderLineId: V.line }], reason: `${STAMP} iptal kaynak`, clientToken: randomUUID() }, ADMIN).catch((e) => e);
  check("§11 ⭐ düzeltilebilir: V 100, iptal kalem 0", Number((await ord(V.id)).shippedQty) === 100 && Number((await uLine()).shippedQty) === 0 && (await allocOf(s8)).orderLineId === V.line,
    (ap11 as Error)?.message ?? "");
}

type Mark = { count: number; lastAt: string; workOrderPriorityOn: boolean } | null;
async function markOf(shipmentId: string): Promise<{ undo: Mark; repair: Mark; canUndo: boolean }> {
  const u = (await svc.getUndoDispatchPreview(shipmentId)) as { data: { allocationCorrected: Mark; canUndo: boolean } };
  const r = (await svc.previewRepairAllocation(shipmentId)) as { data: { allocationCorrected: Mark } };
  return { undo: u.data.allocationCorrected, repair: r.data.allocationCorrected, canUndo: u.data.canUndo };
}

/**
 * TEMİZLİK — bu koşumun kayıtları + önceki (çökmüş/eski sürüm) koşumların `TSTSAC` önekli
 * kalıntıları. Eski temizlik sevkiyat/sipariş/kalemi BIRAKIYORDU: tahsis silinip kalem
 * `shippedQty`si yerinde kaldığı için `test_consistency` §1 her yeniden koşumda drift
 * görüyordu (2026-12-03 ölçümü: 154 satırın 154'ü TSTSAC). Önek süpürmesi
 * `test_shipment_order_ledger` kalıbıdır; sıra FK sırasıdır (çocuk → ebeveyn).
 */
async function cleanup(): Promise<void> {
  const P = "TSTSAC";
  const q = async (f: () => Promise<unknown>) => f().catch((e) => console.error(`temizlik: ${(e as Error).message.slice(0, 160)}`));
  const ids = <R extends { id: string }>(rows: R[]) => rows.map((r) => r.id);
  const customers = [...new Set([...T.customer, ...ids(await prisma.customer.findMany({ where: { code: { startsWith: P } }, select: { id: true } }))])];
  const orders = [...new Set([...T.order, ...ids(await prisma.order.findMany({ where: { OR: [{ orderNumber: { startsWith: P } }, { customerId: { in: customers } }] }, select: { id: true } }))])];
  const sacks = [...new Set([...T.sack, ...ids(await prisma.sack.findMany({ where: { OR: [{ sackNo: { startsWith: P } }, { customerId: { in: customers } }] }, select: { id: true } }))])];
  const rolls = [...new Set([...T.roll, ...ids(await prisma.roll.findMany({ where: { OR: [{ barcode: { startsWith: P } }, { sackId: { in: sacks } }] }, select: { id: true } }))])];
  const shipments = [...new Set([...T.shipment, ...ids(await prisma.shipment.findMany({ where: { customerId: { in: customers } }, select: { id: true } }))])];
  const wos = [...new Set([...T.wo, ...ids(await prisma.workOrder.findMany({ where: { workOrderNumber: { startsWith: P } }, select: { id: true } }))])];
  const items = [...new Set([...T.item, ...ids(await prisma.item.findMany({ where: { code: { startsWith: P } }, select: { id: true } }))])];
  const corrections = ids(await prisma.sackAllocationCorrection.findMany({ where: { reason: { startsWith: P } }, select: { id: true } }));

  await q(() => prisma.sackAllocationCorrection.deleteMany({ where: { id: { in: corrections } } }));
  await q(() => prisma.sackAllocation.deleteMany({ where: { sackId: { in: sacks } } }));
  await q(() => prisma.printedDocument.deleteMany({ where: { sourceId: { in: shipments } } }));
  await q(() => prisma.shipmentOrder.deleteMany({ where: { shipmentId: { in: shipments } } }));
  await q(() => prisma.rollMovement.deleteMany({ where: { rollId: { in: rolls } } }));
  await q(() => prisma.roll.deleteMany({ where: { id: { in: rolls } } }));
  await q(() => prisma.sack.deleteMany({ where: { id: { in: sacks } } }));
  await q(() => prisma.shipment.deleteMany({ where: { id: { in: shipments } } }));
  await q(() => prisma.workOrderToOrderLine.deleteMany({ where: { workOrderId: { in: wos } } }));
  await q(() => prisma.batch.deleteMany({ where: { workOrderId: { in: wos } } }));
  await q(() => prisma.workOrder.deleteMany({ where: { id: { in: wos } } }));
  await q(() => prisma.orderLine.deleteMany({ where: { orderId: { in: orders } } }));
  await q(() => prisma.order.deleteMany({ where: { id: { in: orders } } }));
  await q(() => prisma.item.deleteMany({ where: { id: { in: items } } }));
  await q(() => prisma.customer.deleteMany({ where: { id: { in: customers } } }));
}

main()
  .catch((e) => { console.error("Beklenmeyen hata:", e); fail++; })
  .finally(async () => {
    await cleanup();
    console.log(`\n=== Sonuç: ${pass} geçti, ${fail} başarısız ===`);
    await prisma.$disconnect();
    await pool.end();
    process.exit(fail > 0 ? 1 : 0);
  });
