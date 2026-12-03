// =============================================================================
// BEKÇİ — İŞ EMRİ "ÇIKAN TOPLAR" (donmuş çıkış kaydı + canlı "şu an", 2026-12-03)
// Çalıştır: npx tsx scripts/run-all-tests.ts test_wo_cikan_toplar
// =============================================================================
// Kurulum GERÇEK yollardan: Tambur finalize (çocuklar + stok defteri girişi) →
// hızlı sevk / sevki geri al / yeniden sevk → depo kesimi → kapanış künyesi →
// elle düzeltme (metre + kalite) → iptal.
//
//   §1  ayar KAPALI: varsayılan kapsam yalnız 1. kalite; A1 ve fire sayıya girmez;
//       özet şeridi listeyle aynı where (parti alt toplamları), faceted seçenekler
//   §2  ayar AÇIK: varsayılan 1. + 2. kalite (sayı da ikisini sayar); detay başlığı
//       (`producedRolls.headline`) aynı kapsamda
//   §3  süzme/arama/sıralama/sayfalama sunucuda; "şu an" süzgeci ↔ satır anahtarı İKİZ
//   §4  ⭐ sevk → geri al → yeniden sevk: "Sevk edildi · <yeni SVK>", eski olay takılı
//       kalmaz; parti şeridi Konum sütunu "—" değil (kök neden)
//   §5  depo kesimi: "Kesildi → 2 top (barkodlar)"; çıkış metresi değişmez; ÇOK SEVİYELİ
//       kesim alt satırları soy bağıyla (kesilen çocuk da "Kesildi → N top"), çift sayım yok,
//       çocuk barkoduyla arama ana satırı bulur
//   §6  kapanış künyesi: liste toplamı = künye başlığı (aynı kalite kapsamı)
//   §7  düzeltmeden sonra çıkış metresi/kalitesi DONMUŞ, "şu an" değişikliği söyler
//       (kalite · en "En: 330 → 320" künyeden · metre)
//   §8  stoktan düşürülen top: "Stoktan düşüldü · tarih · gerekçe"
//   §9  çuval (Roll.sackId): "Çuvalda · CV · müşteri" / müşterisiz; torunların kendi şu an'ı
//   §0b ⭐ Tambur çıkışı `Roll.exitQualityGrade`/`exitWidth` kolonlarını doğuşta yazar
//   §10 ⭐ AÇIK iş emri (künye yok): kalite/en düzeltmesi kolona dokunmaz → "Kalite: 1.K → A1"
//       + "En: 330 → 320" (kaynak CIKIS); son adım finalize (`finalizeRollsAtLastStep`) de yazar
//   §11 ⭐ doldurma betiği çekirdeği: dry-run yazmaz · --apply yalnız boşları doldurur (künye →
//       bugünkü değer) · ikinci koşu 0
//
// NEGATİF SONDA (elle, 2026-12-03): `output-roll-exit.helper.ts` `resolveExit`te metre
// kaynağı `led?.qty` yerine `r.initialQty` yapıldı → §7a + §7b kırmızı (çıkış metresi 110'a
// kaydı); getBranches'ta `nowShortLabel` yerine eski `WAREHOUSE ? "Depo" : "—"` eşlemesi
// geri kondu → §4b + §4h kırmızı. Çuval cümlesi "Depoda"ya döndürülünce §4e/§9a, soy
// derinliği 1'e indirilince §5d/§9b, künye eni yok sayılınca §7b/§7d kırmızı. Hepsi md5
// ile geri alındı, bekçi yeşil.
// İŞ 3 SONDALARI (2026-12-03): `exitQualityCodeOf` donmuş kolonu yok sayınca §6@/§7a/§10b,
// Tambur `finalize` çocuğuna `frozenExitData` yazılmayınca §0b/§6@/§7a/§10a/§10b/§10c
// kırmızı. İkisi de md5 ile geri alındı, bekçi yeşil.
// =============================================================================
import crypto from "node:crypto";
import { RollStatus, StepStatus } from "@prisma/client";
import prisma, { pool } from "../src/lib/prisma";
import { TamburService } from "../src/services/tambur.service";
import { InventoryService } from "../src/services/inventory.service";
import { WorkOrderService } from "../src/services/workorder.service";
import { shippingService } from "../src/services/shipping.service";
import { workOrderOutputRollsService, type OutputRollsQuery, type OutputRollsResult } from "../src/services/workorder-output-rolls.service";
import { completeWorkOrderIfStepsDone } from "../src/services/helpers/roll-step.helper";
import { finalizeRollsAtLastStep } from "../src/services/helpers/roll-finalize.helper";
import type { ExitQualitySource } from "../src/services/helpers/output-roll-exit.helper";
import { runExitBackfill } from "./lib/roll-exit-backfill";
import { SETTING_KEYS } from "../src/services/system-setting.service";
import { roleGrade } from "./fixture-quality-grade";
import { ensureTestAdmin } from "./fixture-test-user";

let pass = 0;
let fail = 0;
function check(label: string, ok: boolean, detail = ""): void {
  if (ok) { pass++; console.log(`✅ ${label}${detail ? ` — ${detail}` : ""}`); }
  else { fail++; console.error(`❌ ${label}${detail ? ` — ${detail}` : ""}`); }
}

const TAG = `TEST-CKT-${Date.now()}`;
const tambur = new TamburService();
const inventory = new InventoryService();
const wos = new WorkOrderService();
const KEY = SETTING_KEYS.ORDER_READY_INCLUDES_SECOND_QUALITY;

const rollIds: string[] = [];
const shipmentIds: string[] = [];
let woId = "";
let stepId = "";
let wo2Id = "";
let step2Id = "";
let itemId = "";
let customerId = "";
let prevSetting: { value: unknown } | null = null;
// Katalog kodu OLMAYAN sabitler — tek yerde adlandırılır (test_quality_code_literal):
// kalite KAYNAĞI (`ExitQualitySource`, kapalı küme) · sunucunun 1. kalite ekran etiketi
// (`qualityLabelOf`, rolden türer) · doldurma betiğinin dokunmaması gereken BİLEREK
// katalog dışı işaret (ölçümün kendisi).
const SRC_CIKIS: ExitQualitySource = "CIKIS";
const ILK_KALITE_ETIKETI = "1.K";
const KORU_ISARETI = "ZZ-KORU";

const list = async (q: OutputRollsQuery = {}, wo = woId): Promise<OutputRollsResult> => (await workOrderOutputRollsService.list(wo, q)).data;
const ALL_Q: OutputRollsQuery["quality"] = ["FIRST", "SECOND", "SCRAP", "OTHER"];
const setSecond = async (on: boolean | null): Promise<void> => {
  if (on === null) await prisma.systemSetting.deleteMany({ where: { key: KEY } });
  else await prisma.systemSetting.upsert({ where: { key: KEY }, update: { value: on }, create: { key: KEY, value: on } });
};
const itemOf = async (id: string, q: OutputRollsQuery = { quality: ALL_Q }) => (await list({ ...q, pageSize: 200 })).items.find((i) => i.id === id);
const laneLabel = async (id: string): Promise<string | undefined> => {
  const d = (await wos.getBranches(woId)).data as { batches: { rolls: { id: string; positionLabel: string }[] }[] };
  return d.batches.flatMap((b) => b.rolls).find((r) => r.id === id)?.positionLabel;
};

async function parentRoll(batchId: string, qty: number, warehouseId: string, width: number | null = null, step = stepId): Promise<string> {
  const p = await prisma.roll.create({
    data: {
      barcode: `${TAG}-P${rollIds.length}`, itemId, initialQty: qty, currentQty: qty, batchId, width,
      status: RollStatus.IN_PRODUCTION, currentStepId: step, warehouseId, entrySource: "SUPPLIER_RECEIPT",
    },
    select: { id: true },
  });
  rollIds.push(p.id);
  await prisma.rollMovement.create({ data: { rollId: p.id, workOrderStepId: step, qtyIn: qty } });
  return p.id;
}

async function finalize(parentId: string, cuts: { length: number; qualityGrade: string }[]): Promise<{ id: string; barcode: string | null }[]> {
  const res = await tambur.finalize({ rollId: parentId, decisions: [], cuts: cuts.map((c) => ({ ...c, relatedErrorIds: [] })), confirmMismatch: true });
  const kids = (res.data?.splitRolls ?? []).map((c) => ({ id: c.id, barcode: c.barcode }));
  kids.forEach((k) => rollIds.push(k.id));
  return kids;
}

async function shipQuick(id: string): Promise<{ id: string; shipmentNo: string }> {
  const r = await shippingService.createShipmentFromRolls({ rollIds: [id], customerId, clientToken: crypto.randomUUID() });
  const d = r.data as { id: string; shipmentNo: string; dispatched: boolean };
  shipmentIds.push(d.id);
  if (!d.dispatched) await shippingService.dispatchShipment(d.id, { plateNumber: "34TST01", driverName: "TEST" });
  return d;
}

async function main(): Promise<void> {
  console.log("\n=== İş emri Çıkan Toplar ===\n");
  const admin = await ensureTestAdmin();
  const warehouse = await prisma.warehouse.findFirst({ where: { isDefault: true }, select: { id: true } });
  const station = await prisma.station.findUnique({ where: { code: "TAMBUR_1" }, select: { id: true } });
  if (!warehouse || !station) throw new Error("Fikstür eksik: varsayılan depo / TAMBUR_1");
  const [g1, g2, gF] = [await roleGrade("FIRST"), await roleGrade("SECOND"), await roleGrade("SCRAP")];
  prevSetting = await prisma.systemSetting.findUnique({ where: { key: KEY }, select: { value: true } });
  await setSecond(null);

  itemId = (await prisma.item.create({ data: { code: TAG, name: `${TAG} kumaş`, itemType: "FABRIC", unit: "MT" }, select: { id: true } })).id;
  customerId = (await prisma.customer.create({ data: { code: TAG, name: `${TAG} Müşteri` }, select: { id: true } })).id;
  woId = (await prisma.workOrder.create({ data: { workOrderNumber: `${TAG}-WO`, status: "IN_PROGRESS", targetItemId: itemId }, select: { id: true } })).id;
  stepId = (await prisma.workOrderStep.create({ data: { workOrderId: woId, stationId: station.id, stepSequence: 1, status: "ACTIVE" }, select: { id: true } })).id;
  const b1 = (await prisma.batch.create({ data: { workOrderId: woId, batchNumber: `${TAG}-B1` }, select: { id: true } })).id;
  const b2 = (await prisma.batch.create({ data: { workOrderId: woId, batchNumber: `${TAG}-B2` }, select: { id: true } })).id;

  // P3 üretimde bekler: iş emri §6ya kadar AÇIK kalsın (son top bitince otomatik kapanış + künye).
  const p3 = await parentRoll(b2, 50, warehouse.id);
  const [c1, c2, c3, c4] = await finalize(await parentRoll(b1, 300, warehouse.id), [
    { length: 100, qualityGrade: g1.code }, { length: 80, qualityGrade: g2.code },
    { length: 40, qualityGrade: gF.code }, { length: 80, qualityGrade: g1.code },
  ]);
  // d1 en 330 cm ile doğar (çocuk parent enini devralır) — §7 en değişikliği için.
  const [d1] = await finalize(await parentRoll(b2, 120, warehouse.id, 330), [{ length: 120, qualityGrade: g1.code }]);
  check("§0 kurulum: 5 çıkan top doğdu", !!(c1 && c2 && c3 && c4 && d1));
  {
    const born = await prisma.roll.findMany({ where: { id: { in: [c1!.id, c3!.id, d1!.id] } }, select: { id: true, exitQualityGrade: true, exitWidth: true } });
    const by = new Map(born.map((r) => [r.id, r]));
    check("§0b ⭐ Tambur çıkışı donmuş kolonları yazar (kalite kodu + en)",
      by.get(c1!.id)?.exitQualityGrade === g1.code && by.get(c3!.id)?.exitQualityGrade === gF.code
        && by.get(d1!.id)?.exitQualityGrade === g1.code && Number(by.get(d1!.id)?.exitWidth) === 330,
      JSON.stringify(born));
  }

  // §1 ayar kapalı
  const l1 = await list();
  check("§1a varsayılan kapsam yalnız 1. kalite (3 top · 300 m) — A1 ve fire sayılmaz",
    l1.total === 3 && l1.summary.exitMeters === 300 && !l1.items.some((i) => i.id === c2!.id || i.id === c3!.id),
    `${l1.total} top · ${l1.summary.exitMeters} m`);
  check("§1b applied: varsayılan FIRST, ayar kapalı", JSON.stringify(l1.applied.quality) === '["FIRST"]' && !l1.applied.includeSecond);
  const bb = new Map(l1.summary.byBatch.map((g) => [g.batchId, g]));
  check("§1c parti alt toplamları (B1 2 top 180 m · B2 1 top 120 m)", bb.get(b1)?.count === 2 && bb.get(b1)?.exitMeters === 180 && bb.get(b2)?.exitMeters === 120);
  const qopt = new Map(l1.options.quality.map((o) => [o.key, o.count]));
  check("§1d kalite seçenek sayıları faceted (1.K 3 · 2.K 1 · fire 1)", qopt.get("FIRST") === 3 && qopt.get("SECOND") === 1 && qopt.get("SCRAP") === 1);
  check("§1e çıkış metresi stok defterinden (kaynak DEFTER), fire çocuğu defter dışı → TOP",
    l1.items.every((i) => i.exitSource.qty === "DEFTER") && (await itemOf(c3!.id))?.exitSource.qty === "TOP");
  const h1 = ((await wos.findById(woId)).data as unknown as { producedRolls: { headline?: { count: number; meters: number } } }).producedRolls.headline;
  check("§1f detay başlığı aynı kapsamda (3 top · 300 m)", h1?.count === 3 && h1?.meters === 300, JSON.stringify(h1));

  // §2 ayar açık
  await setSecond(true);
  const l2 = await list();
  const h2 = ((await wos.findById(woId)).data as unknown as { producedRolls: { headline?: { count: number; meters: number } } }).producedRolls.headline;
  check("§2a ayar AÇIK: varsayılan 1.+2. kalite (4 top · 380 m), fire yine dışarıda", l2.total === 4 && l2.summary.exitMeters === 380 && !l2.items.some((i) => i.id === c3!.id));
  check("§2b detay başlığı da 2. kaliteyi sayar", h2?.count === 4 && h2?.meters === 380, JSON.stringify(h2));
  await setSecond(null);

  // §3 süzme · arama · sıralama · sayfalama
  const fire = await list({ quality: ["SCRAP"] });
  check("§3a fire seçilince görünür, şu an 'Fire'", fire.total === 1 && fire.items[0]?.now.label === "Fire", fire.items[0]?.now.label);
  check("§3b barkod araması sunucuda", (await list({ search: c4!.barcode ?? "" })).items.map((i) => i.id).join() === c4!.id);
  const onlyB2 = await list({ batchIds: [b2] });
  check("§3c parti süzgeci + özet aynı where", onlyB2.total === 1 && onlyB2.summary.exitMeters === 120 && onlyB2.items[0]?.id === d1!.id);
  const desc = await list({ sortBy: "exitQty", sortOrder: "desc" });
  check("§3d sıralama sunucuda (metre azalan: 120 önce)", desc.items[0]?.exitQtyM === 120);
  const p1 = await list({ pageSize: 2 });
  const p2 = await list({ pageSize: 2, cursor: p1.nextCursor ?? undefined });
  check("§3e sayfalama: 2 + 1, özet sayfadan bağımsız",
    p1.items.length === 2 && p1.nextCursor === "2" && p2.items.length === 1 && p2.nextCursor === null && p2.summary.count === 3);

  // §4 sevk → geri al → yeniden sevk
  const s1 = await shipQuick(c1!.id);
  check("§4a sevk: 'Sevk edildi · SVK'", (await itemOf(c1!.id))?.now.label === `Sevk edildi · ${s1.shipmentNo}`, (await itemOf(c1!.id))?.now.label);
  check("§4b ⭐ parti şeridi Konum 'Sevk edildi' (eskiden '—')", (await laneLabel(c1!.id)) === "Sevk edildi", await laneLabel(c1!.id));
  await shippingService.undoDispatch(s1.id, "TEST geri al", admin.id);
  check("§4c geri al: 'Sevkiyatta · SVK'", (await itemOf(c1!.id))?.now.label === `Sevkiyatta · ${s1.shipmentNo}`, (await itemOf(c1!.id))?.now.label);
  await shippingService.dispatchShipment(s1.id, { plateNumber: "34TST01", driverName: "TEST" }, admin.id);
  check("§4d yeniden sevk: yine 'Sevk edildi · SVK'", (await itemOf(c1!.id))?.now.label === `Sevk edildi · ${s1.shipmentNo}`);
  await shippingService.undoDispatch(s1.id, "TEST geri al kapat", admin.id, { releaseSacks: true });
  const afterCancel = await itemOf(c1!.id);
  // Storno (`releaseSacks`) çuvalı havuza geri koyar: top çuvalıyla depoda — "Çuvalda · CV · müşteri".
  check("§4e sevkiyat iptal edildi: depoda, çuvalıyla (iptal izi takılı değil)",
    /^Çuvalda · \S+ · /.test(afterCancel?.now.label ?? "") && afterCancel?.now.key === "DEPODA" && !/iptal/i.test(afterCancel.now.details.join(" ")),
    afterCancel?.now.label);
  check("§4f şerit Konum 'Depo'", (await laneLabel(c1!.id)) === "Depo", await laneLabel(c1!.id));
  const sack = await prisma.roll.findUniqueOrThrow({ where: { id: c1!.id }, select: { sackId: true } });
  const created = await shippingService.createShipment({ sackIds: [sack.sackId!], customerId, clientToken: crypto.randomUUID() });
  const s2 = created.data as { id: string; shipmentNo: string; dispatched: boolean };
  shipmentIds.push(s2.id);
  if (!s2.dispatched) await shippingService.dispatchShipment(s2.id, { plateNumber: "34TST02", driverName: "TEST" }, admin.id);
  const reShipped = await itemOf(c1!.id);
  check("§4g ⭐ tekrar sevk: 'Sevk edildi · <yeni SVK>', eski SVK ve 'iptal' yok",
    reShipped?.now.label === `Sevk edildi · ${s2.shipmentNo}` && s2.shipmentNo !== s1.shipmentNo && !/iptal/i.test(reShipped?.now.details.join(" ") ?? ""),
    reShipped?.now.label);
  check("§4h şerit Konum yine 'Sevk edildi'", (await laneLabel(c1!.id)) === "Sevk edildi");

  // §5 depo kesimi
  const k1 = await tambur.cutWarehouseRoll(c4!.id, { cutLength: 30 }, admin.id);
  const k2 = await tambur.cutWarehouseRoll(c4!.id, { cutLength: 50 }, admin.id);
  const kids = [k1.data.childRoll, k2.data.childRoll] as { id: string; barcode: string | null }[];
  kids.forEach((k) => rollIds.push(k.id));
  const cut = await itemOf(c4!.id);
  check("§5a 'Kesildi → 2 top' + çocuk barkodları", cut?.now.label === `Kesildi → 2 top (${kids.map((k) => k.barcode).join(", ")})`, cut?.now.label);
  check("§5b çıkış metresi kesimden etkilenmez (80 m), çocuklar listeye girmez", cut?.exitQtyM === 80 && (await list()).total === 3);
  // §5c–f çok seviyeli kesim: 50 m'lik çocuk yine kesilir (20 + 30)
  const g1c = await tambur.cutWarehouseRoll(kids[1]!.id, { cutLength: 20 }, admin.id);
  const g2c = await tambur.cutWarehouseRoll(kids[1]!.id, { cutLength: 30 }, admin.id);
  const grand = [g1c.data.childRoll, g2c.data.childRoll] as { id: string; barcode: string | null }[];
  grand.forEach((k) => rollIds.push(k.id));
  const cut2 = await itemOf(c4!.id);
  const sub = cut2?.cutChildren ?? [];
  check("§5c ⭐ alt satırlar soy bağıyla: 2 çocuk (30 · 50 m), ilki 'Depoda'",
    sub.map((s) => s.id).join() === kids.map((k) => k.id).join() && sub[0]?.qtyM === 30 && sub[1]?.qtyM === 50 && sub[0]?.now.label === "Depoda",
    JSON.stringify(sub.map((s) => [s.qtyM, s.now.label])));
  check("§5d ⭐ kesilen çocuk da 'Kesildi → 2 top (torunlar)' der ve açılır (2. seviye)",
    sub[1]?.now.label === `Kesildi → 2 top (${grand.map((k) => k.barcode).join(", ")})` && sub[1]?.children.map((c) => c.qtyM).join() === "20,30",
    sub[1]?.now.label);
  const l5 = await list();
  check("§5e ⭐ çift sayım yok: kesim sonrası liste yine 3 top · 300 m (çocuk/torun başlığa eklenmez)", l5.total === 3 && l5.summary.exitMeters === 300, `${l5.total} · ${l5.summary.exitMeters}`);
  check("§5f çocuk barkoduyla arama ana satırı bulur", (await list({ search: kids[0]!.barcode ?? "" })).items.map((i) => i.id).join() === c4!.id);

  // §6 kapanış künyesi ↔ liste
  check("§6@ kapanış öncesi kalite kaynağı CIKIS (Tambur doğuşta dondurdu — künye beklenmez)", (await list()).items.every((i) => i.exitSource.quality === SRC_CIKIS));
  const [e1] = await finalize(p3, [{ length: 50, qualityGrade: g1.code }]);
  await prisma.workOrderStep.updateMany({ where: { workOrderId: woId }, data: { status: StepStatus.COMPLETED } });
  await prisma.$transaction((tx) => completeWorkOrderIfStepsDone(tx, woId, { trigger: "TAMBUR_FINALIZE", userId: admin.id }));
  const det = (await wos.findById(woId)).data as unknown as { closeSnapshot: { headline?: { count: number; meters: number } } | null };
  const l6 = await list();
  check("§6 ⭐ liste toplamı = künye başlığı (aynı kalite kapsamı)",
    !!det.closeSnapshot?.headline && det.closeSnapshot.headline.count === l6.summary.count && det.closeSnapshot.headline.meters === l6.summary.exitMeters,
    `künye ${JSON.stringify(det.closeSnapshot?.headline)} · liste ${l6.summary.count}/${l6.summary.exitMeters}`);

  // §7 düzeltme sonrası donmuş çıkış
  await inventory.applyManualProperties(d1!.id, { colorId: null, currentQty: 110, qualityGrade: g2.code, width: 320, reason: "TEST ölçüm + kalite + en" }, admin.id);
  const fixed = await itemOf(d1!.id);
  check("§7a çıkış metresi DONMUŞ (120), kalite çıkış kolonundan DONMUŞ (1.K)", fixed?.exitQtyM === 120 && fixed?.exitQualityLabel === ILK_KALITE_ETIKETI && fixed.exitSource.quality === SRC_CIKIS, JSON.stringify(fixed && { m: fixed.exitQtyM, q: fixed.exitQualityLabel }));
  check("§7b şu an değişikliği söyler: kalite + en + metre, '+2 değişiklik'",
    fixed?.now.label === `Kalite: 1.K → ${g2.code}` && fixed.now.more === 2 && fixed.now.details.includes("Metre: 110 m (çıkışta 120 m)"),
    JSON.stringify(fixed?.now));
  check("§7d ⭐ en değişikliği künyedeki donmuş enden: 'En: 330 → 320'", fixed?.now.details.includes("En: 330 → 320") === true, JSON.stringify(fixed?.now.details));
  check("§7c varsayılan (1. kalite) liste düzeltilen topu çıkış kalitesiyle tutar", (await list()).items.some((i) => i.id === d1!.id));

  // §8 stoktan düşme
  await inventory.softDelete(c2!.id, admin.id, { confirmActive: true, confirmLabelPrinted: true, reason: "TEST mükerrer" });
  const gone = await itemOf(c2!.id);
  check("§8 'Stoktan düşüldü · tarih · gerekçe'", /^Stoktan düşüldü · \d{2}\.\d{2}\.\d{4} · TEST mükerrer$/.test(gone?.now.label ?? ""), gone?.now.label);

  // §9 çuval (aktif üyelik = Roll.sackId) — müşterili çuval, müşterisiz çuval, alt satırda sevk
  await shippingService.openSack({ customerId, clientToken: crypto.randomUUID() }, admin.id);
  const custSack = await prisma.sack.findFirstOrThrow({ where: { customerId, shipmentId: null }, orderBy: { createdAt: "desc" }, select: { id: true, sackNo: true } });
  await shippingService.scanIntoSack({ sackId: custSack.id, barcode: e1!.barcode! }, admin.id);
  const inSack = await itemOf(e1!.id);
  check("§9a ⭐ depodaki top çuvalda: 'Çuvalda · <çuval no> · <müşteri>'", inSack?.now.label === `Çuvalda · ${custSack.sackNo} · ${TAG} Müşteri` && inSack.now.key === "DEPODA", inSack?.now.label);
  const plain = (await shippingService.openSack({ clientToken: crypto.randomUUID() }, admin.id)).data as { id: string; sackNo: string };
  await shippingService.scanIntoSack({ sackId: plain.id, barcode: grand[0]!.barcode! }, admin.id);
  const gShip = await shipQuick(grand[1]!.id);
  const deep = (await itemOf(c4!.id))?.cutChildren[1]?.children ?? [];
  check("§9b ⭐ torunların kendi 'şu an'ı: biri müşterisiz çuvalda, biri sevk edildi",
    deep[0]?.now.label === `Çuvalda · ${plain.sackNo}` && deep[1]?.now.label === `Sevk edildi · ${gShip.shipmentNo}`,
    JSON.stringify(deep.map((d) => d.now.label)));
  const l9 = await list();
  check("§9c sevk/çuval alt satırları başlığı değiştirmez", l9.summary.count === l6.summary.count && l9.summary.exitMeters === l6.summary.exitMeters, `${l9.summary.count}/${l9.summary.exitMeters}`);

  // §3f (en sonda — bütün durumlar oluştu) şu an süzgeci ↔ satır anahtarı ikizi
  const all = await list({ quality: ALL_Q, pageSize: 200 });
  let twinOk = true;
  let sum = 0;
  for (const o of all.options.now) {
    const sub = await list({ quality: ALL_Q, now: [o.key], pageSize: 200 });
    sum += sub.total;
    if (sub.total !== o.count || sub.items.some((i) => i.now.key !== o.key)) twinOk = false;
  }
  check("§3f ⭐ 'şu an' süzgeci ↔ satır anahtarı ikiz, seçenek sayısı = süzülmüş toplam", twinOk && sum === all.total, `toplam ${all.total}, Σ ${sum}`);

  // §10 AÇIK iş emri (ikinci İE, künye YOK): kalite + en düzeltmesi çıkış kolonuna dokunmaz
  wo2Id = (await prisma.workOrder.create({ data: { workOrderNumber: `${TAG}-WO2`, status: "IN_PROGRESS", targetItemId: itemId }, select: { id: true } })).id;
  step2Id = (await prisma.workOrderStep.create({ data: { workOrderId: wo2Id, stationId: station.id, stepSequence: 1, status: "ACTIVE" }, select: { id: true } })).id;
  const b3 = (await prisma.batch.create({ data: { workOrderId: wo2Id, batchNumber: `${TAG}-B3` }, select: { id: true } })).id;
  await parentRoll(b3, 30, warehouse.id, null, step2Id); // İE açık kalsın (otomatik kapanış + künye olmasın)
  const [o1] = await finalize(await parentRoll(b3, 90, warehouse.id, 330, step2Id), [{ length: 90, qualityGrade: g1.code }]);
  await inventory.applyManualProperties(o1!.id, { colorId: null, qualityGrade: g2.code, width: 320, reason: "TEST açık İE kalite + en" }, admin.id);
  const col = await prisma.roll.findUniqueOrThrow({ where: { id: o1!.id }, select: { exitQualityGrade: true, exitWidth: true, qualityGrade: true, width: true } });
  check("§10a ⭐ kalite/en düzeltmesi çıkış kolonuna DOKUNMAZ (canlı kolon değişti)",
    col.exitQualityGrade === g1.code && Number(col.exitWidth) === 330 && col.qualityGrade === g2.code && Number(col.width) === 320, JSON.stringify(col));
  const snaps2 = await prisma.workOrderCloseSnapshot.count({ where: { workOrderId: wo2Id } });
  const o = (await list({ quality: ALL_Q, pageSize: 200 }, wo2Id)).items.find((i) => i.id === o1!.id);
  check("§10b ⭐ açık İE (künye yok): 'Kalite: 1.K → A1' + 'En: 330 → 320', kaynak CIKIS",
    snaps2 === 0 && o?.exitSource.quality === SRC_CIKIS && o.exitQualityLabel === ILK_KALITE_ETIKETI
      && o.now.label === `Kalite: 1.K → ${g2.code}` && o.now.details.includes("En: 330 → 320"),
    JSON.stringify(o && { src: o.exitSource, now: o.now }));
  check("§10c varsayılan (1. kalite) liste düzeltilen topu ÇIKIŞ kalitesiyle tutar", (await list({}, wo2Id)).items.some((i) => i.id === o1!.id));
  // Rotanın son adımı finalize (Kurşun/KK2 yolu): kalite + en o an donar.
  const k = await prisma.roll.create({
    data: {
      barcode: `${TAG}-K`, itemId, initialQty: 40, currentQty: 40, batchId: b3, width: 250, qualityGrade: g2.code,
      status: RollStatus.IN_PRODUCTION, currentStepId: step2Id, producedInStepId: step2Id, warehouseId: warehouse.id, entrySource: "SUPPLIER_RECEIPT",
    },
    select: { id: true },
  });
  rollIds.push(k.id);
  await prisma.$transaction((tx) => finalizeRollsAtLastStep(tx, [k.id], { workOrderStepId: step2Id }));
  const kc = await prisma.roll.findUniqueOrThrow({ where: { id: k.id }, select: { exitQualityGrade: true, exitWidth: true, status: true } });
  check("§10d son adım finalize çıkış kolonlarını yazar (A1 · 250)", kc.exitQualityGrade === g2.code && Number(kc.exitWidth) === 250, JSON.stringify(kc));

  // §11 doldurma betiği (`scripts/backfill_roll_exit_quality.ts` çekirdeği) — kapsam bu bekçinin topları
  const w1Ids = (await list({ quality: ALL_Q, pageSize: 200 })).items.map((i) => i.id);
  const scopeIds = [...w1Ids, o1!.id, k.id];
  // Kolon öncesi eski kayıt benzeri: hepsini boşalt, c1 DOLU kalsın (dokunulmamalı).
  await prisma.roll.updateMany({ where: { id: { in: scopeIds.filter((id) => id !== c1!.id) } }, data: { exitQualityGrade: null, exitWidth: null } });
  await prisma.roll.update({ where: { id: c1!.id }, data: { exitQualityGrade: KORU_ISARETI } });
  const empty = scopeIds.length - 1;
  const dry = await runExitBackfill(prisma, { apply: false, scopeIds });
  const nullAfterDry = await prisma.roll.count({ where: { id: { in: scopeIds }, exitQualityGrade: null } });
  check("§11a ⭐ dry-run HİÇBİR şey yazmaz (plan = boş kolon sayısı)", dry.planned === empty && dry.written === 0 && nullAfterDry === empty, `plan ${dry.planned} · boş ${nullAfterDry}/${empty}`);
  const app = await runExitBackfill(prisma, { apply: true, scopeIds, batchSize: 2 }); // küçük parti: keyset sırası sınanır
  const filled = new Map((await prisma.roll.findMany({ where: { id: { in: scopeIds } }, select: { id: true, exitQualityGrade: true, exitWidth: true } })).map((r) => [r.id, r]));
  check("§11b ⭐ --apply yalnız boşları doldurur, dolu kolon (c1) korunur", app.written === empty && filled.get(c1!.id)?.exitQualityGrade === KORU_ISARETI
    && [...filled.values()].every((r) => r.exitQualityGrade !== null), `yazılan ${app.written}/${empty}`);
  check("§11c kaynak: kapanmış İE topu künyeden (d1 1.K · 330 — düzeltme kapanıştan sonra), künyesiz top bugünkü değerden (o1 A1 · 320)",
    filled.get(d1!.id)?.exitQualityGrade === g1.code && Number(filled.get(d1!.id)?.exitWidth) === 330
      && filled.get(o1!.id)?.exitQualityGrade === g2.code && Number(filled.get(o1!.id)?.exitWidth) === 320
      && app.bySource.TOP === 2 && app.bySource.KUNYE === empty - 2,
    JSON.stringify(app.bySource));
  const again = await runExitBackfill(prisma, { apply: true, scopeIds });
  check("§11d ⭐ ikinci koşu 0 (idempotent)", again.planned === 0 && again.written === 0, JSON.stringify(again.bySource));
}

async function cleanup(): Promise<void> {
  try {
    await setSecond(prevSetting ? (prevSetting.value as boolean) : null);
    const steps = [stepId, step2Id].filter(Boolean);
    const extra = await prisma.roll.findMany({
      where: { OR: [{ producedInStepId: { in: steps } }, { parentRollId: { in: rollIds } }, { id: { in: rollIds } }] },
      select: { id: true },
    });
    const ids = [...new Set([...rollIds, ...extra.map((r) => r.id)])];
    const sacks = await prisma.roll.findMany({ where: { id: { in: ids }, sackId: { not: null } }, select: { sackId: true } });
    if (shipmentIds.length > 0) {
      await prisma.sackAllocation.deleteMany({ where: { sack: { shipmentId: { in: shipmentIds } } } });
      await prisma.shipmentOrder.deleteMany({ where: { shipmentId: { in: shipmentIds } } });
      await prisma.printedDocument.deleteMany({ where: { sourceId: { in: shipmentIds } } });
    }
    await prisma.roll.updateMany({ where: { id: { in: ids } }, data: { sackId: null, shipmentId: null, parentRollId: null } });
    await prisma.warehouseMovement.deleteMany({ where: { rollId: { in: ids } } });
    await prisma.rollVariance.deleteMany({ where: { rollId: { in: ids } } });
    await prisma.rollOperation.deleteMany({ where: { rollId: { in: ids } } });
    await prisma.rollMovement.deleteMany({ where: { rollId: { in: ids } } });
    await prisma.rollProperty.deleteMany({ where: { rollId: { in: ids } } });
    await prisma.systemLog.deleteMany({ where: { recordId: { in: [...ids, woId, wo2Id, ...shipmentIds].filter(Boolean) } } });
    await prisma.roll.deleteMany({ where: { id: { in: ids } } });
    if (shipmentIds.length > 0) await prisma.shipment.deleteMany({ where: { id: { in: shipmentIds } } });
    const sackIds = sacks.map((s) => s.sackId!).filter(Boolean);
    if (sackIds.length > 0) await prisma.sack.deleteMany({ where: { id: { in: sackIds } } });
    if (customerId) await prisma.sack.deleteMany({ where: { customerId } });
    if (woId) {
      await prisma.batch.deleteMany({ where: { workOrderId: woId } });
      await prisma.workOrderStep.deleteMany({ where: { workOrderId: woId } });
      await prisma.workOrder.deleteMany({ where: { id: woId } });
    }
    if (wo2Id) {
      await prisma.batch.deleteMany({ where: { workOrderId: wo2Id } });
      await prisma.workOrderStep.deleteMany({ where: { workOrderId: wo2Id } });
      await prisma.workOrder.deleteMany({ where: { id: wo2Id } });
    }
    if (customerId) await prisma.customer.deleteMany({ where: { id: customerId } });
    if (itemId) await prisma.item.deleteMany({ where: { id: itemId } });
    console.log("(test verisi temizlendi)");
  } catch (e) {
    console.error("cleanup hata:", e instanceof Error ? e.message : e);
    fail++;
  }
}

main()
  .catch((e) => { console.error("💥 ÇÖKTÜ:", e); fail++; })
  .finally(async () => {
    await cleanup();
    console.log(`\n=== Sonuç: ${pass} geçti, ${fail} başarısız ===`);
    await prisma.$disconnect();
    await pool.end();
    process.exit(fail > 0 ? 1 : 0);
  });
