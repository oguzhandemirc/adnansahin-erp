// =============================================================================
// BEKÇİ — LİSTE "BAĞLANAN / PAYLAŞTIRILAN" SÜTUNLARI (2026-11-28)
// Çalıştır: npx tsx scripts/run-all-tests.ts test_list_allocation_columns
// =============================================================================
// Tek kaynak `services/helpers/order-link-allocation.helper.ts`:
//   • sipariş listesi satırı `allocatedMeters` + `measuredMeters` (`summarizeOrderAllocations`)
//   • iş emri listesi satırı `allocation` (`summarizeAllocations`) = detay `allocation`
//  §1 Sipariş (offset): sayılan = açık bağ ∧ iş emri CANCELLED/SUPERSEDED değil ∧ kalem aktif ∧ MT;
//     koparılmış bağ, iptal iş emri, iptal kalem, KG kalem düşer · paydada yalnız aktif MT kalem
//  §2 Metre birimli kalemi olmayan sipariş → measuredMeters null · bağsız sipariş 0 / toplam
//  §3 Sipariş cursor modu aynı sayıları verir; liste kümesi (sayfa toplamı) değişmez
//  §4 İş emri listesi `allocation` detayla BİREBİR (TARGET tavanı ve top girince INPUT tavanı)
//  §5 İptal iş emrinin kendi özeti (iş emri yüzü) statüden bağımsız; sipariş yüzü onu saymaz
//
// NEGATİF SONDALAR (2026-11-28, elle bozulup koşuldu, geri alındı):
//  S1 `COUNTED_ORDER_ALLOCATION_LINK`ten `workOrder.status` süzgeci silindi → §1a kırmızı (500 ≠ 240).
//  S2 `summarizeOrderAllocations` where'inden `...ACTIVE_LINE` silindi → §1a/§1b kırmızı (pay 240, payda 900).
//  S3 `withProductionMeters` liste yolunda `{ input: inputByWo }` yerine boş Map geçirildi → §4b kırmızı
//     (INPUT yerine TARGET tavanı).
// =============================================================================
import type { Request } from "express";
import prisma from "../src/lib/prisma";
import { WorkOrderService } from "../src/services/workorder.service";
import { workOrderLinkService } from "../src/services/workorder-link.service";
import { orderService } from "../src/routes/order.routes";
import { summarizeAllocation } from "../src/services/helpers/order-link-allocation.helper";
import { ensureTestAdmin } from "./fixture-test-user";

const svc = new WorkOrderService();
const link = workOrderLinkService;
const TAG = `TST-LISTALLOC-${Date.now()}`;

let pass = 0, fail = 0;
function check(label: string, cond: boolean, extra = ""): void {
  if (cond) { pass++; console.log(`  ✓ ${label}${extra ? ` — ${extra}` : ""}`); }
  else { fail++; console.log(`  ✗ FAIL: ${label}${extra ? ` — ${extra}` : ""}`); }
}
const req = (query: Record<string, string>): Request => ({ query } as unknown as Request);

let ITEM = "", ADMIN = "", ST_FASON = "", ST_TAMBUR = "", CUSTOMER = "";
const woIds: string[] = [];
const orderIds: string[] = [];
const rollIds: string[] = [];

type OrderRow = { id: string; allocatedMeters?: number; measuredMeters?: number | null };
type Alloc = { basis: number | null; basisKind: string; allocated: number; remaining: number | null };
type WoRow = { id: string; allocation?: Alloc };

async function fikstur(): Promise<void> {
  const need = <T,>(v: T | null, label: string): T => {
    if (!v) throw new Error(`Seed fixture eksik: ${label} (önce 'npm run seed' + 'seed:fixtures')`);
    return v;
  };
  ITEM = need(await prisma.item.findFirst({ where: { code: "PATOS" }, select: { id: true } }), "Item PATOS").id;
  ADMIN = (await ensureTestAdmin()).id;
  ST_FASON = need(await prisma.station.findFirst({ where: { code: "BOYA_FASON" }, select: { id: true } }), "BOYA_FASON").id;
  ST_TAMBUR = need(await prisma.station.findFirst({ where: { code: "TAMBUR_1" }, select: { id: true } }), "TAMBUR_1").id;
  CUSTOMER = (await prisma.customer.create({ data: { code: `${TAG}-CUS`, name: `${TAG} müşteri` }, select: { id: true } })).id;
}

async function yeniWo(targetQuantity: number): Promise<string> {
  const res = await svc.create(
    { type: "STOCK_PRODUCTION", targetItemId: ITEM, width: 180, steps: [{ stationId: ST_TAMBUR }, { stationId: ST_FASON }], targetQuantity } as Parameters<typeof svc.create>[0],
    ADMIN,
  );
  const id = (res.data as { id: string }).id;
  woIds.push(id);
  return id;
}

/** Kalemleri SIRAYLA yaratır (kimlikler girdi sırasıyla döner). */
async function yeniSiparis(lines: { quantity: number; unit?: "MT" | "KG" }[]): Promise<{ orderId: string; lineIds: string[] }> {
  const o = await prisma.order.create({
    data: { orderNumber: `${TAG}-S${orderIds.length + 1}`, customerId: CUSTOMER },
    select: { id: true },
  });
  orderIds.push(o.id);
  const lineIds: string[] = [];
  for (const l of lines) {
    const r = await prisma.orderLine.create({ data: { orderId: o.id, itemId: ITEM, quantity: l.quantity, unit: l.unit ?? "MT" }, select: { id: true } });
    lineIds.push(r.id);
  }
  return { orderId: o.id, lineIds };
}

async function orderRows(mode: "offset" | "cursor"): Promise<{ rows: Map<string, OrderRow>; count: number }> {
  const q: Record<string, string> = mode === "cursor" ? { search: TAG, limit: "100", mode: "cursor" } : { search: TAG, pageSize: "100" };
  const res = (await orderService.findAll(req(q))) as { data: OrderRow[] };
  return { rows: new Map(res.data.map((r) => [r.id, r])), count: res.data.length };
}

async function woListRow(woId: string): Promise<WoRow | undefined> {
  const wo = await prisma.workOrder.findUniqueOrThrow({ where: { id: woId }, select: { workOrderNumber: true } });
  const res = (await svc.findAll(req({ search: wo.workOrderNumber, pageSize: "50" }))) as { data: WoRow[] };
  return res.data.find((r) => r.id === woId);
}

const pair = (r: OrderRow | undefined) => `${r?.allocatedMeters} / ${r?.measuredMeters}`;

async function main(): Promise<void> {
  console.log("=== Liste bağlanan/paylaştırılan sütunları ===");
  await fikstur();
  try {
    // Sipariş A: MT 500 · MT 300 · KG 200 · MT 100 (sonra iptal)
    const A = await yeniSiparis([{ quantity: 500 }, { quantity: 300 }, { quantity: 200, unit: "KG" }, { quantity: 100 }]);
    const [A500, A300, AKG, A100] = A.lineIds;
    // Sipariş B: yalnız KG · Sipariş C: MT 250, bağsız
    const B = await yeniSiparis([{ quantity: 400, unit: "KG" }]);
    const C = await yeniSiparis([{ quantity: 250 }]);

    const wo1 = await yeniWo(1000);
    await link.linkOrderLines(wo1, [A500, A300, A100, AKG], ADMIN);
    await link.setOrderLinkAllocations(wo1, [{ orderLineId: A500, allocatedQty: 120 }, { orderLineId: A300, allocatedQty: 80 }, { orderLineId: A100, allocatedQty: 40 }], ADMIN);

    const wo2 = await yeniWo(600);
    await link.linkOrderLines(wo2, [A500], ADMIN);
    await link.setOrderLinkAllocations(wo2, [{ orderLineId: A500, allocatedQty: 300 }], ADMIN);

    const wo3 = await yeniWo(400);
    await link.linkOrderLines(wo3, [A300], ADMIN);
    await link.setOrderLinkAllocations(wo3, [{ orderLineId: A300, allocatedQty: 50 }], ADMIN);

    // Başlangıç: hepsi açıkken beklenen 120+80+40+300+50 = 590 / 900
    let o = await orderRows("offset");
    check("§1 (önce) tüm bağlar açık → A 590 / 900", pair(o.rows.get(A.orderId)) === "590 / 900", pair(o.rows.get(A.orderId)));

    // Bağ kopar (wo3), iş emri iptal (wo2: bağ koparılmaz, allocatedQty donar), kalem iptal (A100, bağı açık bırakılır)
    await link.unlinkOrderLine(wo3, A300, ADMIN);
    await prisma.workOrder.update({ where: { id: wo2 }, data: { status: "CANCELLED" } });
    await prisma.orderLine.update({ where: { id: A100 }, data: { cancelledAt: new Date() } });

    console.log("\n§1-§2 Sipariş listesi (offset)");
    o = await orderRows("offset");
    check("§1a sayılan bağlanan = 120 + 80 (koparılmış, iptal İE, iptal kalem düştü)", o.rows.get(A.orderId)?.allocatedMeters === 200, pair(o.rows.get(A.orderId)));
    check("§1b payda = aktif MT kalemler 500 + 300 (KG ve iptal kalem yok)", o.rows.get(A.orderId)?.measuredMeters === 800, pair(o.rows.get(A.orderId)));
    check("§2a yalnız KG kalemli sipariş → 0 / null", o.rows.get(B.orderId)?.allocatedMeters === 0 && o.rows.get(B.orderId)?.measuredMeters === null, pair(o.rows.get(B.orderId)));
    check("§2b bağsız MT sipariş → 0 / 250", pair(o.rows.get(C.orderId)) === "0 / 250", pair(o.rows.get(C.orderId)));

    console.log("\n§3 Cursor modu + liste kümesi");
    const c = await orderRows("cursor");
    check("§3a cursor modu aynı sayılar", [A, B, C].every((x) => pair(c.rows.get(x.orderId)) === pair(o.rows.get(x.orderId))), [A, B, C].map((x) => pair(c.rows.get(x.orderId))).join(" · "));
    check("§3b liste kümesi değişmedi (3 sipariş, iki modda)", o.count === 3 && c.count === 3, `${o.count}/${c.count}`);

    console.log("\n§4 İş emri listesi = detay");
    let row = await woListRow(wo1);
    let det = await summarizeAllocation(prisma, wo1);
    check("§4a TARGET tavanı: liste `allocation` = detay (1000, 240)", JSON.stringify(row?.allocation) === JSON.stringify(det) && det.basisKind === "TARGET" && det.allocated === 240, JSON.stringify(row?.allocation));
    const step1 = (await prisma.workOrderStep.findFirstOrThrow({ where: { workOrderId: wo1, stepSequence: 1 }, select: { id: true } })).id;
    const roll = await prisma.roll.create({
      data: { barcode: `${TAG}-R1`, itemId: ITEM, initialQty: 700, currentQty: 700, status: "IN_PRODUCTION", currentStepId: step1 },
      select: { id: true },
    });
    rollIds.push(roll.id);
    row = await woListRow(wo1);
    det = await summarizeAllocation(prisma, wo1);
    check("§4b top girince INPUT tavanı: liste = detay (700, 240, kalan 460)", JSON.stringify(row?.allocation) === JSON.stringify(det) && det.basisKind === "INPUT" && det.basis === 700 && det.remaining === 460, JSON.stringify(row?.allocation));
    const r3 = await woListRow(wo3);
    check("§4c bağı koparılan iş emri listede 0 paylaştırılan", r3?.allocation?.allocated === 0 && r3.allocation.basis === 400, JSON.stringify(r3?.allocation));

    console.log("\n§5 İptal iş emri");
    const d2 = await summarizeAllocation(prisma, wo2);
    check("§5 iptal iş emrinin kendi özeti 300 (iş emri yüzü statüden bağımsız), sipariş yüzü saymadı (§1a)", d2.allocated === 300, JSON.stringify(d2));
  } finally {
    await temizle();
  }
  console.log(`\n=== Sonuç: ${pass} geçti, ${fail} başarısız ===`);
  await prisma.$disconnect();
  process.exit(fail > 0 ? 1 : 0);
}

async function temizle(): Promise<void> {
  const cards = await prisma.travelerCard.findMany({ where: { workOrderId: { in: woIds } }, select: { id: true } });
  const cardIds = cards.map((x) => x.id);
  const stepIds = (await prisma.workOrderStep.findMany({ where: { workOrderId: { in: woIds } }, select: { id: true } })).map((x) => x.id);
  await prisma.travelerCardScan.deleteMany({ where: { cardId: { in: cardIds } } });
  await prisma.travelerCard.deleteMany({ where: { id: { in: cardIds } } });
  await prisma.systemLog.deleteMany({ where: { recordId: { in: [...woIds, ...stepIds, ...orderIds] } } });
  await prisma.rollMovement.deleteMany({ where: { rollId: { in: rollIds } } });
  await prisma.roll.deleteMany({ where: { id: { in: rollIds } } });
  await prisma.batch.deleteMany({ where: { workOrderId: { in: woIds } } });
  await prisma.workOrderToOrderLine.deleteMany({ where: { workOrderId: { in: woIds } } });
  await prisma.workOrderStep.deleteMany({ where: { workOrderId: { in: woIds } } });
  await prisma.workOrder.deleteMany({ where: { id: { in: woIds } } });
  await prisma.orderLine.deleteMany({ where: { orderId: { in: orderIds } } });
  await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
  if (CUSTOMER) await prisma.customer.deleteMany({ where: { id: CUSTOMER } });
}

main().catch(async (e) => {
  console.error("HATA:", e);
  await temizle().catch((err) => console.error("temizlik hatası:", err));
  await prisma.$disconnect();
  process.exit(1);
});
