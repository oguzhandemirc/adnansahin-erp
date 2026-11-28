// =============================================================================
// BEKÇİ — İŞ EMRİ METRESİNİ SİPARİŞLERE PAYLAŞTIRMA (2026-11-16, D1)
// Çalıştır: npx tsx scripts/run-all-tests.ts test_workorder_order_allocation
// =============================================================================
// Tek kaynak `services/helpers/order-link-allocation.helper.ts`; uçlar
// `PUT /api/work-orders/:id/order-links/allocations` + `POST /:id/order-links { allocations }`.
//  §1 Tavan: top yokken hedef metre (TARGET), top girince giren ham metre (INPUT); detayda `allocation`
//  §2 1000 m giren, iki satır: 800+200 kabul · 800+300 → 400 ALLOCATION_OVER_BASIS, yazım geri alınır
//  §3 Kısmi gönderim: gönderilmeyen satır korunur · defter FIELD_CHANGED `orderAllocation` satırı yazar
//  §4 Düzenle (replace, yalnız orderLineIds) paylaştırmayı EZMEZ
//  §5 Tambur bağlamı: `plannedQty` paylaştırılmış satırda dolu, paylaştırmasızda null; `orderedQty` aynen
//  §6 MT dışı satır 400 (bağ da kurulmaz) · bağlı olmayan satır 400 · açık aşımı uyarı
//  §7 POST order-links `allocations` tavanı aşınca 400 ve bağ KURULMAZ
//  §8 Koparılan bağ toplamdan düşer
//  §9 Klon (parti ayırma, orderMode=keep) paylaştırmayı taşımaz → 0
//  §10 CANCELLED iş emri → 409 WO_PLAN_FROZEN
//  §11 `shippedQty` · bulut `siparisMetre` (= `orderedMeters`, aynı türetme) + İE (`siparisPaylari` hariç)/sipariş bulut
//      satırı önce-sonra AYNI; 2.13.2: `siparisPaylari` planlanan metresi Tambur `plannedQty` ile aynı (§11e)
//  §12 (2026-11-20) YARATMADA paylaştırma (`create` `orderLineAllocations[].allocatedQty`): aynı tx, aynı boğaz —
//      yazılır + defter · replay aynı kayıt, defter bir kez · tavan aşımı / KG satır 400 ve iş emri DOĞMAZ ·
//      eski gövde (`orderLineIds`, tablet) bağ 0 · tavan yok → serbest
//  §13 (2026-11-20) DÜZENLEDE paylaştırma (`replace` `orderLineAllocations[].allocatedQty`): metresiz gövde birebir
//      eskisi gibi (§13a-b, düzeltmeden ÖNCE yeşil koşularak sabitlendi) · metre gelirse aynı boğaz: yazım + defter +
//      açık uyarısı · tavan / KG 400 ve geri alım · giren satırın metresi tavana sayılır
//  §14 (2026-11-20) create + replace gövdesinde `allocatedQty` Sipariş Bağla ile AYNI Zod alanı (negatif/NaN/sonsuz/1e9 red)
//
// NEGATİF SONDALAR (2026-11-16, elle bozulup koşuldu, geri alındı):
//  S1 helper'da `assertAllocationWithinBasisTx` içindeki `allocated.gt(basis)` → `false` → §2b/§7 kırmızı.
//  S2 replace'teki `if (wanted === undefined) continue;` silinip `?? 0` geri kondu → §4 kırmızı.
//  S3 tambur `plannedQty` yerine `Number(ol.quantity)` yazıldı → §5 kırmızı.
//  S4 klonda `allocatedQty: 0` yerine kaynak miktarı kopyalandı → §9 kırmızı.
//  S5 (2026-11-20) `shareMeters` paylastirilanMetre'yi `Number(allocatedQty)` ile yazdı (0 → 0, null değil) → §11e kırmızı.
//  S6 (2026-11-20) create'te `applyOrderLinkAllocationsTx` çağrısı atlandı → §12a-d/f-h/j kırmızı (9).
//  S7 (2026-11-20) create eski doğrudan yazıma döndü (`allocatedQty: a.allocatedQty`, boğaz yok) → §12c/e-h kırmızı.
//  S8 (2026-11-20) replace'in eski doğrudan yazımı (`updateMany { allocatedQty: wanted }`, boğaz yok) → §13c/d/f/g/h/i
//      kırmızı (6), §13a/b/e/j yeşil — sabitleme eski kodla geçti.
//  S9 (2026-11-20) create/replace Zod'u eski `z.number().nonnegative()` → §14 iki red satırı kırmızı (1e9 geçti;
//      negatif/NaN/sonsuz eski şemada da reddediliyordu — zod 4).
// =============================================================================
import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import prisma from "../src/lib/prisma";
import { WorkOrderController } from "../src/controllers/workorder.controller";
import { WorkOrderService } from "../src/services/workorder.service";
import { workOrderLinkService } from "../src/services/workorder-link.service";
import { TamburService } from "../src/services/tambur.service";
import { cloneWorkOrderTx } from "../src/services/helpers/workorder-clone.helper";
import { findRecordProjection } from "../src/cloud-sync/projections";
import { buildRecords } from "../src/cloud-sync/record-builder";
import { ensureTestAdmin } from "./fixture-test-user";

const svc = new WorkOrderService();
const link = workOrderLinkService;
const tambur = new TamburService();
const TAG = `TST-WOALLOC-${Date.now()}`;

let pass = 0, fail = 0;
function check(label: string, cond: boolean, extra = ""): void {
  if (cond) { pass++; console.log(`  ✓ ${label}${extra ? ` — ${extra}` : ""}`); }
  else { fail++; console.log(`  ✗ FAIL: ${label}${extra ? ` — ${extra}` : ""}`); }
}
async function hata(fn: () => Promise<unknown>): Promise<{ code?: string; status?: number; message?: string } | null> {
  try { await fn(); return null; }
  catch (e) {
    const err = e as { details?: { code?: string }; statusCode?: number; message?: string };
    return { code: err.details?.code, status: err.statusCode, message: err.message };
  }
}

let ITEM = "", ADMIN = "", ST_FASON = "", ST_TAMBUR = "", CUSTOMER = "";
const woIds: string[] = [];
const orderIds: string[] = [];
const rollIds: string[] = [];

type Alloc = { basis: number | null; basisKind: string; allocated: number; remaining: number | null };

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

async function yeniWo(targetQuantity: number | null): Promise<string> {
  const res = await svc.create(
    { type: "STOCK_PRODUCTION", targetItemId: ITEM, width: 180, steps: [{ stationId: ST_TAMBUR }, { stationId: ST_FASON }], ...(targetQuantity != null ? { targetQuantity } : {}) } as Parameters<typeof svc.create>[0],
    ADMIN,
  );
  const id = (res.data as { id: string }).id;
  woIds.push(id);
  return id;
}

async function yeniSiparis(lines: { quantity: number; unit?: "MT" | "KG" }[]): Promise<string[]> {
  const o = await prisma.order.create({
    data: {
      orderNumber: `${TAG}-S${orderIds.length + 1}`,
      customerId: CUSTOMER,
      lines: { create: lines.map((l) => ({ itemId: ITEM, quantity: l.quantity, unit: l.unit ?? "MT" })) },
    },
    select: { id: true, lines: { select: { id: true }, orderBy: { quantity: "desc" } } },
  });
  orderIds.push(o.id);
  return o.lines.map((l) => l.id);
}

async function allocOf(woId: string): Promise<Alloc> {
  const r = await svc.findById(woId);
  return (r.data as { allocation: Alloc }).allocation;
}
async function qtyOf(woId: string, lineId: string): Promise<number | null> {
  const r = await prisma.workOrderToOrderLine.findFirst({ where: { workOrderId: woId, orderLineId: lineId, unlinkedAt: null }, select: { allocatedQty: true } });
  return r ? Number(r.allocatedQty) : null;
}

async function main(): Promise<void> {
  console.log("=== İş emri metresini siparişlere paylaştırma ===");
  await fikstur();
  try {
    const wo = await yeniWo(1200);
    const [L1, L2] = await yeniSiparis([{ quantity: 900 }, { quantity: 150 }]);
    await link.linkOrderLines(wo, [L1, L2], ADMIN);

    // ── §11 önce-sonra karşılaştırmasının ilk görüntüsü (paylaştırmadan ÖNCE) ──
    const isEmriP = findRecordProjection("is-emri")!;
    const siparisP = findRecordProjection("siparis")!;
    const NOW = Date.now();
    const shot = async () => {
      const ie = await buildRecords(isEmriP, [wo], NOW);
      const sp = await buildRecords(siparisP, [orderIds[0]], NOW);
      const lines = await prisma.orderLine.findMany({ where: { id: { in: [L1, L2] } }, select: { id: true, shippedQty: true, quantity: true }, orderBy: { id: "asc" } });
      // 2.13.2: `siparisPaylari` paylaştırmayı BİLEREK taşır (kullanıcı isteği) — "aynen" karşılaştırması onun dışındaki alanlardır.
      const ieRows = JSON.parse(JSON.stringify(ie.rows.get("is-emri") ?? [])) as Array<Record<string, unknown>>;
      const paylar = ieRows.map((r) => r.siparisPaylari);
      const ieRest = ieRows.map((r) => Object.fromEntries(Object.entries(r).filter(([k]) => k !== "siparisPaylari")));
      return { ie: JSON.stringify(ieRest), paylar, sp: JSON.stringify(sp.rows.get("siparis") ?? []), lines: JSON.stringify(lines) };
    };

    // ── §1 tavan ──
    console.log("\n§1 Tavan");
    let a = await allocOf(wo);
    check("§1a top yok → tavan hedef metre (TARGET 1200), paylaştırılan 0", a.basisKind === "TARGET" && a.basis === 1200 && a.allocated === 0 && a.remaining === 1200, JSON.stringify(a));
    const step1 = (await prisma.workOrderStep.findFirstOrThrow({ where: { workOrderId: wo, stepSequence: 1 }, select: { id: true } })).id;
    const roll = await prisma.roll.create({
      data: { barcode: `${TAG}-R1`, itemId: ITEM, initialQty: 1000, currentQty: 1000, status: "IN_PRODUCTION", currentStepId: step1 },
      select: { id: true },
    });
    rollIds.push(roll.id);
    a = await allocOf(wo);
    check("§1b top girince → tavan giren ham metre (INPUT 1000)", a.basisKind === "INPUT" && a.basis === 1000, JSON.stringify(a));
    const before = await shot();

    // ── §2 800+200 kabul, 800+300 red ──
    console.log("\n§2 Toplam tavanı");
    const ok = await link.setOrderLinkAllocations(wo, [{ orderLineId: L1, allocatedQty: 800 }, { orderLineId: L2, allocatedQty: 200 }], ADMIN);
    check("§2a 800+200 kabul, kalan 0", ok.data.allocation.allocated === 1000 && ok.data.allocation.remaining === 0 && ok.data.changed === 2, JSON.stringify(ok.data));
    check("§2a' açığı (150 m) aşan satır UYARI alır, engel değil", ok.data.warnings.some((w) => w.includes("açığı")), ok.data.warnings.join(" | "));
    const h = await hata(() => link.setOrderLinkAllocations(wo, [{ orderLineId: L1, allocatedQty: 800 }, { orderLineId: L2, allocatedQty: 300 }], ADMIN));
    check("§2b 800+300 → 400 ALLOCATION_OVER_BASIS", h?.code === "ALLOCATION_OVER_BASIS" && h.status === 400, JSON.stringify(h));
    check("§2c red sonrası değerler geri alındı (800/200)", (await qtyOf(wo, L1)) === 800 && (await qtyOf(wo, L2)) === 200);
    check("§2d red mesajı Türkçe ve fazlayı söyler", !!h?.message?.includes("fazla"), h?.message ?? "");

    // ── §3 kısmi + defter ──
    console.log("\n§3 Kısmi gönderim + defter");
    await link.setOrderLinkAllocations(wo, [{ orderLineId: L2, allocatedQty: 100 }], ADMIN);
    check("§3a yalnız L2 gönderildi → L1 800 korunur, L2 100", (await qtyOf(wo, L1)) === 800 && (await qtyOf(wo, L2)) === 100);
    const ev = await prisma.workOrderEvent.findMany({ where: { workOrderId: wo, field: "orderAllocation" }, select: { trigger: true, fromValue: true, toValue: true, toLabel: true } });
    check("§3b defterde 3 FIELD_CHANGED orderAllocation satırı (2 + 1), tetik ORDER_ALLOCATION", ev.length === 3 && ev.every((e) => e.trigger === "ORDER_ALLOCATION"), JSON.stringify(ev));
    const noop = await link.setOrderLinkAllocations(wo, [{ orderLineId: L2, allocatedQty: 100 }], ADMIN);
    check("§3c aynı değer → değişiklik yok, defter satırı yok", noop.data.changed === 0 && (await prisma.workOrderEvent.count({ where: { workOrderId: wo, field: "orderAllocation" } })) === 3);

    // ── §4 replace korur ──
    console.log("\n§4 Düzenle (replace) paylaştırmayı ezmez");
    const w0 = await prisma.workOrder.findUniqueOrThrow({ where: { id: wo }, select: { status: true, plannedStartDate: true, plannedEndDate: true, targetQuantity: true } });
    const curSteps = await prisma.workOrderStep.findMany({ where: { workOrderId: wo }, orderBy: { stepSequence: "asc" }, select: { id: true, stationId: true } });
    const r4 = await hata(() => svc.replace(wo, {
      type: "ORDER_PRODUCTION", targetItemId: ITEM, width: 180, targetQuantity: Number(w0.targetQuantity),
      steps: curSteps, orderLineIds: [L1, L2],
      plannedStartDate: w0.plannedStartDate?.toISOString(), plannedEndDate: w0.plannedEndDate?.toISOString(),
    } as Parameters<typeof svc.replace>[1], ADMIN));
    check("§4a replace geçti", r4 === null, JSON.stringify(r4));
    check("§4b replace sonrası L1 800 · L2 100 korunur", (await qtyOf(wo, L1)) === 800 && (await qtyOf(wo, L2)) === 100, `${await qtyOf(wo, L1)} / ${await qtyOf(wo, L2)}`);

    // ── §5 tambur ──
    console.log("\n§5 Tambur bağlamı");
    const card = await prisma.travelerCard.findUniqueOrThrow({ where: { workOrderId: wo }, select: { barcode: true, status: true } });
    if (card.status !== "ACTIVE") await prisma.travelerCard.update({ where: { workOrderId: wo }, data: { status: "ACTIVE" } });
    const ctx1 = await tambur.getTamburContext(card.barcode, { allowEmptyStep: true });
    const lines1 = ctx1.data.orders.flatMap((o) => o.lines) as { lineId: string; orderedQty: number; plannedQty: number | null }[];
    const c1 = lines1.find((l) => l.lineId === L1);
    const c2 = lines1.find((l) => l.lineId === L2);
    check("§5a paylaştırılan satırda plannedQty dolu (800), orderedQty siparişin kendisi (900)", c1?.plannedQty === 800 && c1?.orderedQty === 900, JSON.stringify(c1));
    check("§5b ikinci satır plannedQty 100", c2?.plannedQty === 100, JSON.stringify(c2));
    await link.setOrderLinkAllocations(wo, [{ orderLineId: L2, allocatedQty: 0 }], ADMIN);
    const ctx2 = await tambur.getTamburContext(card.barcode, { allowEmptyStep: true });
    const c2b = (ctx2.data.orders.flatMap((o) => o.lines) as { lineId: string; orderedQty: number; plannedQty: number | null }[]).find((l) => l.lineId === L2);
    check("§5c paylaştırma 0 → plannedQty null, orderedQty 150", c2b?.plannedQty === null && c2b?.orderedQty === 150, JSON.stringify(c2b));

    // ── §6 MT dışı / bağlı değil ──
    console.log("\n§6 Satır kuralları");
    const [L3] = await yeniSiparis([{ quantity: 50, unit: "KG" }]);
    const h6 = await hata(() => link.linkOrderLines(wo, [L3], ADMIN, [{ orderLineId: L3, allocatedQty: 5 }]));
    check("§6a KG satıra metre → 400 ALLOCATION_UNIT_NOT_MEASURED", h6?.code === "ALLOCATION_UNIT_NOT_MEASURED" && h6.status === 400, JSON.stringify(h6));
    check("§6b red sonrası KG satırı bağlanmadı (tx geri alındı)", (await qtyOf(wo, L3)) === null);
    const h6c = await hata(() => link.setOrderLinkAllocations(wo, [{ orderLineId: L3, allocatedQty: 0 }], ADMIN));
    check("§6c bağlı olmayan satır → 400 ORDER_LINK_NOT_ACTIVE", h6c?.code === "ORDER_LINK_NOT_ACTIVE", JSON.stringify(h6c));
    const ok6 = await link.linkOrderLines(wo, [L3], ADMIN, [{ orderLineId: L3, allocatedQty: 0 }]);
    check("§6d KG satıra 0 ile bağlama geçer", ok6.data.linked === 1 && (await qtyOf(wo, L3)) === 0);

    // ── §7 POST tavan ──
    console.log("\n§7 Bağlarken paylaştırma");
    const [L4] = await yeniSiparis([{ quantity: 400 }]);
    const h7 = await hata(() => link.linkOrderLines(wo, [L4], ADMIN, [{ orderLineId: L4, allocatedQty: 300 }]));
    check("§7a 800 + 300 > 1000 → 400 ve bağ KURULMAZ", h7?.code === "ALLOCATION_OVER_BASIS" && (await qtyOf(wo, L4)) === null, JSON.stringify(h7));
    const ok7 = await link.linkOrderLines(wo, [L4], ADMIN, [{ orderLineId: L4, allocatedQty: 200 }]);
    check("§7b 800 + 200 = 1000 → bağ kuruldu, yanıtta allocation", ok7.data.linked === 1 && ok7.data.allocation?.allocated === 1000 && (await qtyOf(wo, L4)) === 200, JSON.stringify(ok7.data.allocation));

    // ── §8 koparılan bağ ──
    console.log("\n§8 Koparılan bağ");
    await link.unlinkOrderLine(wo, L4, ADMIN);
    a = await allocOf(wo);
    check("§8 L4 koparıldı → toplam 800, kalan 200", a.allocated === 800 && a.remaining === 200, JSON.stringify(a));

    // ── §11 önce-sonra ──
    console.log("\n§11 Sevk · sipariş metresi · bulut aynen");
    // L4 bağı/koparması ve KG satırı ölçümü kirletmesin: aynı kapsamı (wo + ilk sipariş) yeniden ölç.
    await link.unlinkOrderLine(wo, L3, ADMIN);
    const after = await shot();
    check("§11a sipariş satırı miktar + shippedQty aynen", before.lines === after.lines);
    check("§11b bulut is-emri satırı (siparisMetre dahil; siparisPaylari HARİÇ) aynen", before.ie === after.ie, before.ie === after.ie ? "" : `${before.ie.slice(0, 300)} ≠ ${after.ie.slice(0, 300)}`);
    check("§11c bulut siparis satırı aynen", before.sp === after.sp);
    check("§11d paylaştırma YALNIZ is-emri.siparisPaylari'nda (sipariş satırında ve İE'nin diğer alanlarında yok)", !/allocat|paylast/i.test(after.ie + after.sp));
    // 2.13.2: bulutun planlanan metresi Tambur bağlamının `plannedQty`siyle AYNI (tek tanım `plannedQtyOf`).
    const ctx11 = await tambur.getTamburContext(card.barcode, { allowEmptyStep: true });
    const tamburLines = ctx11.data.orders.flatMap((o) => o.lines) as { lineId: string; orderedQty: number; plannedQty: number | null }[];
    const cloudPay = ((after.paylar[0] ?? []) as Array<{ siparisKalemiId: string; siparisMetre: number; paylastirilanMetre: number | null }>);
    const payDiff = tamburLines.filter((t) => {
      const c = cloudPay.find((x) => x.siparisKalemiId === t.lineId);
      return !c || c.paylastirilanMetre !== t.plannedQty || c.siparisMetre !== t.orderedQty;
    });
    check("§11e bulut siparisPaylari.paylastirilanMetre/siparisMetre = Tambur plannedQty/orderedQty (her satır)",
      tamburLines.length >= 2 && cloudPay.length === tamburLines.length && payDiff.length === 0 && cloudPay.some((c) => c.paylastirilanMetre === 800) && cloudPay.some((c) => c.paylastirilanMetre === null),
      JSON.stringify(cloudPay));

    // ── §9 klon ──
    console.log("\n§9 Klon");
    const clone = await prisma.$transaction((tx) => cloneWorkOrderTx(tx, { sourceWorkOrderId: wo, reEntryStepSequence: 1, targetColorId: null, orderMode: "keep", movedTotalQty: 0, userId: ADMIN }));
    woIds.push(clone.newWo.id);
    const cl = await prisma.workOrderToOrderLine.findMany({ where: { workOrderId: clone.newWo.id }, select: { allocatedQty: true } });
    check("§9 klonda bağlar var, paylaştırma 0", cl.length >= 2 && cl.every((x) => Number(x.allocatedQty) === 0), JSON.stringify(cl));

    // ── §10 CANCELLED ──
    console.log("\n§10 İptal edilmiş iş emri");
    const wo2 = await yeniWo(500);
    const [L5] = await yeniSiparis([{ quantity: 300 }]);
    await link.linkOrderLines(wo2, [L5], ADMIN);
    await prisma.workOrder.update({ where: { id: wo2 }, data: { status: "CANCELLED" } });
    const h10 = await hata(() => link.setOrderLinkAllocations(wo2, [{ orderLineId: L5, allocatedQty: 100 }], ADMIN));
    check("§10 CANCELLED → 409 WO_PLAN_FROZEN", h10?.status === 409 && h10.code === "WO_PLAN_FROZEN", JSON.stringify(h10));

    await yaratmadaPaylastirma();
    await duzenlemedePaylastirma();
    await govdeSozlesmesi();
  } finally {
    await temizle();
  }
  console.log(`\n=== Sonuç: ${pass} geçti, ${fail} başarısız ===`);
  await prisma.$disconnect();
  process.exit(fail > 0 ? 1 : 0);
}

// ── §12 YARATMADA paylaştırma (2026-11-20): `POST /work-orders` `orderLineAllocations[].allocatedQty` ──
type CreateBody = Parameters<typeof svc.create>[0];
async function siparisliWo(extra: Partial<CreateBody> & { clientToken: string }) {
  const res = await svc.create(
    { type: "ORDER_PRODUCTION", targetItemId: ITEM, width: 180, steps: [{ stationId: ST_TAMBUR }, { stationId: ST_FASON }], ...extra } as CreateBody,
    ADMIN,
  );
  const id = (res.data as { id: string }).id;
  if (!woIds.includes(id)) woIds.push(id);
  return { id, res: res as typeof res & { idempotentReplay?: boolean; warnings?: string[] } };
}
const tokenWo = (t: string) => prisma.workOrder.count({ where: { clientToken: t } });
const allocEvents = (woId: string) => prisma.workOrderEvent.count({ where: { workOrderId: woId, field: "orderAllocation" } });

async function yaratmadaPaylastirma(): Promise<void> {
  console.log("\n§12 Yaratmada paylaştırma");
  const [A, B] = await yeniSiparis([{ quantity: 600 }, { quantity: 250 }]);
  const T1 = randomUUID();
  const body = { clientToken: T1, targetQuantity: 500, orderLineAllocations: [{ orderLineId: A, allocatedQty: 300 }, { orderLineId: B }] };
  const c1 = await siparisliWo(body);
  check("§12a yaratmada A 300 yazıldı, miktarsız B 0 doğdu", (await qtyOf(c1.id, A)) === 300 && (await qtyOf(c1.id, B)) === 0, `${await qtyOf(c1.id, A)} / ${await qtyOf(c1.id, B)}`);
  const a12 = await allocOf(c1.id);
  check("§12b özet: tavan hedef 500 (TARGET), paylaştırılan 300", a12.basisKind === "TARGET" && a12.basis === 500 && a12.allocated === 300, JSON.stringify(a12));
  check("§12c defterde 1 FIELD_CHANGED orderAllocation satırı", (await allocEvents(c1.id)) === 1);
  const respLink = (c1.res.data as unknown as { orderLinks: { orderLineId: string; allocatedQty: unknown }[] }).orderLinks.find((l) => l.orderLineId === A);
  check("§12d yanıttaki bağ güncel miktarı taşır (300)", Number(respLink?.allocatedQty) === 300, String(respLink?.allocatedQty));

  const c1r = await siparisliWo(body);
  check("§12e aynı clientToken replay → aynı iş emri, idempotentReplay, defter ikinci kez yazılmaz",
    c1r.id === c1.id && c1r.res.idempotentReplay === true && (await allocEvents(c1.id)) === 1 && (await qtyOf(c1.id, A)) === 300);

  const [C, D2] = await yeniSiparis([{ quantity: 600 }, { quantity: 300 }]);
  const T2 = randomUUID();
  const h12 = await hata(() => siparisliWo({ clientToken: T2, targetQuantity: 500, orderLineAllocations: [{ orderLineId: C, allocatedQty: 400 }, { orderLineId: D2, allocatedQty: 200 }] }));
  check("§12f 400+200 > hedef 500 → 400 ALLOCATION_OVER_BASIS", h12?.code === "ALLOCATION_OVER_BASIS" && h12.status === 400, JSON.stringify(h12));
  check("§12g red → iş emri DOĞMADI (tx geri alındı)", (await tokenWo(T2)) === 0);

  const [K] = await yeniSiparis([{ quantity: 50, unit: "KG" }]);
  const T3 = randomUUID();
  const h12k = await hata(() => siparisliWo({ clientToken: T3, targetQuantity: 500, orderLineAllocations: [{ orderLineId: K, allocatedQty: 5 }] }));
  check("§12h KG satıra metre → 400 ALLOCATION_UNIT_NOT_MEASURED, iş emri doğmadı", h12k?.code === "ALLOCATION_UNIT_NOT_MEASURED" && (await tokenWo(T3)) === 0, JSON.stringify(h12k));

  // Eski istemci (tablet hızlı iş emri ve 2.13.2 öncesi panel): yalnız `orderLineIds` → bağ 0, defter satırı yok.
  const c4 = await siparisliWo({ clientToken: randomUUID(), targetQuantity: 500, orderLineIds: [C, D2] });
  check("§12i eski gövde (orderLineIds) → iki bağ 0, orderAllocation olayı yok",
    (await qtyOf(c4.id, C)) === 0 && (await qtyOf(c4.id, D2)) === 0 && (await allocEvents(c4.id)) === 0);

  // Tavan yok (top da hedef de yok) → paylaştırma serbest.
  const [E] = await yeniSiparis([{ quantity: 2000 }]);
  const c5 = await siparisliWo({ clientToken: randomUUID(), orderLineAllocations: [{ orderLineId: E, allocatedQty: 1500 }] });
  const a5 = await allocOf(c5.id);
  check("§12j tavan yok (NONE) → 1500 kabul", a5.basisKind === "NONE" && (await qtyOf(c5.id, E)) === 1500, JSON.stringify(a5));
}

// ── §13 DÜZENLEDE paylaştırma (2026-11-20): `PUT /work-orders/:id` `orderLineAllocations[].allocatedQty` ──
// Bugünkü panel bu yoldan metre göndermez (§13a-b sabitler: metresiz gövde birebir eskisi gibi).
// Metre gelirse yaratma ile AYNI boğaz (`applyOrderLinkAllocationsTx`): tavan, MT dışı, defter, uyarı.
async function duzenle(woId: string, links: Pick<CreateBody, "orderLineIds" | "orderLineAllocations">) {
  const w = await prisma.workOrder.findUniqueOrThrow({ where: { id: woId }, select: { plannedStartDate: true, plannedEndDate: true, targetQuantity: true } });
  const steps = await prisma.workOrderStep.findMany({ where: { workOrderId: woId }, orderBy: { stepSequence: "asc" }, select: { id: true, stationId: true } });
  return svc.replace(woId, {
    type: "ORDER_PRODUCTION", targetItemId: ITEM, width: 180, targetQuantity: w.targetQuantity == null ? null : Number(w.targetQuantity),
    steps, plannedStartDate: w.plannedStartDate?.toISOString(), plannedEndDate: w.plannedEndDate?.toISOString(), ...links,
  } as Parameters<typeof svc.replace>[1], ADMIN) as Promise<{ warnings?: string[]; data: unknown }>;
}

async function duzenlemedePaylastirma(): Promise<void> {
  console.log("\n§13 Düzenlemede paylaştırma");
  const wo = await yeniWo(1000);
  const [P, Q] = await yeniSiparis([{ quantity: 800 }, { quantity: 150 }]);
  await link.linkOrderLines(wo, [P, Q], ADMIN);
  await link.setOrderLinkAllocations(wo, [{ orderLineId: P, allocatedQty: 300 }, { orderLineId: Q, allocatedQty: 100 }], ADMIN);
  const ev0 = await allocEvents(wo);

  // Sabitleme — metresiz gövde (bugünkü panel): miktar korunur, defter/uyarı yok, giren bağ 0.
  const [N] = await yeniSiparis([{ quantity: 400 }]);
  const r1 = await duzenle(wo, { orderLineIds: [P, Q, N] });
  check("§13a orderLineIds gövdesi → P 300 · Q 100 korunur, giren N 0, orderAllocation olayı yok, açık uyarısı yok",
    (await qtyOf(wo, P)) === 300 && (await qtyOf(wo, Q)) === 100 && (await qtyOf(wo, N)) === 0 && (await allocEvents(wo)) === ev0 &&
      !(r1.warnings ?? []).some((w) => w.includes("açığı")),
    `${await qtyOf(wo, P)} / ${await qtyOf(wo, Q)} / ${await qtyOf(wo, N)} · olay ${await allocEvents(wo)}`);
  const r2 = await duzenle(wo, { orderLineAllocations: [{ orderLineId: P }, { orderLineId: Q }] });
  check("§13b miktarsız orderLineAllocations → kalan bağ korunur, N koparıldı, olay yok",
    r2 !== null && (await qtyOf(wo, P)) === 300 && (await qtyOf(wo, Q)) === 100 && (await qtyOf(wo, N)) === null && (await allocEvents(wo)) === ev0);

  // Metre gelirse: yaratma/Sipariş Bağla ile aynı kurallar.
  const r3 = await duzenle(wo, { orderLineAllocations: [{ orderLineId: P, allocatedQty: 700 }, { orderLineId: Q, allocatedQty: 200 }] });
  check("§13c 700+200 ≤ hedef 1000 → yazıldı, defterde 2 yeni orderAllocation olayı",
    (await qtyOf(wo, P)) === 700 && (await qtyOf(wo, Q)) === 200 && (await allocEvents(wo)) === ev0 + 2,
    `${await qtyOf(wo, P)} / ${await qtyOf(wo, Q)} · olay ${(await allocEvents(wo)) - ev0}`);
  check("§13d açığı (150 m) aşan Q UYARI alır, engel değil", (r3.warnings ?? []).some((w) => w.includes("açığı")), (r3.warnings ?? []).join(" | "));
  const respQ = (r3.data as { orderLinks: { orderLineId: string; allocatedQty: unknown }[] }).orderLinks.find((l) => l.orderLineId === Q);
  check("§13e yanıttaki bağ güncel miktarı taşır (200)", Number(respQ?.allocatedQty) === 200, String(respQ?.allocatedQty));

  const h1 = await hata(() => duzenle(wo, { orderLineAllocations: [{ orderLineId: P, allocatedQty: 900 }, { orderLineId: Q, allocatedQty: 200 }] }));
  check("§13f 900+200 > hedef 1000 → 400 ALLOCATION_OVER_BASIS", h1?.code === "ALLOCATION_OVER_BASIS" && h1.status === 400, JSON.stringify(h1));
  check("§13g red → değerler geri alındı (700/200)", (await qtyOf(wo, P)) === 700 && (await qtyOf(wo, Q)) === 200);

  const [K] = await yeniSiparis([{ quantity: 50, unit: "KG" }]);
  const h2 = await hata(() => duzenle(wo, { orderLineAllocations: [{ orderLineId: P }, { orderLineId: Q }, { orderLineId: K, allocatedQty: 5 }] }));
  check("§13h giren KG satıra metre → 400 ALLOCATION_UNIT_NOT_MEASURED, bağ kurulmadı",
    h2?.code === "ALLOCATION_UNIT_NOT_MEASURED" && (await qtyOf(wo, K)) === null, JSON.stringify(h2));

  const [M] = await yeniSiparis([{ quantity: 500 }]);
  const h3 = await hata(() => duzenle(wo, { orderLineAllocations: [{ orderLineId: P }, { orderLineId: Q }, { orderLineId: M, allocatedQty: 200 }] }));
  check("§13i giren satırın metresi tavana sayılır: 700+200+200 > 1000 → 400, M bağlanmadı",
    h3?.code === "ALLOCATION_OVER_BASIS" && (await qtyOf(wo, M)) === null, JSON.stringify(h3));
  await duzenle(wo, { orderLineAllocations: [{ orderLineId: P, allocatedQty: 0 }, { orderLineId: Q }, { orderLineId: M, allocatedQty: 200 }] });
  check("§13j P 0'a indi, Q korundu, giren M 200 yazıldı", (await qtyOf(wo, P)) === 0 && (await qtyOf(wo, Q)) === 200 && (await qtyOf(wo, M)) === 200,
    `${await qtyOf(wo, P)} / ${await qtyOf(wo, Q)} / ${await qtyOf(wo, M)}`);
}

// ── §14 Gövde sözleşmesi: create ve replace `allocatedQty`yi AYNI Zod kuralıyla süzer ──
// (Sipariş Bağla `orderLineAllocationItem` ile aynı alan: sonlu, negatif değil, ≤ 999.999.999.)
async function govdeSozlesmesi(): Promise<void> {
  console.log("\n§14 Gövde sözleşmesi (Zod)");
  const ctl = new WorkOrderController();
  let reached = 0;
  (ctl as unknown as { service: unknown }).service = {
    create: async () => { reached++; return {}; },
    replace: async () => { reached++; return {}; },
  };
  const run = async (kind: "create" | "replace", qty: number): Promise<"ok" | "zod" | string> => {
    let err: unknown = undefined;
    const body = {
      type: "ORDER_PRODUCTION", targetItemId: ITEM, steps: [{ stationId: ST_TAMBUR }],
      orderLineAllocations: [{ orderLineId: randomUUID(), allocatedQty: qty }],
    };
    const req = { body, params: { id: randomUUID() }, user: { userId: ADMIN } } as unknown as Request;
    const res = { status: () => res, json: () => res } as unknown as Response;
    const before = reached;
    await ctl[kind](req, res, ((e: unknown) => { err = e; }) as NextFunction);
    if (err instanceof ZodError) return "zod";
    if (err) return String(err);
    return reached === before + 1 ? "ok" : "servis çağrılmadı";
  };
  const runAll = async (kind: "create" | "replace", qs: number[]) => {
    const out: string[] = [];
    for (const q of qs) out.push(await run(kind, q)); // sıralı: `reached` sayacı paylaşılıyor
    return out;
  };
  for (const kind of ["create", "replace"] as const) {
    const bad = await runAll(kind, [-1, Number.NaN, Number.POSITIVE_INFINITY, 1_000_000_000]);
    check(`§14 ${kind}: negatif / NaN / sonsuz / 1e9 metre → Zod reddi, servise inmez`, bad.every((r) => r === "zod"), bad.join(","));
    const good = await runAll(kind, [0, 12.5, 999_999_999]);
    check(`§14 ${kind}: 0 / 12,5 / 999.999.999 → geçer`, good.every((r) => r === "ok"), good.join(","));
  }
}

async function temizle(): Promise<void> {
  const cards = await prisma.travelerCard.findMany({ where: { workOrderId: { in: woIds } }, select: { id: true } });
  const cardIds = cards.map((c) => c.id);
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
