// =============================================================================
// ÜRÜN SEVK EKSTRESİ — "bu kumaştan (desen, renk, en) kime ne kadar gönderdik", gerçek DB
// Çalıştır: npx tsx scripts/run-all-tests.ts product_shipment_statement
// =============================================================================
// NEDEN: ekstre metrajı `_shipped.ts` tek tanımının ekstre kırılımından (`collectShippedLines`)
// okunur. Ayrışma sessizdir: ekstre iadeyi düşerse ya da doğrudan sevki unutursa Müşteri Karnesi
// ile aynı ay için iki farklı sevk rakamı dolaşıma girer.
// §1 satır = belge × kumaş × renk × en: aynı sevkiyatta aynı kumaş+renk+en (180 ↔ 180.000) TEK satır.
// §2 ⭐ iade edilen top brütten DÜŞÜLMEZ, `returnedQty`de görünür.
// §3 ⭐ Σ metre = Müşteri Karnesi sevk toplamı (süzgeçsiz genel · müşteri başına · kumaş süzgeçli);
//    `collectShipped` hücre toplamı da aynı (ortak parça kümesi `_shipped` genişlemesinde bozulmadı).
// §4 süzgeçler: itemId · colorId · width (normalize, Decimal) · customerId doğru satırları bırakır; BÜYÜK harfli id de (§4g).
// §5 doğrudan sevk dahil (bağlı top satırı + kumaşı bilinmeyen mutabakat farkı).
// §6 stornolu (DISPATCHED olmayan) ve dönem dışı sevkiyat girmez.
// §7 sıra/sözleşme: tarih ↑, byCustomer metre ↓, strict şema, en seçici sayısal sıralı, dusenSatir; tavanda EN YENİ satırlar (§7h).
// NEGATİF SONDALAR (B, 2026-12-03, her biri md5 ile birebir geri alındı → 25/0):
//   ① servis satır `qty`sinden iadeyi düşer → 7 ❌ (§2a · §2b · §3a · §3b · §3c · §3d · §4c)
//   ② `_shipped` doğrudan sevk dalı (3a+3b) kapatılır → 9 ❌ (§3b · §3c · §3d · §4b · §4c · §4e · §5a · §5b · §7c)
//   ③ `normalizeWidth` ham metni döndürür → 4 ❌ (§1b · §4c · §4d · §7d)
// NEGATİF SONDALAR (B, 2026-12-03 inceleme düzeltmesi, geri alındı → 27/0):
//   ④ `normalizeFilter` atlanır (id küçük harfe çevrilmez) → §4g ❌
//   ⑤ `capNewest` baştan keser (`slice(0, max)`) → §7h ❌
// Gerekli mi: bugün ağaçta yakalanmış gerçek kusur YOK — gerekçe ÖLÇÜLMEMİŞ (yeni rapor, önleyici).
// ⚠️ DB'ye YAZAR → `hedefDbEngeli()` ilk adım. Pencere 2099-07.
// =============================================================================
import prisma, { pool } from "../src/lib/prisma";
import { hedefDbEngeli } from "./lib/hedef-db-kapisi";
import { collectShipped } from "../src/services/reports/_shipped";
import { capNewest, getProductShipmentStatement, type ProductShipmentStatementRow } from "../src/services/reports/product-shipment-statement.report.service";
import { getCustomerScorecard } from "../src/services/reports/customer-scorecard.report.service";
import { productShipmentStatementQuerySchema } from "../src/routes/reports/sales.routes";
import { ensureTestAdmin } from "./fixture-test-user";
import { ensureTestDyeHouse } from "./fixture-subcontractor";

let pass = 0;
let fail = 0;
function check(label: string, ok: boolean, detail = ""): void {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "✅" : "❌"} ${label}${detail ? " — " + detail : ""}`);
}
const TAG = `TEST-PSS-${process.pid}`;
const RANGE = { from: new Date("2099-07-01T00:00:00.000Z"), to: new Date("2099-07-31T23:59:59.999Z") };
const D_EARLY = new Date("2099-07-05T09:00:00.000Z");
const D_MID = new Date("2099-07-10T09:00:00.000Z");
const D_LATE = new Date("2099-07-20T09:00:00.000Z");
const D_OUT = new Date("2099-08-02T09:00:00.000Z");
const approx = (a: number | undefined, b: number): boolean => a !== undefined && Math.abs(a - b) < 0.051;

const ids = {
  returns: [] as string[], rolls: [] as string[], shipments: [] as string[], direct: [] as string[],
  orders: [] as string[], items: [] as string[], colors: [] as string[], customers: [] as string[],
};
const chain: { station?: string; wo?: string; step?: string; batch?: string; dispatch?: string } = {};

async function fixture() {
  const item = async (n: string) => (await prisma.item.create({ data: { code: `${TAG}-${n}`, name: `${TAG} ${n}`, itemType: "FABRIC" }, select: { id: true } })).id;
  const color = async (n: string) => (await prisma.color.create({ data: { code: `${TAG}-${n}`.slice(0, 32), name: `${TAG} ${n}` }, select: { id: true } })).id;
  const cari = async (n: string) => (await prisma.customer.create({ data: { code: `${TAG}-${n}`, name: `${TAG} ${n}` }, select: { id: true } })).id;
  const I1 = await item("I1"); const I2 = await item("I2"); ids.items.push(I1, I2);
  const C1 = await color("C1"); const C2 = await color("C2"); ids.colors.push(C1, C2);
  const A = await cari("A"); const B = await cari("B"); ids.customers.push(A, B);
  // Müşteri Karnesi sıralamasına girsinler diye dönemde I1 kalemli birer sipariş
  for (const [n, c] of [["OA", A], ["OB", B]] as const) {
    const o = await prisma.order.create({ data: { orderNumber: `${TAG}-${n}`, customerId: c, orderDate: D_MID, status: "APPROVED", lines: { create: [{ itemId: I1, colorId: C1, quantity: 100 }] } }, select: { id: true } });
    ids.orders.push(o.id);
  }
  const sevkiyat = async (no: string, customerId: string, at: Date, status: "DISPATCHED" | "PLANNED" = "DISPATCHED") => {
    const s = await prisma.shipment.create({ data: { shipmentNo: `${TAG}-${no}`, customerId, status, dispatchedAt: at }, select: { id: true } });
    ids.shipments.push(s.id);
    return s.id;
  };
  const top = async (n: string, itemId: string, colorId: string | null, width: string | null, qty: number, link: { shipmentId?: string; directShipmentId?: string }, status: "SHIPPED" | "WAREHOUSE" = "SHIPPED") => {
    const r = await prisma.roll.create({ data: { barcode: `${TAG}-${n}`, itemId, colorId, width, initialQty: qty, currentQty: qty, status, ...link }, select: { id: true } });
    ids.rolls.push(r.id);
    return r.id;
  };
  // S1 → A: I1/C1/180 (50 + 30 @ "180.000") + I1/C1/180 iade 15 · I1/C2/180 20 · I2/C1/150 10 ⇒ 125
  const S1 = await sevkiyat("S1", A, D_MID);
  await top("R1", I1, C1, "180", 50, { shipmentId: S1 });
  await top("R2", I1, C1, "180.000", 30, { shipmentId: S1 });
  await top("R3", I1, C2, "180", 20, { shipmentId: S1 });
  await top("R4", I2, C1, "150", 10, { shipmentId: S1 });
  const rr = await top("RR", I1, C1, "180", 15, {}, "WAREHOUSE");
  const admin = await ensureTestAdmin();
  const ret = await prisma.rollReturn.create({ data: { rollId: rr, customerId: A, itemId: I1, colorId: C1, width: "180", qty: 15, receivedById: admin.id, fromShipmentId: S1, createdAt: D_LATE }, select: { id: true } });
  ids.returns.push(ret.id);
  // S2 → B (daha erken): I1/C1/152.5 40 · I1/C1/en yok 5 ⇒ 45
  const S2 = await sevkiyat("S2", B, D_EARLY);
  await top("R5", I1, C1, "152.5", 40, { shipmentId: S2 });
  await top("R6", I1, C1, null, 5, { shipmentId: S2 });
  // Stornolu (PLANNED ama tarihi duran anomali) ve dönem dışı sevkiyat — girmez
  const S3 = await sevkiyat("S3", A, D_MID, "PLANNED");
  await top("R7", I1, C1, "180", 100, { shipmentId: S3 });
  const S4 = await sevkiyat("S4", A, D_OUT);
  await top("R8", I1, C1, "180", 70, { shipmentId: S4 });
  // Doğrudan sevk → B: totalQty 25, bağlı top I1/C2/180 20 ⇒ mutabakat farkı 5 (kumaş bilinmiyor)
  const sub = await ensureTestDyeHouse();
  chain.station = (await prisma.station.create({ data: { code: `${TAG}-STN`, name: `${TAG} fason`, type: "EXTERNAL" }, select: { id: true } })).id;
  chain.wo = (await prisma.workOrder.create({ data: { workOrderNumber: `${TAG}-WO`, status: "IN_PROGRESS" }, select: { id: true } })).id;
  chain.step = (await prisma.workOrderStep.create({ data: { workOrderId: chain.wo, stationId: chain.station, stepSequence: 1 }, select: { id: true } })).id;
  chain.batch = (await prisma.batch.create({ data: { batchNumber: `${TAG}-B`, workOrderId: chain.wo }, select: { id: true } })).id;
  chain.dispatch = (await prisma.subcontractorDispatch.create({ data: { dispatchNo: `${TAG}-SD`, workOrderId: chain.wo, batchId: chain.batch, stepId: chain.step, subcontractorId: sub.id, dispatchedAt: D_EARLY }, select: { id: true } })).id;
  const ds = await prisma.directShipment.create({ data: { shipmentNo: `${TAG}-DS`, dispatchId: chain.dispatch, customerId: B, reason: "test", totalQty: 25, rollCount: 1, shippedAt: D_LATE }, select: { id: true } });
  ids.direct.push(ds.id);
  await top("R9", I1, C2, "180", 20, { directShipmentId: ds.id });
  return { I1, I2, C1, C2, A, B };
}

async function cleanup(): Promise<void> {
  await prisma.rollReturn.deleteMany({ where: { id: { in: ids.returns } } });
  await prisma.roll.deleteMany({ where: { id: { in: ids.rolls } } });
  await prisma.shipment.deleteMany({ where: { id: { in: ids.shipments } } });
  await prisma.directShipment.deleteMany({ where: { id: { in: ids.direct } } });
  if (chain.dispatch) await prisma.subcontractorDispatch.deleteMany({ where: { id: chain.dispatch } });
  if (chain.batch) await prisma.batch.deleteMany({ where: { id: chain.batch } });
  if (chain.step) await prisma.workOrderStep.deleteMany({ where: { id: chain.step } });
  if (chain.wo) await prisma.workOrder.deleteMany({ where: { id: chain.wo } });
  if (chain.station) await prisma.station.deleteMany({ where: { id: chain.station } });
  await prisma.orderLine.deleteMany({ where: { orderId: { in: ids.orders } } });
  await prisma.order.deleteMany({ where: { id: { in: ids.orders } } });
  await prisma.item.deleteMany({ where: { id: { in: ids.items } } });
  await prisma.color.deleteMany({ where: { id: { in: ids.colors } } });
  await prisma.customer.deleteMany({ where: { id: { in: ids.customers } } });
}

const qtyOf = (rows: ProductShipmentStatementRow[]): number => Math.round(rows.reduce((a, r) => a + r.qty, 0) * 1000) / 1000;

async function main(): Promise<void> {
  const engel = hedefDbEngeli();
  if (engel) {
    console.log(`⛔ ${engel}`);
    process.exit(2);
  }
  try {
    const F = await fixture();
    const mine = { customerId: [F.A, F.B] };
    const all = await getProductShipmentStatement(RANGE, mine);
    const docOf = (no: string) => all.rows.filter((r) => r.docNo === `${TAG}-${no}`);

    console.log("── §1 satır = belge × kumaş × renk × en ──");
    const s1 = docOf("S1");
    const merged = s1.find((r) => r.itemId === F.I1 && r.colorId === F.C1);
    check("§1a S1 üç satır (I1/C1/180 · I1/C2/180 · I2/C1/150)", s1.length === 3, s1.map((r) => `${r.itemName}/${r.colorName}/${r.width}:${r.qty}`).join(", "));
    check("§1b \"180\" ve \"180.000\" + iade TEK satır: 3 top, en \"180\"", merged?.rollCount === 3 && merged?.width === "180", JSON.stringify(merged && { n: merged.rollCount, w: merged.width }));

    console.log("── §2 iade düşülmez, ayrı alanda ──");
    check("§2a ⭐ I1/C1/180 brüt 95 m (50 + 30 + iade 15), iade 15 m / 1 top", approx(merged?.qty, 95) && approx(merged?.returnedQty, 15) && merged?.returnedRollCount === 1, JSON.stringify(merged && { q: merged.qty, rq: merged.returnedQty }));
    const bA = all.byCustomer.find((c) => c.customerId === F.A);
    check("§2b ⭐ müşteri A: 125 m brüt, iade 15 m (düşülmedi)", approx(bA?.qty, 125) && approx(bA?.returnedQty, 15), JSON.stringify(bA && { q: bA.qty, rq: bA.returnedQty }));

    console.log("── §3 Müşteri Karnesi ile aynı toplam ──");
    const genel = await getProductShipmentStatement(RANGE);
    const karneGenel = await getCustomerScorecard(RANGE, null, {});
    check("§3a ⭐ süzgeçsiz genel toplam = Müşteri Karnesi summary.shippedQty", approx(genel.summary.qty, karneGenel.summary.shippedQty), `${genel.summary.qty} / ${karneGenel.summary.shippedQty}`);
    const karne = await getCustomerScorecard(RANGE, null, mine);
    const kq = (c: string) => karne.ranking.find((r) => r.customerId === c)?.shippedQty;
    const eq = (c: string) => all.byCustomer.find((r) => r.customerId === c)?.qty;
    check("§3b ⭐ müşteri başına = karnenin sevk sütunu (A 125 · B 70)", approx(eq(F.A), 125) && approx(eq(F.B), 70) && approx(kq(F.A), 125) && approx(kq(F.B), 70), `ekstre A ${eq(F.A)} B ${eq(F.B)} · karne A ${kq(F.A)} B ${kq(F.B)}`);
    const karneI1 = await getCustomerScorecard(RANGE, null, { ...mine, itemId: [F.I1] });
    const ekI1 = await getProductShipmentStatement(RANGE, { ...mine, itemId: [F.I1] });
    const ki = (c: string) => karneI1.ranking.find((r) => r.customerId === c)?.shippedQty;
    const ei = (c: string) => ekI1.byCustomer.find((r) => r.customerId === c)?.qty;
    check("§3c ⭐ kumaş süzgeçli de aynı (I1: A 115 · B 65 — mutabakat farkı dışarıda)", approx(ei(F.A), 115) && approx(ei(F.B), 65) && approx(ki(F.A), ei(F.A)!) && approx(ki(F.B), ei(F.B)!), `ekstre A ${ei(F.A)} B ${ei(F.B)} · karne A ${ki(F.A)} B ${ki(F.B)}`);
    const cells = (await collectShipped(RANGE)).filter((c) => mine.customerId.includes(c.customerId));
    check("§3d `collectShipped` hücre toplamı = ekstre toplamı (195)", approx(cells.reduce((a, c) => a + c.qty, 0), 195) && approx(all.summary.qty, 195), `${all.summary.qty}`);

    console.log("── §4 süzgeçler ──");
    const ek = (f: object) => getProductShipmentStatement(RANGE, { ...mine, ...f });
    const i2 = await ek({ itemId: [F.I2] });
    check("§4a itemId=I2 → yalnız S1 I2/C1/150 10 m", i2.rows.length === 1 && approx(qtyOf(i2.rows), 10));
    const c2 = await ek({ colorId: [F.C2] });
    check("§4b colorId=C2 → S1 20 + doğrudan sevk 20 = 40 m", c2.rows.length === 2 && approx(qtyOf(c2.rows), 40), `${qtyOf(c2.rows)}`);
    const w180 = await ek({ width: productShipmentStatementQuerySchema.parse({ width: "180.0" }).width });
    check("§4c ⭐ width=180.0 (normalize) → 95 + 20 + 20 = 135 m; en kaydı yok ve 152.5 dışarıda", approx(qtyOf(w180.rows), 135) && w180.rows.every((r) => r.width === "180"), `${qtyOf(w180.rows)}`);
    const wMulti = await ek({ width: productShipmentStatementQuerySchema.parse({ width: "152.50,150" }).width });
    check("§4d width=152.50,150 (CSV) → 40 + 10 = 50 m", approx(qtyOf(wMulti.rows), 50), `${qtyOf(wMulti.rows)}`);
    const onlyB = await getProductShipmentStatement(RANGE, { customerId: [F.B] });
    check("§4e customerId=B → 70 m (S2 45 + doğrudan 20 + mutabakat 5), A yok", approx(onlyB.summary.qty, 70) && onlyB.rows.every((r) => r.customerId === F.B) && onlyB.byCustomer.length === 1, `${onlyB.summary.qty}`);
    const nullW = docOf("S2").find((r) => r.width === null);
    check("§4f eni boş top süzgeçsizde görünür (width null, 5 m)", approx(nullW?.qty, 5));
    // BÜYÜK harfli UUID (elle yazılmış / kopyalanmış bağlantı) süzgeçte sessizce "yok" sayılmaz.
    const up = (ids: string[]) => ids.map((id) => id.toUpperCase());
    const i2Up = await getProductShipmentStatement(RANGE, { customerId: up(mine.customerId), itemId: up([F.I2]) });
    const c2Up = await ek({ colorId: up([F.C2]) });
    check("§4g ⭐ büyük harfli id süzgeci küçük harfliyle aynı (itemId+customerId · colorId)", i2Up.rows.length === 1 && approx(qtyOf(i2Up.rows), 10) && approx(qtyOf(c2Up.rows), 40), `${i2Up.rows.length} · ${qtyOf(c2Up.rows)}`);

    console.log("── §5 doğrudan sevk dahil ──");
    const ds = docOf("DS");
    const dsRoll = ds.find((r) => r.itemId === F.I1);
    const dsFark = ds.find((r) => r.itemId === null);
    check("§5a doğrudan sevk satırı: DIRECT, I1/C2/180, 20 m", dsRoll?.sourceKind === "DIRECT" && dsRoll.colorId === F.C2 && approx(dsRoll.qty, 20), JSON.stringify(dsRoll && { k: dsRoll.sourceKind, q: dsRoll.qty }));
    check("§5b mutabakat farkı kumaşı bilinmeyen satır: 5 m, 0 top", approx(dsFark?.qty, 5) && dsFark?.rollCount === 0);

    console.log("── §6 storno ve dönem dışı ──");
    check("§6a PLANNED (stornolu) sevkiyat girmez", docOf("S3").length === 0);
    check("§6b dönem dışı sevkiyat girmez", docOf("S4").length === 0);

    console.log("── §7 sıra ve sözleşme ──");
    check("§7a satırlar tarihe göre artan, ilk S2 (erken)", all.rows.every((r, i) => i === 0 || all.rows[i - 1]!.date <= r.date) && all.rows[0]?.docNo === `${TAG}-S2`, all.rows.map((r) => r.docNo.slice(-2)).join(","));
    check("§7b byCustomer metreye göre azalan (A 125 > B 70)", all.byCustomer[0]?.customerId === F.A && all.byCustomer[1]?.customerId === F.B);
    check("§7c özet: 2 müşteri, 3 belge, 8 top (S1 4 + iade 1 · S2 2 · DS 1 · fark 0)", all.summary.customerCount === 2 && all.summary.shipmentCount === 3 && all.summary.rollCount === 8, JSON.stringify(all.summary));
    const widths = (all.secenekler.width ?? []).map((w) => w.code).filter((c) => ["150", "152.5", "180"].includes(c));
    check("§7d en seçici sayısal sıralı ve normalize (150 · 152.5 · 180)", widths.join(",") === "150,152.5,180", widths.join(","));
    check("§7e süzgeçli yanıtta dusenSatir, süzgeçsizde yok", i2.dusenSatir !== undefined && i2.dusenSatir > 0 && genel.dusenSatir === undefined, `${i2.dusenSatir}`);
    const red = (q: object) => !productShipmentStatementQuerySchema.safeParse(q).success;
    check("§7f strict şema: geçersiz en / fazla anahtar / yön red; geçerli en geçer", red({ width: "abc" }) && red({ width: "1.2345" }) && red({ baska: "1" }) && red({ destination: "EXPORT" }) && !red({ width: "180" }));
    check("§7g satır tavanı: tam listede rowsOmitted 0", all.rowsOmitted === 0);
    // Tavan saf yardımcıda (2000+ satırlık DB fikstürü gerekmesin): tarih ↑ diziden EN YENİ satırlar kalır.
    const cap = capNewest([1, 2, 3, 4, 5], 3);
    const capFull = capNewest([1, 2], 3);
    check("§7h ⭐ tavanda EN YENİ satırlar kalır, sıra artan; rowsOmitted = kesilen eski satır", cap.rows.join(",") === "3,4,5" && cap.rowsOmitted === 2 && capFull.rows.join(",") === "1,2" && capFull.rowsOmitted === 0, `${cap.rows.join(",")} · ${cap.rowsOmitted}`);
  } finally {
    await cleanup();
  }
  console.log(`\n=== Sonuç: ${pass} geçti, ${fail} başarısız ===`);
  await pool.end();
  process.exit(fail > 0 ? 1 : 0);
}

main().catch(async (e) => {
  console.error("HATA", e);
  await cleanup().catch(() => undefined);
  await pool.end();
  process.exit(1);
});
