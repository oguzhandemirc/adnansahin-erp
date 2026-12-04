// =============================================================================
// SİPARİŞ "NEREDE?" BEKÇİSİ (backend 2.11.4)
// =============================================================================
// Korunan davranış (tek kaynak `src/services/helpers/order-nerede*.helper.ts`):
//   §1 Saf türetme: her "Nerede?" dalı + "Sevk" dört durumu + termin sınırı.
//   §2 Liste zenginleştirme: fixture siparişlerinin cümlesi (aşama, fason firma+gün,
//      yalnız parti yoluyla bağlı sevke hazır top, eşitlik kırıcı, +K yer, çok İE'li sipariş).
//   §3 Süzgeçler: her sekme + fason firma + gün; liste = /stats sayımı; 400'ler.
//   §4 Sorgu bütçesi: zenginleştirme ve yan panel sorgu sayısı sipariş/İE sayısından bağımsız.
//   §5 Yan panel ucu şekli.
//   2026-12-03 "Toplar başka müşteriye gitti" (SHIPPED_ELSEWHERE): elde top yok + İE'nin sevkli toplarının
//   hiçbiri siparişin müşterisine gitmemiş → gri yeni cümle; biri bile gittiyse "Üretilen toplar gönderildi".
//   Negatif sondalar (2026-12-03, md5 ile geri alındı):
//     S1 `shippedElsewhereOf` müşteri eşitliği (`c === customerId → false`) silindi → §2 (b) kırmızı.
//     S2 sipariş müşterisi karşılaştırmaya verilmedi (`customerId` yerine undefined) → §2 (a) + §5 kırmızı.
//     S3 sevk müşterisi sorgusu İE başına döngüye çevrildi → §4 (c) kırmızı (10 / 13).
//   2026-12-03 sadeleştirme (`ready-roll.helper` + `progress`):
//   §6 Sevke hazır kalite kuralı: ayar `order.readyIncludesSecondQuality` KAPALI (varsayılan) → yalnız 1. kalite
//      (rol FIRST) + kalitesiz top; 2. kalite (FK ya da yalnız kod) ve A1_STOCK sayılmaz, "yer" de olmaz; AÇIK →
//      sayılır; fire (SCRAP) hiçbir durumda. "Sevke hazır" sekmesi = yükleyicinin hazır yer kümesi (iki ayarda).
//      Kapsama "Depo" (`getCoverageForLines` · `getSpecAvailability`) aynı kural.
//   §7 "Dökme": ACIK form parçalar "dökme" sayılır ("2 top · 3 dökme").
//   §8 Yan panel `progress`: yalnız bitmemiş iş; depodaki hazır top yok; "Üretim bitti" / "İşe başlanmadı" /
//      "İş emri açılmadı" / kapalı sipariş cümlesi / "Toplar başka müşteriye gitti".
//   Negatif sondalar (2026-12-03, md5 ile geri alındı): S4 ayar yok sayıldı (2. kalite hep) → 5 ✗ · S5 kalite
//   koşulu kaldırıldı → 9 ✗ · S6 sekme eski durum-yalnız koşulu → 5 ✗ · S7 dökme sayılmadı → 6 ✗ ·
//   S8 kartta hazır top da satır → 3 ✗.
//   §9 (2026-12-03) yer yok ama İE'lerin CANLI topu depoda (sayılmayan 2. kalite / fire) → liste "Üretim bitti"
//      (PRODUCTION_DONE, yan kartla aynı); "Üretilen toplar gönderildi" yalnız hiçbir canlı top kalmamışsa.
//      Patron "Üretim" aynı durumda TAMAMLANDI (yeni tür yok). Aşama cümlesi "Ad: N top · M dökme".
//   §10 (2026-12-04) yan kart `ready`: listedeki "Sevke hazır N top" ile AYNI küme; "depoda / çuvalda / başka
//      müşterinin çuvalında" kırılımı toplamı = N; çuval listesi; fire ve işi süren top sayılmaz.
// Temizlik finally'de, yalnız kendi ürettiklerini siler (FK sırası).
// =============================================================================
import type { Request } from "express";
import { Client } from "pg";
import prisma from "../src/lib/prisma";
import { orderService } from "../src/routes/order.routes";
import { deriveOrderNerede, deriveOrderSevk, deriveOrderUretim, piecesText, type NeredePlace } from "../src/services/helpers/order-nerede.helper";
import { attachNerede, loadNeredeContext, placesOf, rollsOfOrder, type NeredeLoadRow } from "../src/services/helpers/order-nerede-load.helper";
import { loadQualityRoles } from "../src/services/helpers/quality-role.helper";
import { SETTING_KEYS } from "../src/services/system-setting.service";
import { factoryDayStart } from "../src/constants/time";
import { ensureTestDyeHouse } from "./fixture-subcontractor";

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

async function errorCode(fn: () => Promise<unknown>): Promise<string> {
  try {
    await fn();
    return "hata yok";
  } catch (err) {
    const e = err as { statusCode?: number; details?: { code?: unknown } };
    return `${e.statusCode} ${String(e.details?.code)}`;
  }
}

// pg sorgu sayacı: Prisma adapter'ı her sorguyu `Client.prototype.query`den geçirir.
let queryCount = 0;
// `query` aşırı yüklü; tip zorlaması yerine defineProperty + Reflect.apply (tip mandalı B kümesi).
const origQuery = Client.prototype.query;
Object.defineProperty(Client.prototype, "query", {
  configurable: true,
  writable: true,
  value: function (this: Client, ...args: unknown[]) {
    queryCount++;
    return Reflect.apply(origQuery, this, args);
  },
});
async function countQueries(fn: () => Promise<unknown>): Promise<number> {
  const start = queryCount;
  await fn();
  return queryCount - start;
}

interface Row {
  id: string;
  nerede?: { kind: string; tone: string; text: string; extraPlaces: number; overdue: boolean; overdueText: string | null };
  sevk?: { kind: string; text: string; shipped: number; requested: number | null; unit: string | null };
}

function pureChecks(): void {
  const now = new Date();
  const open = { status: "APPROVED" as const, manualClosedById: null, deadline: null };
  const none = { activeWoCount: 0, places: [], anyRoll: false };
  const one = { activeWoCount: 1, places: [], anyRoll: false };
  check("§1 iptal", deriveOrderNerede({ ...open, status: "CANCELLED" }, one).text === "Sipariş iptal edildi");
  check("§1 otomatik kapanış → Hepsi gönderildi", deriveOrderNerede({ ...open, status: "COMPLETED" }, one).kind === "ALL_SHIPPED");
  const closed = { ...open, status: "COMPLETED" as const, manualClosedById: "u" };
  check("§1 elle kapatılan → Sipariş elle kapatıldı", deriveOrderNerede(closed, one).text === "Sipariş elle kapatıldı");
  check("§1 İE yok", deriveOrderNerede(open, none).text === "İş emri açılmadı");
  check("§1 İE var top yok", deriveOrderNerede(open, one).text === "İşe başlanmadı");
  check("§1 toplar gitmiş", deriveOrderNerede(open, { ...one, anyRoll: true }).text === "Üretilen toplar gönderildi");
  const held = deriveOrderNerede(open, { ...one, anyRoll: true, anyHeld: true });
  check("§9 yer yok + elde canlı top → Üretim bitti (gri)", held.kind === "PRODUCTION_DONE" && held.tone === "gray" && held.text === "Üretim bitti", held.text);
  const heldElse = deriveOrderNerede(open, { ...one, anyRoll: true, anyHeld: true, shippedElsewhere: true });
  check("§9 başka müşteri dalı önde kalır", heldElse.kind === "SHIPPED_ELSEWHERE", heldElse.text);
  const U = (anyHeld: boolean) => deriveOrderUretim({ woStatuses: ["IN_PROGRESS"], places: [], anyRoll: true, anyHeld });
  check("§9 patron Üretim: elde canlı top → TAMAMLANDI (yeni tür yok)", JSON.stringify(U(true)) === JSON.stringify({ tur: "TAMAMLANDI", metin: "Tamamlandı" }), JSON.stringify(U(true)));
  check("§9 patron Üretim: hiç top kalmadı → GONDERILDI", U(false).tur === "GONDERILDI", JSON.stringify(U(false)));
  const stepDk = deriveOrderNerede(open, { ...one, places: [{ kind: "STEP", key: "STEP:K", name: "Kurşun + KK2", rollCount: 16, openCount: 12, sequence: 3, days: null }] });
  check("§9 aşama cümlesi 'Ad: N top · M dökme'", stepDk.text === "Kurşun + KK2: 4 top · 12 dökme", stepDk.text);
  const elsewhere = deriveOrderNerede(open, { ...one, anyRoll: true, shippedElsewhere: true });
  check("§1 toplar başka müşteriye gitti (gri)", elsewhere.kind === "SHIPPED_ELSEWHERE" && elsewhere.tone === "gray" && elsewhere.text === "Toplar başka müşteriye gitti", elsewhere.text);
  const pl = (kind: NeredePlace["kind"], name: string, rollCount: number, sequence: number, days: number | null = null, openCount = 0): NeredePlace => ({
    kind, key: `${kind}:${name}`, name, rollCount, openCount, sequence, days,
  });
  check("§7 yalnız top", piecesText(4, 0) === "4 top");
  check("§7 yalnız dökme", piecesText(12, 12) === "12 dökme");
  check("§7 karışık", piecesText(16, 12) === "4 top · 12 dökme", piecesText(16, 12));
  const dk = deriveOrderNerede(open, { ...one, places: [pl("FASON", "Özbek Boya", 5, 2, 3, 5)] });
  check("§7 fasonda dökme cümlesi", dk.text === "Fasonda – Özbek Boya · 5 dökme · 3 gündür", dk.text);
  const st = deriveOrderNerede(open, { ...one, places: [pl("STEP", "Tambur", 16, 3, null, 12)] });
  check("§7 aşamada karışık", st.text === "Tambur: 4 top · 12 dökme", st.text);
  const fason = deriveOrderNerede(open, { ...one, places: [pl("FASON", "Akın Boya", 8, 2, 3)] });
  check("§1 fason cümlesi", fason.text === "Fasonda – Akın Boya · 8 top · 3 gündür" && fason.tone === "orange", fason.text);
  const today = deriveOrderNerede(open, { ...one, places: [pl("FASON", "Akın Boya", 1, 2, 0)] });
  check("§1 fason bugün", today.text === "Fasonda – Akın Boya · 1 top · bugün gönderildi", today.text);
  const tie = deriveOrderNerede(open, {
    ...one,
    places: [pl("STEP", "Tambur", 2, 5), pl("FASON", "X", 2, 2, 1), pl("READY", "", 2, Number.MAX_SAFE_INTEGER)],
  });
  check("§1 eşitlikte hazır önde + K", tie.text === "Sevke hazır · 2 top · +2 yerde daha" && tie.extraPlaces === 2, tie.text);
  const tie2 = deriveOrderNerede(open, { ...one, places: [pl("STEP", "Ham kontrol", 3, 1), pl("STEP", "Tambur", 3, 4)] });
  check("§1 aynı türde büyük rota sırası önde", tie2.text === "Tambur: 3 top · +1 yerde daha", tie2.text);
  const liveWins = deriveOrderNerede(open, { ...one, anyRoll: true, shippedElsewhere: true, places: [pl("READY", "", 1, Number.MAX_SAFE_INTEGER)] });
  check("§1 elde top varsa yer cümlesi önde (başka müşteri dalı yalnız top yokken)", liveWins.kind === "READY", liveWins.text);

  const start = factoryDayStart(now);
  check("§1 termin bugün → geçmedi", !deriveOrderNerede({ ...open, deadline: start }, none, now).overdue);
  const late = deriveOrderNerede({ ...open, deadline: new Date(start.getTime() - 1) }, none, now);
  check("§1 termin dün → Termini geçti", late.overdue && late.overdueText === "Termini geçti");
  check("§1 kapanmış siparişte termin rozeti yok", !deriveOrderNerede({ ...open, status: "COMPLETED", deadline: new Date(0) }, none, now).overdue);

  const L = (q: number, s: number, unit: "MT" | "KG" = "MT", cancelled = false) => ({
    quantity: q, shippedQty: s, unit, cancelledAt: cancelled ? new Date() : null,
  });
  check("§1 sevk yok", deriveOrderSevk(open, [L(100, 0)]).text === "Henüz gönderilmedi");
  const part = deriveOrderSevk(open, [L(2000, 1200), L(400, 0)]);
  check("§1 kısmi sevk", part.text === "Bir kısmı gönderildi (1.200 / 2.400 m)", part.text);
  check("§1 sevk ≥ istenen", deriveOrderSevk(open, [L(100, 100)]).kind === "ALL");
  const cancelLine = deriveOrderSevk(open, [L(100, 50), L(500, 30, "MT", true)]);
  check("§1 iptal kalemin yalnız sevk edileni istenene girer", cancelLine.requested === 130 && cancelLine.text === "Bir kısmı gönderildi (80 / 130 m)", cancelLine.text);
  const mixed = deriveOrderSevk({ ...open, status: "PARTIAL_SHIPPED" }, [L(100, 50), L(10, 0, "KG")]);
  check("§1 karışık birimde sayı yok", mixed.text === "Bir kısmı gönderildi" && mixed.unit === null, mixed.text);
  const cl = deriveOrderSevk(closed, [L(2400, 1200)]);
  check("§1 elle kapatılan sevk", cl.kind === "CLOSED" && cl.text === "Sipariş elle kapatıldı (1.200 / 2.400 m gönderildi)", cl.text);
}

async function main(): Promise<void> {
  pureChecks();

  const ts = Date.now();
  const P = `TEST-NRD-${ts}`;
  const ids = { customers: [] as string[], items: [] as string[], stations: [] as string[], orders: [] as string[], wos: [] as string[], batches: [] as string[], rolls: [] as string[], dispatches: [] as string[], shipments: [] as string[], sacks: [] as string[] };
  const DAY = 86_400_000;

  try {
    const dye = await ensureTestDyeHouse();
    const customer = await prisma.customer.create({ data: { code: `TNRD${ts}`, name: `${P} MUSTERI` }, select: { id: true } });
    ids.customers.push(customer.id);
    const item = await prisma.item.create({
      data: { code: `${P}-IT`, name: `${P} KUMAS`, itemType: "FABRIC", unit: "MT" },
      select: { id: true },
    });
    ids.items.push(item.id);
    const inSt = await prisma.station.create({
      data: { code: `${P}-IC`, name: `${P} Ham kontrol`, type: "INTERNAL", kind: "OTHER" },
      select: { id: true, name: true },
    });
    const exSt = await prisma.station.create({
      data: { code: `${P}-FS`, name: `${P} Boyahane`, type: "EXTERNAL", kind: "SUBCONTRACTOR" },
      select: { id: true },
    });
    ids.stations.push(inSt.id, exSt.id);

    let n = 0;
    const mkOrder = async (status: "APPROVED" | "PARTIAL_SHIPPED" | "COMPLETED" | "CANCELLED", qty: number, shipped: number, deadline: Date | null = null, width: number | null = null) => {
      n++;
      const o = await prisma.order.create({
        data: {
          orderNumber: `${P}-${n}`,
          customerId: customer.id,
          status,
          deadline,
          shippedQty: shipped,
          lines: { create: [{ itemId: item.id, quantity: qty, shippedQty: shipped, unit: "MT", width }] },
        },
        select: { id: true, lines: { select: { id: true } } },
      });
      ids.orders.push(o.id);
      return { id: o.id, lineId: o.lines[0]!.id };
    };
    const mkWo = async (status: "PLANNED" | "IN_PROGRESS" | "COMPLETED", lineIds: string[]) => {
      n++;
      const wo = await prisma.workOrder.create({
        data: {
          workOrderNumber: `${P}-IE-${n}`,
          status,
          type: "ORDER_PRODUCTION",
          targetItemId: item.id,
          width: 300,
          steps: { create: [{ stationId: inSt.id, stepSequence: 1 }, { stationId: exSt.id, stepSequence: 2 }] },
        },
        select: { id: true, steps: { orderBy: { stepSequence: "asc" }, select: { id: true } } },
      });
      ids.wos.push(wo.id);
      for (const l of lineIds) await prisma.workOrderToOrderLine.create({ data: { workOrderId: wo.id, orderLineId: l } });
      const b = await prisma.batch.create({ data: { batchNumber: `${P}-B${n}`.slice(0, 60), workOrderId: wo.id }, select: { id: true } });
      ids.batches.push(b.id);
      return { id: wo.id, s1: wo.steps[0]!.id, s2: wo.steps[1]!.id, batchId: b.id };
    };
    type RS = "IN_PRODUCTION" | "AT_SUBCONTRACTOR" | "WAREHOUSE" | "A1_STOCK" | "SHIPPED";
    const mkRoll = async (
      status: RS,
      opts: { batchId?: string; stepId?: string; qty?: number; shipmentId?: string; sackId?: string; open?: boolean; gradeId?: string; gradeCode?: string },
    ) => {
      const r = await prisma.roll.create({
        data: {
          itemId: item.id, initialQty: opts.qty ?? 100, currentQty: opts.qty ?? 100, width: 300, status,
          batchId: opts.batchId ?? null, currentStepId: opts.stepId ?? null, shipmentId: opts.shipmentId ?? null, sackId: opts.sackId ?? null,
          form: opts.open ? "ACIK" : "TOP", qualityGradeId: opts.gradeId ?? null, qualityGrade: opts.gradeCode ?? null,
        },
        select: { id: true },
      });
      ids.rolls.push(r.id);
      return r.id;
    };
    const mkDispatch = async (wo: { id: string; batchId: string }, stepId: string, at: Date, rollIds: string[]) => {
      n++;
      const d = await prisma.subcontractorDispatch.create({
        data: {
          dispatchNo: `${P}-SD${n}`, subcontractorId: dye.id, workOrderId: wo.id, batchId: wo.batchId, stepId, dispatchedAt: at,
          items: { create: rollIds.map((rollId) => ({ rollId, dispatchedQty: 100 })) },
        },
        select: { id: true },
      });
      ids.dispatches.push(d.id);
    };

    const now = new Date();
    const oCancel = await mkOrder("CANCELLED", 100, 0);
    const oDone = await mkOrder("COMPLETED", 100, 100);
    const oNoWo = await mkOrder("APPROVED", 100, 0, new Date(now.getTime() - 3 * DAY));
    const oPlanned = await mkOrder("APPROVED", 100, 0);
    const oShipped = await mkOrder("PARTIAL_SHIPPED", 200, 120);
    const oMulti = await mkOrder("APPROVED", 500, 0);
    const oReady = await mkOrder("APPROVED", 200, 0);
    const oTie = await mkOrder("APPROVED", 200, 0);

    await mkWo("PLANNED", [oPlanned.lineId]);
    const woShipped = await mkWo("COMPLETED", [oShipped.lineId]);
    await mkRoll("SHIPPED", { batchId: woShipped.batchId });
    const woMulti = await mkWo("IN_PROGRESS", [oMulti.lineId]);
    for (let i = 0; i < 3; i++) await mkRoll("IN_PRODUCTION", { batchId: woMulti.batchId, stepId: woMulti.s1 });
    const sub1 = [await mkRoll("AT_SUBCONTRACTOR", { batchId: woMulti.batchId, stepId: woMulti.s2 }), await mkRoll("AT_SUBCONTRACTOR", { batchId: woMulti.batchId, stepId: woMulti.s2 })];
    await mkDispatch(woMulti, woMulti.s2, new Date(now.getTime() - 5 * DAY), sub1);
    // Hazır toplar YALNIZ parti yoluyla bağlı (currentStep/producedInStep yok) — sahadaki WAREHOUSE şekli.
    const woReady = await mkWo("COMPLETED", [oReady.lineId]);
    await mkRoll("WAREHOUSE", { batchId: woReady.batchId });
    await mkRoll("WAREHOUSE", { batchId: woReady.batchId });
    const woTie = await mkWo("IN_PROGRESS", [oTie.lineId]);
    await mkRoll("WAREHOUSE", { batchId: woTie.batchId });
    const subTie = await mkRoll("AT_SUBCONTRACTOR", { batchId: woTie.batchId, stepId: woTie.s2 });
    await mkDispatch(woTie, woTie.s2, now, [subTie]);
    // Çok İE'li sipariş: üç İE'nin toplarını birlikte görür (paylaşılan İE bilgisi her siparişte).
    const oThree = await mkOrder("APPROVED", 900, 0);
    for (const w of [woMulti, woReady, woTie]) await prisma.workOrderToOrderLine.create({ data: { workOrderId: w.id, orderLineId: oThree.lineId } });
    // İE topları BAŞKA müşteriye sevk (saha: AUROLİS siparişinin 16 topu) — müşteri hâlâ mal bekler.
    const other = await prisma.customer.create({ data: { code: `TNRDO${ts}`, name: `${P} DIGER` }, select: { id: true } });
    ids.customers.push(other.id);
    const mkShipment = async (customerId: string) => {
      const s = await prisma.shipment.create({ data: { shipmentNo: `${P}-SH${ids.shipments.length}`, customerId, status: "DISPATCHED", dispatchedAt: now }, select: { id: true } });
      ids.shipments.push(s.id);
      return s.id;
    };
    const shOther = await mkShipment(other.id);
    const shOwn = await mkShipment(customer.id);
    const oElse = await mkOrder("APPROVED", 300, 0);
    const woElse = await mkWo("COMPLETED", [oElse.lineId]);
    await mkRoll("SHIPPED", { batchId: woElse.batchId, shipmentId: shOther });
    await mkRoll("SHIPPED", { batchId: woElse.batchId, shipmentId: shOther });
    // En az biri kendi müşterisine gitti → bugünkü cümle kalır.
    const oMine = await mkOrder("PARTIAL_SHIPPED", 300, 100);
    const woMine = await mkWo("COMPLETED", [oMine.lineId]);
    await mkRoll("SHIPPED", { batchId: woMine.batchId, shipmentId: shOther });
    await mkRoll("SHIPPED", { batchId: woMine.batchId, shipmentId: shOwn });

    // ── §2 liste ──────────────────────────────────────────────────────────
    const list = async (q: Record<string, string> = {}) =>
      (await orderService.findAll({ query: { "filter[customerId]": customer.id, pageSize: "50", ...q } } as unknown as Request)) as unknown as {
        data: Row[];
        pagination: { total: number };
      };
    const stats = async (q: Record<string, string> = {}) =>
      ((await orderService.getOrderStats({ query: { "filter[customerId]": customer.id, ...q } } as unknown as Request)).data as { totalCount: number }).totalCount;

    const all = await list();
    const by = new Map(all.data.map((r) => [r.id, r]));
    const t = (o: { id: string }) => by.get(o.id)?.nerede?.text ?? "(yok)";
    check("§2 tüm satırlarda nerede+sevk", all.data.length === 11 &&all.data.every((r) => r.nerede && r.sevk), String(all.data.length));
    check("§2 iptal", t(oCancel) === "Sipariş iptal edildi", t(oCancel));
    check("§2 hepsi gönderildi", t(oDone) === "Hepsi gönderildi" && by.get(oDone.id)?.sevk?.kind === "ALL", t(oDone));
    check("§2 İE yok + Termini geçti", t(oNoWo) === "İş emri açılmadı" && by.get(oNoWo.id)?.nerede?.overdueText === "Termini geçti", t(oNoWo));
    check("§2 işe başlanmadı", t(oPlanned) === "İşe başlanmadı", t(oPlanned));
    check("§2 üretilen toplar gönderildi", t(oShipped) === "Üretilen toplar gönderildi", t(oShipped));
    check("§2 kısmi sevk metni", by.get(oShipped.id)?.sevk?.text === "Bir kısmı gönderildi (120 / 200 m)", by.get(oShipped.id)?.sevk?.text);
    check("§2 aşama + fason ikinci yer", t(oMulti) === `${inSt.name}: 3 top · +1 yerde daha`, t(oMulti));
    check("§2 parti yoluyla bağlı hazır toplar", t(oReady) === "Sevke hazır · 2 top", t(oReady));
    check("§2 eşitlikte hazır > fason", t(oTie) === "Sevke hazır · 1 top · +1 yerde daha", t(oTie));
    check("§2 çok İE'li sipariş birleşik sayım", t(oThree) === "Sevke hazır · 3 top · +2 yerde daha", t(oThree));
    const neElse = by.get(oElse.id)?.nerede;
    check("§2 (a) İE topları yalnız başka müşteriye → Toplar başka müşteriye gitti (gri)", neElse?.text === "Toplar başka müşteriye gitti" && neElse.kind === "SHIPPED_ELSEWHERE" && neElse.tone === "gray", t(oElse));
    check("§2 (b) en az biri kendi müşterisine → Üretilen toplar gönderildi", t(oMine) === "Üretilen toplar gönderildi" && by.get(oMine.id)?.nerede?.kind === "PRODUCED_SHIPPED", t(oMine));
    const cur = (await orderService.findAll({ query: { "filter[customerId]": customer.id, mode: "cursor", limit: "50" } } as unknown as Request)) as unknown as { data: Row[] };
    check("§2 cursor modunda da zenginleşir", cur.data.length === 11 &&cur.data.every((r) => r.nerede?.text === by.get(r.id)?.nerede?.text));

    // ── §3 süzgeçler ──────────────────────────────────────────────────────
    const expectSet = async (label: string, q: Record<string, string>, want: { id: string }[]) => {
      const r = await list(q);
      const got = r.data.map((x) => x.id).sort();
      const exp = want.map((x) => x.id).sort();
      const st = await stats(q);
      check(`§3 ${label}`, JSON.stringify(got) === JSON.stringify(exp) && r.pagination.total === exp.length && st === exp.length, `liste=${got.length} beklenen=${exp.length} stats=${st}`);
    };
    const openAll = [oNoWo, oPlanned, oShipped, oMulti, oReady, oTie, oThree, oElse, oMine];
    await expectSet("BEKLEYEN", { "filter[nerede]": "BEKLEYEN" }, openAll);
    await expectSet("FASONDA", { "filter[nerede]": "FASONDA" }, [oMulti, oTie, oThree]);
    await expectSet("SEVKE_HAZIR", { "filter[nerede]": "SEVKE_HAZIR" }, [oReady, oTie, oThree]);
    await expectSet("KISMEN", { "filter[nerede]": "KISMEN" }, [oShipped, oMine]);
    await expectSet("GECIKEN", { "filter[nerede]": "GECIKEN" }, [oNoWo]);
    await expectSet("fasonFirma", { "filter[fasonFirma]": dye.id }, [oMulti, oTie, oThree]);
    await expectSet("fasonGun=3 (5 gündür olan)", { "filter[fasonGun]": "3" }, [oMulti, oThree]);
    await expectSet("fasonGun=0 (bugün gönderilen hariç)", { "filter[fasonGun]": "0", "filter[nerede]": "FASONDA" }, [oMulti, oThree]);
    await expectSet("fasonGun=10", { "filter[fasonGun]": "10" }, []);
    await expectSet("boş değer = süzgeç yok", { "filter[nerede]": "" }, all.data);
    for (const [k, v] of [["nerede", "x"], ["nerede", "fasonda"], ["fasonGun", "-1"], ["fasonGun", "abc"], ["fasonGun", "2.5"], ["fasonGun", "3651"], ["fasonFirma", "abc"]] as const) {
      const code = await errorCode(() => list({ [`filter[${k}]`]: v }));
      check(`§3 400 filter[${k}]=${v}`, code === "400 INVALID_FILTER_VALUE", code);
    }
    const sc = await errorCode(() => stats({ "filter[nerede]": "x" }));
    check("§3 /stats da 400", sc === "400 INVALID_FILTER_VALUE", sc);

    // ── §4 sorgu bütçesi ──────────────────────────────────────────────────
    const rows = all.data as unknown as Record<string, unknown>[];
    const small = rows.filter((r) => r.id === oMulti.id || r.id === oShipped.id);
    // `small`ta canlı topu olmayan TEK sipariş (oShipped), `rows`ta üç (oShipped · oElse · oMine): sevk müşterisi
    // sorgusu sipariş/İE başına dönseydi sayılar ayrışırdı.
    const q2 = await countQueries(() => attachNerede(small));
    const q9 = await countQueries(() => attachNerede(rows));
    // Tavan 13 (2026-12-03 +1: yeri olmayan İE’lerin elde canlı topu — "Üretim bitti" ayrımı, `woWithHeldRoll`).
    check("§4 (c) zenginleştirme: 2 sipariş = 11 sipariş sorgu sayısı", q2 === q9 && q9 > 0 && q9 <= 13, `${q2} / ${q9}`);
    const d1 = await countQueries(() => orderService.getNerede(oMulti.id));
    const d3 = await countQueries(() => orderService.getNerede(oThree.id));
    check("§4 yan panel: 1 İE = 3 İE sorgu sayısı", d1 === d3 && d1 > 0, `${d1} / ${d3}`);
    const dShipped = await countQueries(() => orderService.getNerede(oShipped.id));
    const dElse = await countQueries(() => orderService.getNerede(oElse.id));
    check("§4 yan panel: topu kalmamış siparişte de sabit", dShipped === dElse && dElse > 0, `${dShipped} / ${dElse}`);

    // ── §5 yan panel ──────────────────────────────────────────────────────
    const det = (await orderService.getNerede(oMulti.id)).data as {
      nerede: { text: string };
      workOrders: Array<{ steps: Array<{ state: string; rollCount: number; text: string; fason: Array<{ days: number; text: string }> }>; ready: { rollCount: number }; lastMovementText: string | null }>;
    };
    check("§5 detay nerede = liste", det.nerede.text === t(oMulti));
    const w = det.workOrders[0];
    check("§5 tek İE kartı", det.workOrders.length === 1);
    check("§5 aşama adımı CURRENT + 3 top", w?.steps[0]?.state === "CURRENT" && w.steps[0].rollCount === 3, w?.steps[0]?.text);
    check("§5 fason adımı firma + 5 gün", w?.steps[1]?.fason[0]?.days === 5 && w.steps[1].fason[0].text === `${dye.name} · 2 top · 5 gündür`, w?.steps[1]?.fason[0]?.text);
    check("§5 son hareket fabrika saatiyle", typeof w?.lastMovementText === "string" && /^\d\d\.\d\d\.\d{4} \d\d:\d\d$/.test(w.lastMovementText ?? ""), String(w?.lastMovementText));
    const det3 = (await orderService.getNerede(oThree.id)).data as { workOrders: Array<{ ready: { rollCount: number } }> };
    check("§5 üç İE kartı, hazır toplam 3", det3.workOrders.length === 3 && det3.workOrders.reduce((a, x) => a + x.ready.rollCount, 0) === 3);
    const detElse = (await orderService.getNerede(oElse.id)).data as { nerede: { kind: string; text: string } };
    check("§5 detay: başka müşteriye gitti = liste", detElse.nerede.kind === "SHIPPED_ELSEWHERE" && detElse.nerede.text === t(oElse), detElse.nerede.text);
    const detMine = (await orderService.getNerede(oMine.id)).data as { nerede: { text: string } };
    check("§5 detay: kendi müşterisine giden varsa = liste", detMine.nerede.text === "Üretilen toplar gönderildi", detMine.nerede.text);
    const nf = await errorCode(() => orderService.getNerede("00000000-0000-4000-8000-000000000000"));
    check("§5 olmayan sipariş 404", nf.startsWith("404"), nf);

    // ── §8 yan panel progress (yalnız bitmemiş iş) ────────────────────────
    type Prog = { kind: string; text: string | null; workOrders: Array<{ lines: Array<{ kind: string; text: string }>; lastMovementText: string | null }> };
    const prog = async (o: { id: string }) => ((await orderService.getNerede(o.id)).data as { progress: Prog }).progress;
    const pm = await prog(oMulti);
    const pmLines = pm.workOrders[0]?.lines.map((l) => l.text) ?? [];
    check(
      "§8 işi süren İE: aşama + fason satırı rota sırasıyla, üst cümle yok",
      pm.kind === "RUNNING" && pm.text === null && pm.workOrders.length === 1 &&
        JSON.stringify(pmLines) === JSON.stringify([`${inSt.name}: 3 top`, `Fasonda – ${dye.name} · 2 top · 5 gündür`]),
      JSON.stringify(pmLines),
    );
    check("§8 işi süren İE'de son hareket", typeof pm.workOrders[0]?.lastMovementText === "string");
    const pReady = await prog(oReady);
    check("§8 depoda hazır top var, iş bitti → Üretim bitti (hazır top gösterilmez)", pReady.kind === "DONE" && pReady.text === "Üretim bitti" && pReady.workOrders.length === 0, JSON.stringify(pReady));
    const pTie = await prog(oTie);
    check("§8 hazır + fason → yalnız fason satırı", pTie.workOrders.length === 1 && pTie.workOrders[0]?.lines.length === 1 && pTie.workOrders[0].lines[0]?.kind === "FASON", JSON.stringify(pTie.workOrders));
    const pPlanned = await prog(oPlanned);
    check("§8 hiç top yok → İşe başlanmadı", pPlanned.kind === "NOT_STARTED" && pPlanned.text === "İşe başlanmadı", JSON.stringify(pPlanned));
    const pNoWo = await prog(oNoWo);
    check("§8 İE yok → İş emri açılmadı", pNoWo.kind === "NO_WORK_ORDER" && pNoWo.text === "İş emri açılmadı");
    const pCancel = await prog(oCancel);
    check("§8 iptal sipariş mevcut cümleyi korur", pCancel.kind === "CLOSED" && pCancel.text === "Sipariş iptal edildi");
    const pDone = await prog(oDone);
    check("§8 tamamlanan sipariş mevcut cümleyi korur", pDone.kind === "CLOSED" && pDone.text === "Hepsi gönderildi");
    const pElse = await prog(oElse);
    check("§8 toplar başka müşteriye gitti korunur", pElse.kind === "SHIPPED_ELSEWHERE" && pElse.text === "Toplar başka müşteriye gitti");
    const pShipped = await prog(oShipped);
    check("§8 toplar gönderilmiş → Üretim bitti", pShipped.kind === "DONE" && pShipped.text === "Üretim bitti");
    // Çok İE'li: biri işi sürüyor, biri başlamadı → ikisi satır, bitmiş İE satır değil.
    const oMix = await mkOrder("APPROVED", 300, 0);
    await prisma.workOrderToOrderLine.create({ data: { workOrderId: woMulti.id, orderLineId: oMix.lineId } });
    await prisma.workOrderToOrderLine.create({ data: { workOrderId: woReady.id, orderLineId: oMix.lineId } });
    await mkWo("PLANNED", [oMix.lineId]);
    const pMix = await prog(oMix);
    check(
      "§8 karışık: süren İE + başlanmamış İE satır, bitmiş İE yok",
      pMix.kind === "RUNNING" && pMix.workOrders.length === 2 && pMix.workOrders[1]?.lines[0]?.text === "İşe başlanmadı" && pMix.workOrders[1].lastMovementText === null,
      JSON.stringify(pMix.workOrders.map((w) => w.lines.map((l) => l.text))),
    );

    // ── §7 dökme (liste + detay) ──────────────────────────────────────────
    const oDokme = await mkOrder("APPROVED", 500, 0);
    const woDokme = await mkWo("IN_PROGRESS", [oDokme.lineId]);
    for (let i = 0; i < 2; i++) await mkRoll("IN_PRODUCTION", { batchId: woDokme.batchId, stepId: woDokme.s1 });
    for (let i = 0; i < 3; i++) await mkRoll("IN_PRODUCTION", { batchId: woDokme.batchId, stepId: woDokme.s1, open: true });
    const subDk = await mkRoll("AT_SUBCONTRACTOR", { batchId: woDokme.batchId, stepId: woDokme.s2, open: true });
    await mkDispatch(woDokme, woDokme.s2, new Date(now.getTime() - 2 * DAY), [subDk]);
    const listDk = new Map((await list()).data.map((r) => [r.id, r]));
    const dkText = listDk.get(oDokme.id)?.nerede?.text;
    check("§7 liste: ACIK parçalar dökme", dkText === `${inSt.name}: 2 top · 3 dökme · +1 yerde daha`, dkText);
    const pDk = await prog(oDokme);
    const dkLines = pDk.workOrders[0]?.lines.map((l) => l.text) ?? [];
    check(
      "§7 detay: aşama + fason dökme",
      JSON.stringify(dkLines) === JSON.stringify([`${inSt.name}: 2 top · 3 dökme`, `Fasonda – ${dye.name} · 1 dökme · 2 gündür`]),
      JSON.stringify(dkLines),
    );

    // ── §6 sevke hazır kalite kuralı ──────────────────────────────────────
    const roles = await loadQualityRoles(prisma);
    const first = roles.find("FIRST");
    const second = roles.find("SECOND");
    const scrap = roles.find("SCRAP");
    if (!first || !second || !scrap) throw new Error("Fikstür eksik: kalite kataloğunda FIRST/SECOND/SCRAP rolü yok");
    const KEY = SETTING_KEYS.ORDER_READY_INCLUDES_SECOND_QUALITY;
    const prevSetting = await prisma.systemSetting.findUnique({ where: { key: KEY }, select: { value: true } });
    const setSecond = async (on: boolean | null) => {
      if (on === null) await prisma.systemSetting.deleteMany({ where: { key: KEY } });
      else await prisma.systemSetting.upsert({ where: { key: KEY }, update: { value: on }, create: { key: KEY, value: on } });
    };
    try {
      await setSecond(null); // kayıt yok = varsayılan
      const mkWh = async (b: string, o: Parameters<typeof mkRoll>[1] = {}, st: RS = "WAREHOUSE") => mkRoll(st, { batchId: b, ...o });
      // oQual: kalitesiz + 1. kalite + 2. kalite (FK) + 2. kalite (yalnız kod) + fire + A1_STOCK
      const oQual = await mkOrder("APPROVED", 900, 0);
      const woQual = await mkWo("COMPLETED", [oQual.lineId]);
      await mkWh(woQual.batchId);
      await mkWh(woQual.batchId, { gradeId: first.id, gradeCode: first.code });
      await mkWh(woQual.batchId, { gradeId: second.id, gradeCode: second.code });
      await mkWh(woQual.batchId, { gradeCode: second.code });
      await mkWh(woQual.batchId, { gradeId: scrap.id, gradeCode: scrap.code });
      await mkWh(woQual.batchId, {}, "A1_STOCK");
      // oA1: elde yalnız 2. kalite top.
      const oA1 = await mkOrder("APPROVED", 100, 0);
      const woA1 = await mkWo("COMPLETED", [oA1.lineId]);
      await mkWh(woA1.batchId, { gradeId: second.id, gradeCode: second.code });
      // oFire: elde yalnız fire kaliteli top.
      const oFire = await mkOrder("APPROVED", 100, 0);
      const woFire = await mkWo("COMPLETED", [oFire.lineId]);
      await mkWh(woFire.batchId, { gradeId: scrap.id, gradeCode: scrap.code });
      // Kapsama: genişliği 300 olan, İE'siz satır (Depo kovası en BİREBİR).
      const oCov = await mkOrder("APPROVED", 5000, 0, null, 300);

      const readyCount = async (): Promise<Map<string, number>> => {
        const rows = (await list()).data as unknown as NeredeLoadRow[];
        const ctx = await loadNeredeContext(rows);
        return new Map(rows.map((r) => [r.id, placesOf(rollsOfOrder(ctx, r.id)).filter((p) => p.kind === "READY").reduce((a, p) => a + p.rollCount, 0)]));
      };
      const tabEqualsCount = async (label: string) => {
        const counts = await readyCount();
        const tab = (await list({ "filter[nerede]": "SEVKE_HAZIR" })).data.map((r) => r.id).sort();
        const st = await stats({ "filter[nerede]": "SEVKE_HAZIR" });
        const openIds = new Set((await list({ "filter[nerede]": "BEKLEYEN" })).data.map((r) => r.id));
        const want = [...counts].filter(([id, c]) => c > 0 && openIds.has(id)).map(([id]) => id).sort();
        check(`§6 ${label}: "Sevke hazır" sekmesi = sayımı > 0 olan açık siparişler`, JSON.stringify(tab) === JSON.stringify(want) && st === want.length, `sekme=${tab.length} sayım=${want.length} stats=${st}`);
        return { counts, tab: new Set(tab) };
      };
      const covFree = async () => {
        const c = (await orderService.getCoverageForLines({ lineIds: [oCov.lineId] })).data as Array<{ freeWarehouse: unknown }>;
        const sp = (await orderService.getSpecAvailability({ itemId: item.id, colorId: null, width: 300 })).data as { freeWarehouse: number };
        return { cov: Number(String(c[0]?.freeWarehouse)), spec: sp.freeWarehouse };
      };

      // Ayar KAPALI (kayıt yok): yalnız kalitesiz + 1. kalite.
      const off = await tabEqualsCount("ayar kapalı");
      check("§6 kapalı: kalitesiz + 1. kalite sayılır, 2. kalite (FK · kod) / A1_STOCK / fire sayılmaz", off.counts.get(oQual.id) === 2, String(off.counts.get(oQual.id)));
      const lq = new Map((await list()).data.map((r) => [r.id, r]));
      check("§6 kapalı: liste cümlesi 2 top", lq.get(oQual.id)?.nerede?.text === "Sevke hazır · 2 top", lq.get(oQual.id)?.nerede?.text);
      check("§6 kapalı: yalnız 2. kalitesi olan sipariş sekmede yok ve 'Sevke hazır' demez", !off.tab.has(oA1.id) && lq.get(oA1.id)?.nerede?.kind !== "READY", lq.get(oA1.id)?.nerede?.text);
      check("§6 fire hiç sayılmaz (kapalı)", !off.tab.has(oFire.id) && lq.get(oFire.id)?.nerede?.kind !== "READY", lq.get(oFire.id)?.nerede?.text);
      // §9 sayılmayan top depoda duruyor → liste "Üretim bitti" (yan kartla aynı), "Üretilen toplar gönderildi" DEĞİL.
      check("§9 liste: yalnız 2. kalitesi depoda → Üretim bitti", lq.get(oA1.id)?.nerede?.kind === "PRODUCTION_DONE" && lq.get(oA1.id)?.nerede?.text === "Üretim bitti", lq.get(oA1.id)?.nerede?.text);
      check("§9 liste: yalnız fire depoda → Üretim bitti", lq.get(oFire.id)?.nerede?.text === "Üretim bitti", lq.get(oFire.id)?.nerede?.text);
      check("§9 liste: hiç top kalmadı → Üretilen toplar gönderildi korunur", lq.get(oShipped.id)?.nerede?.text === "Üretilen toplar gönderildi", lq.get(oShipped.id)?.nerede?.text);
      check("§9 liste: başka müşteriye gitti korunur", lq.get(oElse.id)?.nerede?.kind === "SHIPPED_ELSEWHERE", lq.get(oElse.id)?.nerede?.text);
      const pA1 = await prog(oA1);
      check("§9 yan kart = liste: Üretim bitti", pA1.kind === "DONE" && pA1.text === lq.get(oA1.id)?.nerede?.text, JSON.stringify(pA1));
      // Patron "Üretim": İE sürüyor (tamamlanmadı), yer yok, depoda yalnız fire kaliteli top → TAMAMLANDI; gönderilmiş → GONDERILDI.
      const oHeldIp = await mkOrder("APPROVED", 100, 0);
      const woHeldIp = await mkWo("IN_PROGRESS", [oHeldIp.lineId]);
      await mkWh(woHeldIp.batchId, { gradeId: scrap.id, gradeCode: scrap.code }); // fire: Kapsama Depo sayılarını (aşağıda) oynatmaz
      await mkRoll("SHIPPED", { batchId: woHeldIp.batchId, shipmentId: shOwn });
      const oGoneIp = await mkOrder("APPROVED", 100, 0);
      const woGoneIp = await mkWo("IN_PROGRESS", [oGoneIp.lineId]);
      await mkRoll("SHIPPED", { batchId: woGoneIp.batchId, shipmentId: shOwn });
      const uRows = (await list()).data as unknown as NeredeLoadRow[];
      const uCtx = await loadNeredeContext(uRows);
      const uretimOf = (o: { id: string }) => {
        const wos = uCtx.woIdsByOrder.get(o.id) ?? [];
        return deriveOrderUretim({
          woStatuses: ["IN_PROGRESS"],
          places: placesOf(rollsOfOrder(uCtx, o.id)),
          anyRoll: wos.some((w) => uCtx.woWithAnyRoll.has(w)),
          anyHeld: wos.some((w) => uCtx.woWithHeldRoll.has(w)),
        }).tur;
      };
      check("§9 patron Üretim: depoda sayılmayan top → TAMAMLANDI", uretimOf(oHeldIp) === "TAMAMLANDI", uretimOf(oHeldIp));
      check("§9 patron Üretim: hepsi gönderildi → GONDERILDI", uretimOf(oGoneIp) === "GONDERILDI", uretimOf(oGoneIp));
      const fOff = await covFree();
      // Bu müşterinin depo topları (sevksiz, çuvalsız, en 300): oReady 2 + oTie 1 + oQual 2 sayılır.
      check("§6 kapalı: Kapsama Depo yalnız 1. kalite + kalitesiz (500 m)", fOff.cov === 500 && fOff.spec === 500, JSON.stringify(fOff));

      // Ayar AÇIK: 2. kalite (FK + kod) + A1_STOCK da sayılır; fire yine sayılmaz.
      await setSecond(true);
      const on = await tabEqualsCount("ayar açık");
      check("§6 açık: 2. kalite (FK · kod) + A1_STOCK sayılır, fire sayılmaz", on.counts.get(oQual.id) === 5, String(on.counts.get(oQual.id)));
      check("§6 açık: yalnız 2. kalitesi olan sipariş sekmede", on.tab.has(oA1.id));
      check("§6 fire hiç sayılmaz (açık)", !on.tab.has(oFire.id) && (on.counts.get(oFire.id) ?? 0) === 0);
      const fOn = await covFree();
      // + oQual 2. kalite FK + kod + A1_STOCK (3) + oA1 (1) = +400 m; fire hâlâ dışarıda.
      check("§6 açık: Kapsama Depo 2. kalite dahil, fire hariç (900 m)", fOn.cov === 900 && fOn.spec === 900, JSON.stringify(fOn));

      // Açık kayıt false = kapalı.
      await setSecond(false);
      const offAgain = await readyCount();
      check("§6 kayıt false = kapalı", offAgain.get(oQual.id) === 2);
    } finally {
      if (prevSetting) await prisma.systemSetting.upsert({ where: { key: KEY }, update: { value: prevSetting.value ?? false }, create: { key: KEY, value: prevSetting.value ?? false } });
      else await setSecond(null);
    }

    // ── §10 yan kart `ready`: listedeki "Sevke hazır N top"un karşılığı + depoda/çuvalda kırılımı ──
    const mkSack = async (customerId: string | null) => {
      const s = await prisma.sack.create({ data: { sackNo: `${P}-CV${ids.sacks.length}`.slice(-60), customerId }, select: { id: true } });
      ids.sacks.push(s.id);
      return s.id;
    };
    const sackFree = await mkSack(null);
    const sackOwn = await mkSack(customer.id);
    const sackOther = await mkSack(other.id);
    const oSack = await mkOrder("APPROVED", 1000, 0);
    const woSack = await mkWo("IN_PROGRESS", [oSack.lineId]);
    await mkRoll("WAREHOUSE", { batchId: woSack.batchId });
    await mkRoll("WAREHOUSE", { batchId: woSack.batchId, open: true, qty: 50 });
    await mkRoll("WAREHOUSE", { batchId: woSack.batchId, sackId: sackFree });
    await mkRoll("WAREHOUSE", { batchId: woSack.batchId, sackId: sackFree });
    await mkRoll("WAREHOUSE", { batchId: woSack.batchId, sackId: sackOwn });
    await mkRoll("WAREHOUSE", { batchId: woSack.batchId, sackId: sackOther });
    await mkRoll("IN_PRODUCTION", { batchId: woSack.batchId, stepId: woSack.s1 }); // hazır değil
    await mkRoll("WAREHOUSE", { batchId: woSack.batchId, sackId: sackFree, gradeId: scrap.id, gradeCode: scrap.code }); // fire: sayılmaz
    type Ready = { rollCount: number; openCount: number; qty: number; text: string; parts: Array<{ kind: string; rollCount: number; text: string }>; sacks: Array<{ sackNo: string; rollCount: number; otherCustomer: boolean }> } | null;
    const readyOf = async (o: { id: string }) => ((await orderService.getNerede(o.id)).data as { ready: Ready }).ready;
    const rs = await readyOf(oSack);
    const listS = new Map((await list()).data.map((r) => [r.id, r]));
    const listText = listS.get(oSack.id)?.nerede?.text;
    check("§10 liste: Sevke hazır · 5 top · 1 dökme (+1 yer)", listText === "Sevke hazır · 5 top · 1 dökme · +1 yerde daha", listText);
    const sRows = (await list()).data as unknown as NeredeLoadRow[];
    const sCtx = await loadNeredeContext(sRows);
    const listCount = placesOf(rollsOfOrder(sCtx, oSack.id)).filter((p) => p.kind === "READY").reduce((a, p) => a + p.rollCount, 0);
    check("§10 kart sayısı = liste sayısı (6)", rs?.rollCount === listCount && listCount === 6, `${rs?.rollCount} / ${listCount}`);
    check("§10 kart cümlesi: parça + metre", rs?.text === "Sevke hazır: 5 top · 1 dökme · 550 m" && rs.qty === 550 && rs.openCount === 1, rs?.text);
    check(
      "§10 kırılım: 2 depoda · 3 çuvalda · 1 başka müşterinin çuvalında",
      JSON.stringify(rs?.parts.map((p) => p.text)) === JSON.stringify(["2 depoda", "3 çuvalda", "1 başka müşterinin çuvalında"]),
      JSON.stringify(rs?.parts),
    );
    check("§10 kırılım toplamı = sevke hazır", (rs?.parts ?? []).reduce((a, p) => a + p.rollCount, 0) === rs?.rollCount);
    check(
      "§10 çuvallar: 3 çuval, fire sayılmaz, başka müşteri işaretli",
      rs?.sacks.length === 3 && rs.sacks.reduce((a, s) => a + s.rollCount, 0) === 4 && rs.sacks.filter((s) => s.otherCustomer).length === 1 &&
        rs.sacks.find((s) => s.otherCustomer)?.rollCount === 1,
      JSON.stringify(rs?.sacks),
    );
    check("§10 hazır topu olmayan sipariş: ready null", (await readyOf(oPlanned)) === null && (await readyOf(oMulti)) === null);
    check("§10 yalnız depoda hazır: tek parça", JSON.stringify((await readyOf(oReady))?.parts.map((p) => p.text)) === JSON.stringify(["2 depoda"]));
    const pS = await prog(oSack);
    check("§10 progress değişmedi: yalnız süren iş satırı", pS.kind === "RUNNING" && pS.workOrders[0]?.lines.length === 1 && pS.workOrders[0].lines[0]?.kind === "STEP", JSON.stringify(pS.workOrders));
  } finally {
    await prisma.subcontractorDispatchItem.deleteMany({ where: { dispatchId: { in: ids.dispatches } } });
    await prisma.subcontractorDispatch.deleteMany({ where: { id: { in: ids.dispatches } } });
    await prisma.systemLog.deleteMany({ where: { recordId: { in: [...ids.wos, ...ids.rolls] } } }).catch(() => {});
    await prisma.rollMovement.deleteMany({ where: { rollId: { in: ids.rolls } } }).catch(() => {});
    await prisma.roll.deleteMany({ where: { id: { in: ids.rolls } } });
    await prisma.sack.deleteMany({ where: { id: { in: ids.sacks } } });
    await prisma.shipment.deleteMany({ where: { id: { in: ids.shipments } } });
    await prisma.batch.deleteMany({ where: { id: { in: ids.batches } } });
    await prisma.workOrderToOrderLine.deleteMany({ where: { workOrderId: { in: ids.wos } } });
    await prisma.travelerCard.deleteMany({ where: { workOrderId: { in: ids.wos } } });
    await prisma.workOrderStep.deleteMany({ where: { workOrderId: { in: ids.wos } } });
    await prisma.workOrder.deleteMany({ where: { id: { in: ids.wos } } });
    await prisma.station.deleteMany({ where: { id: { in: ids.stations } } });
    await prisma.orderLine.deleteMany({ where: { orderId: { in: ids.orders } } });
    await prisma.order.deleteMany({ where: { id: { in: ids.orders } } });
    await prisma.item.deleteMany({ where: { id: { in: ids.items } } });
    await prisma.customer.deleteMany({ where: { id: { in: ids.customers } } });
  }

  console.log(`\n=== Sonuç: ${pass} geçti, ${fail} başarısız ===`);
  process.exit(fail > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error("Beklenmeyen hata:", err);
  process.exit(1);
});
