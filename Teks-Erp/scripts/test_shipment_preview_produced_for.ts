// =============================================================================
// BEKÇİ — SEVK ÖNİZLEMESİ `producedForOrders` YÜKÜ (inceleme 2026-12-03)
// =============================================================================
// Önizleme (`POST /shipping/shipments/preview`) panel rozeti için topların iş emri
// siparişlerini döner (bayraktan bağımsız). Tablet alanı hiç okumuyor; her önizlemede
// iki sorgu + üç ilişki birleşimi ödüyordu. Ayrıca top sorgusu statü süzmüyordu:
// çuvalda kayıtlı ama binada olmayan (hayalet: kartela/tambur/fason/fire/iptal) top
// rozet metresine giriyordu.
//
// ÖLÇTÜĞÜ (servis + prisma GERÇEK):
//  §1 varsayılan (alan yok) → bugünkü davranış: rozet dolu (sipariş + metre + top sayısı)
//  §2 ⭐ `includeProducedFor: false` → `producedForOrders` = [] ve geri kalan yanıt
//     (çuvallar, toplamlar, uyarılar) §1 ile BİREBİR
//  §3 ⭐ hayalet top (SCRAP, AT_KARTELA) rozet metresine/top sayısına girmez
//  §4 `includeProducedFor: true` açıkça → §1 ile aynı
//
// NEGATİF SONDA (2026-12-03, 2 sonda, geri alındı):
//   · `PRESENT_ROLL_WHERE` süzgeci kaldırıldı → §3 ✗ (metre 160 → 260, top 2 → 4)
//   · `includeProducedFor === false` dalı kaldırıldı → §2a ✗ (rozet yine hesaplandı)
// =============================================================================
import { RollStatus } from "@prisma/client";
import prisma, { pool } from "../src/lib/prisma";
import { ShippingService } from "../src/services/shipping.service";
import { fixtureWarehouseId } from "./fixture-warehouse";

let pass = 0;
let fail = 0;
function check(label: string, ok: boolean, detail = ""): void {
  if (ok) {
    pass++;
    console.log(`✅ ${label}${detail ? ` — ${detail}` : ""}`);
  } else {
    fail++;
    console.error(`❌ ${label}${detail ? ` — ${detail}` : ""}`);
  }
}

const ts = Date.now();
const TAG = `TST-SPF-${ts}`;
const ORDER_PREFIX = "TEST-SPF-";
const svc = new ShippingService();
const rollIds: string[] = [];
let sackId = "";
let customerId = "";
let itemId = "";
let workOrderId = "";
let batchId = "";
let linkId = "";

type Produced = { orderId: string; meters: number; rollCount: number };
type Preview = { sacks: unknown[]; totals: unknown; warnings: string[]; producedForOrders: Produced[] };

async function onizle(extra: { includeProducedFor?: boolean } = {}): Promise<Preview> {
  const r = await svc.previewCreateShipment({ sackIds: [sackId], customerId, ...extra });
  return r.data as Preview;
}

async function main(): Promise<void> {
  console.log("\n=== Sevk önizlemesi — producedForOrders yükü ===\n");
  customerId = (await prisma.customer.create({ data: { code: `${TAG}-CUS`, name: `Önizleme rozet ${ts}` }, select: { id: true } })).id;
  itemId = (await prisma.item.create({ data: { code: `${TAG}-ITM`, name: `Önizleme kumaş ${ts}`, itemType: "FABRIC", unit: "MT" }, select: { id: true } })).id;
  const order = await prisma.order.create({
    data: { orderNumber: `${ORDER_PREFIX}${ts}`, customerId, lines: { create: [{ itemId, quantity: 1000 }] } },
    select: { id: true, lines: { select: { id: true } } },
  });
  workOrderId = (await prisma.workOrder.create({ data: { workOrderNumber: `${TAG}-IE` }, select: { id: true } })).id;
  batchId = (await prisma.batch.create({ data: { batchNumber: `${TAG}-P`, workOrderId }, select: { id: true } })).id;
  linkId = (await prisma.workOrderToOrderLine.create({ data: { workOrderId, orderLineId: order.lines[0]!.id }, select: { id: true } })).id;
  sackId = (await prisma.sack.create({ data: { sackNo: `${TAG}-S`, customerId }, select: { id: true } })).id;
  const wh = await fixtureWarehouseId();
  const rolls: [string, number, RollStatus][] = [
    ["R1", 100, RollStatus.WAREHOUSE],
    ["R2", 60, RollStatus.WAREHOUSE],
    ["R3", 70, RollStatus.SCRAP],
    ["R4", 30, RollStatus.AT_KARTELA],
  ];
  for (const [tag, qty, status] of rolls) {
    const r = await prisma.roll.create({
      data: { warehouseId: wh, barcode: `${TAG}-${tag}`, itemId, initialQty: qty, currentQty: qty, status, sackId, batchId },
      select: { id: true },
    });
    rollIds.push(r.id);
  }

  const def = await onizle();
  const p1 = def.producedForOrders.find((p) => p.orderId === order.id);
  check("§1 varsayılan: rozet dolu (iş emri siparişi döner)", def.producedForOrders.length === 1 && !!p1, JSON.stringify(def.producedForOrders));

  const off = await onizle({ includeProducedFor: false });
  check("§2a ⭐ includeProducedFor:false → producedForOrders []", Array.isArray(off.producedForOrders) && off.producedForOrders.length === 0, JSON.stringify(off.producedForOrders));
  const rest = (p: Preview): string => JSON.stringify({ ...p, producedForOrders: undefined });
  check("§2b ⭐ yanıtın geri kalanı varsayılanla BİREBİR", rest(off) === rest(def));

  check("§3 ⭐ hayalet top (SCRAP, AT_KARTELA) rozete girmez: 160 m / 2 top", p1?.meters === 160 && p1.rollCount === 2, `${p1?.meters} m / ${p1?.rollCount} top`);

  const on = await onizle({ includeProducedFor: true });
  check("§4 includeProducedFor:true → varsayılanla aynı", JSON.stringify(on) === JSON.stringify(def));
}

async function cleanup(): Promise<void> {
  await prisma.roll.deleteMany({ where: { id: { in: rollIds } } }).catch(() => {});
  if (sackId) await prisma.sack.deleteMany({ where: { id: sackId } }).catch(() => {});
  if (linkId) await prisma.workOrderToOrderLine.deleteMany({ where: { id: linkId } }).catch(() => {});
  if (batchId) await prisma.batch.deleteMany({ where: { id: batchId } }).catch(() => {});
  if (workOrderId) await prisma.workOrder.deleteMany({ where: { id: workOrderId } }).catch(() => {});
  await prisma.orderLine.deleteMany({ where: { order: { orderNumber: { startsWith: ORDER_PREFIX } } } }).catch(() => {});
  await prisma.order.deleteMany({ where: { orderNumber: { startsWith: ORDER_PREFIX } } }).catch(() => {});
  if (itemId) await prisma.item.deleteMany({ where: { id: itemId } }).catch(() => {});
  if (customerId) await prisma.customer.deleteMany({ where: { id: customerId } }).catch(() => {});
}

main()
  .catch((err) => {
    console.error("Beklenmeyen hata:", err);
    fail++;
  })
  .finally(async () => {
    await cleanup();
    console.log(`\n=== Sonuç: ${pass} geçti, ${fail} başarısız ===`);
    await prisma.$disconnect();
    await pool.end();
    process.exit(fail > 0 ? 1 : 0);
  });
