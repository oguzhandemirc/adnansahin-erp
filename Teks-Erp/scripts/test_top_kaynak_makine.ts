// =============================================================================
// TOPUN KAYNAK MAKİNESİ — KK1 alanı · yazma kapısı · replay · düzeltme · havuz · rapor atfı
// =============================================================================
// Koşum: npx tsx scripts/test_top_kaynak_makine.ts  (DB'ye YAZAR — `_test` hedefi)
//
// NEDEN (2026-11-28): `Roll.sourceMachineId` ("bu ham top hangi dokuma/örme makinesinden çıktı")
// KK1 girişinde OPSİYONEL bir doğum niteliğidir; verilmezse bugünkü davranış (NULL) sürer. Yazma
// kapısı tx içinde, barkod sayacından ÖNCE; makine-kalite raporu hatayı soy zinciriyle köke taşır ve
// fason birleştirmesinde iz koparsa "Makinesi bilinmiyor" der — atıf UYDURMAZ.
//
// Bölümler:
//   §0  körlük zemini — fikstür (havuz/düz/pasif istasyon, 5 makine, kalem) doğdu
//   §1  alan verilmezse NULL (bugünkü davranış)
//   §2  geçerli makine yazılır; HTTP şeması alanı TAŞIR (Zod'dan düşerse burası kırmızı)
//   §3  yok / havuz dışı / pasif makine / pasif istasyon → 400 SOURCE_MACHINE_INVALID, top DOĞMAZ, barkod sayacı ARTMAZ
//   §4  yarı mamulle → 400 SOURCE_MACHINE_NOT_APPLICABLE (servis) + Zod reddi (şema)
//   §5  replay: aynı token + aynı makine → aynı top (idempotent); farklı makine → 409 CLIENT_TOKEN_COLLISION
//   §6  düzeltme ucu: yazılır · no-op · null · geçersiz hedef 400 · iptal top 400 · kesim çocuğu NOT_APPLICABLE · yok 404
//   §7  seçici listesi yalnız havuz ∧ aktif; sıra sayı-duyarlı (Tezgah 2 < Tezgah 10)
//   §8  havuz istasyonu rotaya giremez (STATION_NOT_ROUTABLE); rotadaki istasyona bayrak → ROLL_SOURCE_STATION_ROUTED;
//       havuz istasyonu pano canlı durumunda ve iş emri aşama süzgecinde listelenmez (§8e/§8f, 2026-11-29)
//   §9  rapor: kohort/metre, kesim çocuğunun hatası ham topa, fason tek makine → makine, fason karışık → UNKNOWN,
//       Belirtilmemiş satırı, iptal makbuz zincire girmez, iptal top + pencere dışı top kohortta yok, süzgeç
//   §10 strict şemalar (düzeltme gövdesi, rapor sorgusu)
//   §11 HTTP rapor ucu `GET /api/reports/quality/source-machine`: kimliksiz 401 · 200 + servisle aynı satır · meta.secenekler ·
//       süzgeç yankısı (`suzgec.sourceMachineId`) · bilinmeyen sorgu anahtarı 400 (gerçek app, gerçek kapı zinciri)
//
// NEGATİF SONDA (2026-11-28, cp ile geri alındı):
//   · `inventory.controller.ts` initialEntrySchema'dan `sourceMachineId` satırı silindi → §2b kırmızı (alan sessizce düştü)
//   · `inventory.service.ts` `if (sourceMachineId) await assertSourceMachineSelectableTx(...)` yorumlandı → §3 kırmızı (havuz dışı makine yazıldı)
//   · `quality.routes.ts` rapor ucundan `suzgec: filterEcho(...)` çıkarıldı → §11d kırmızı (süzgeç yankısı düştü)
// ⚠️ DB'ye YAZAR → `hedefDbEngeli()` ilk adım; fikstür `TEST-KMK-<ts>` önekiyle doğar ve `finally`de silinir.
// =============================================================================
import { randomUUID } from "node:crypto";
import { RollEntrySource, RollStatus } from "@prisma/client";
import prisma, { pool } from "../src/lib/prisma";
import { InventoryService } from "../src/services/inventory.service";
import { correctRollSourceMachine, listSourceMachines } from "../src/services/roll-source-machine.service";
import { getSourceMachineQuality, type SourceMachineQualityRow } from "../src/services/reports/source-machine-quality.report.service";
import { assertStationsRoutable } from "../src/services/helpers/station-routable.helper";
import { DashboardService } from "../src/services/dashboard.service";
import { loadWorkOrderPlaceOptions } from "../src/services/helpers/workorder-place-filter.helper";
import { stationService } from "../src/routes/station.routes";
import { sourceMachineCorrectionSchema } from "../src/routes/inventory.routes";
import { initialEntrySchema } from "../src/controllers/inventory.controller";
import { sourceMachineQualityQuerySchema } from "../src/routes/reports/quality.routes";
import { hedefDbEngeli } from "./lib/hedef-db-kapisi";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import app from "../src/app";
import { ensureTestAdmin } from "./fixture-test-user";

let pass = 0;
let fail = 0;
function check(label: string, ok: boolean, detail = ""): void {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "✅" : "❌"} ${label}${detail ? " — " + detail : ""}`);
}

const inventory = new InventoryService();
const T = `TEST-KMK-${Date.now()}`;
const rollIds: string[] = [];
const stationIds: string[] = [];
const machineIds: string[] = [];
const receiptIds: string[] = [];
const defectIds: string[] = [];
let itemId = "";
let subconId = "";
let routeId = "";
let woId = "";
let woStepId = "";

interface Hata { status: number | undefined; code: unknown; message: string }
async function hataYakala(fn: () => Promise<unknown>): Promise<Hata | null> {
  try {
    await fn();
    return null;
  } catch (e) {
    const err = e as { statusCode?: number; details?: { code?: unknown }; message: string };
    return { status: err.statusCode, code: err.details?.code, message: err.message };
  }
}

async function giris(sourceMachineId?: string | null, extra: { clientToken?: string; forced?: RollEntrySource } = {}) {
  const res = await inventory.createInitialEntry(
    { itemId, initialQty: 10, ...(extra.clientToken ? { clientToken: extra.clientToken } : {}) },
    undefined,
    undefined,
    true,
    { ...(sourceMachineId !== undefined ? { sourceMachineId } : {}), ...(extra.forced ? { forcedEntrySource: extra.forced } : {}) },
  );
  const data = res.data as { id: string; sourceMachineId: string | null };
  if (!rollIds.includes(data.id)) rollIds.push(data.id);
  return { id: data.id, sourceMachineId: data.sourceMachineId, idempotent: (res as { idempotent?: boolean }).idempotent === true };
}

const rollCount = () => prisma.roll.count({ where: { itemId } });
const counterSum = async () => (await prisma.$queryRaw<Array<{ s: bigint | null }>>`SELECT SUM(n)::bigint AS s FROM roll_barcode_counters`)[0]?.s ?? 0n;

async function station(code: string, isRollSource: boolean, isActive = true) {
  const s = await prisma.station.create({ data: { code: `${T}-${code}`.slice(0, 32), name: `${T} ${code}`, type: "INTERNAL", isRollSource, isActive }, select: { id: true } });
  stationIds.push(s.id);
  return s.id;
}
async function machine(stationId: string, code: string, name: string, isActive = true) {
  const m = await prisma.machine.create({ data: { stationId, code: `${T}-${code}`.slice(0, 32), name: `${name} ${T}`, isActive }, select: { id: true } });
  machineIds.push(m.id);
  return m.id;
}

// Rapor fikstürü — penceresi geçmişte (diğer verilerden yalıtılmış).
const PENCERE = { from: new Date("2001-03-01T00:00:00Z"), to: new Date("2001-03-31T23:59:59Z") };
const ICERDE = new Date("2001-03-15T09:00:00Z");
async function hamTop(qty: number, sourceMachineId: string | null, o: { status?: RollStatus; createdAt?: Date } = {}) {
  const r = await prisma.roll.create({
    data: { itemId, initialQty: qty, currentQty: qty, entrySource: RollEntrySource.SUPPLIER_RECEIPT, sourceMachineId, status: o.status ?? RollStatus.STOCK, createdAt: o.createdAt ?? ICERDE },
    select: { id: true },
  });
  rollIds.push(r.id);
  return r.id;
}
async function cocuk(entrySource: RollEntrySource, link: { parentRollId?: string; parentReceiptId?: string }) {
  const r = await prisma.roll.create({ data: { itemId, initialQty: 5, currentQty: 5, entrySource, createdAt: ICERDE, ...link }, select: { id: true } });
  rollIds.push(r.id);
  return r.id;
}
async function makbuz(hamlar: string[], cancelled = false) {
  const r = await prisma.subcontractorReceipt.create({
    data: { receiptNo: `${T}-R${receiptIds.length}`, subcontractorId: subconId, workOrderId: woId, stepId: woStepId, ...(cancelled ? { cancelledAt: new Date() } : {}) },
    select: { id: true },
  });
  receiptIds.push(r.id);
  for (const h of hamlar) await prisma.subcontractorReceiptItem.create({ data: { receiptId: r.id, newRollId: h } });
  return r.id;
}
async function hata(rollId: string, defectTypeId: string, n = 1) {
  for (let i = 0; i < n; i++) await prisma.rollError.create({ data: { rollId, defectTypeId, startMeter: i } });
}

/** §11 — gerçek app üstünden rapor ucu: kapı zinciri, zarf, süzgeç yankısı, strict sorgu. */
async function httpRaporUcu(sM2: SourceMachineQualityRow | undefined, m2: string, m10: string): Promise<void> {
  const server: Server = await new Promise((resolve) => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  let token = "";
  const get = async (q: string) => {
    const r = await fetch(`${base}/api/reports/quality/source-machine?${q}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    return { status: r.status, body: (await r.json().catch(() => ({}))) as { data?: { satirlar?: SourceMachineQualityRow[] }; meta?: { secenekler?: { sourceMachineId?: Array<{ id: string }> } }; suzgec?: { sourceMachineId?: string } } };
  };
  const pencere = `dateFrom=${PENCERE.from.toISOString()}&dateTo=${PENCERE.to.toISOString()}`;
  try {
    check("§11a kimliksiz → 401", (await get(pencere)).status === 401);
    const cred = await ensureTestAdmin();
    const login = await fetch(`${base}/api/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ username: cred.username, password: cred.password }) });
    token = String(((await login.json()) as { data?: { token?: string } }).data?.token ?? "");
    const r = await get(pencere);
    const httpM2 = r.body.data?.satirlar?.find((s) => s.machineId === m2);
    check("§11b 200 + M2 satırı servisle aynı (top/metre/hatalı)", r.status === 200 && !!httpM2 && httpM2.hamTop === sM2?.hamTop && httpM2.girisMetre === sM2?.girisMetre && httpM2.hataliTop === sM2?.hataliTop, `status=${r.status}`);
    check("§11c meta.secenekler.sourceMachineId zarfta (data'da değil)", (r.body.meta?.secenekler?.sourceMachineId ?? []).some((s) => s.id === m2) && !("secenekler" in (r.body.data ?? {})));
    const f = await get(`${pencere}&sourceMachineId=${m10}`);
    check("§11d süzgeç yankısı suzgec.sourceMachineId", f.status === 200 && f.body.suzgec?.sourceMachineId === m10 && (f.body.data?.satirlar ?? []).every((s) => s.kind !== "UNSPECIFIED"));
    check("§11e bilinmeyen sorgu anahtarı 400", (await get(`${pencere}&machineId=${m2}`)).status === 400);
  } finally {
    await new Promise((res) => server.close(() => res(undefined)));
  }
}

async function main(): Promise<void> {
  const engel = hedefDbEngeli();
  if (engel) {
    console.log(`⛔ ${engel}`);
    process.exit(2);
  }
  console.log("=== TOPUN KAYNAK MAKİNESİ BEKÇİSİ ===\n");
  try {
    itemId = (await prisma.item.create({ data: { code: `${T}-I`, name: `${T} kumaş`, itemType: "FABRIC", unit: "MT" }, select: { id: true } })).id;
    const havuz = await station("HAVUZ", true);
    const duz = await station("DUZ", false);
    const pasifHavuz = await station("PHAVUZ", true, false);
    const m2 = await machine(havuz, "M2", "KMK Tezgah 2");
    const m10 = await machine(havuz, "M10", "KMK Tezgah 10");
    const mPasif = await machine(havuz, "MP", "KMK Pasif", false);
    const mDuz = await machine(duz, "MD", "KMK Düz");
    const mPasifIst = await machine(pasifHavuz, "MPI", "KMK Pasif istasyon");

    console.log("── §0 Körlük zemini ──");
    check("§0 fikstür doğdu (3 istasyon, 5 makine, kalem)", stationIds.length === 3 && machineIds.length === 5 && !!itemId);

    console.log("\n── §1 alan yok → NULL ──");
    const r1 = await giris();
    const r1db = await prisma.roll.findUnique({ where: { id: r1.id }, select: { sourceMachineId: true } });
    check("§1 sourceMachineId verilmedi → NULL (bugünkü davranış)", r1db?.sourceMachineId === null);
    const r1n = await giris(null);
    check("§1b açık null → NULL", r1n.sourceMachineId === null);

    console.log("\n── §2 geçerli makine yazılır ──");
    const r2 = await giris(m2);
    const r2db = await prisma.roll.findUnique({ where: { id: r2.id }, select: { sourceMachineId: true } });
    check("§2a geçerli makine topa yazıldı (yanıt + DB)", r2.sourceMachineId === m2 && r2db?.sourceMachineId === m2);
    const parsed = initialEntrySchema.safeParse({ itemId, initialQty: 10, sourceMachineId: m10 });
    check("§2b HTTP şeması alanı taşır (Zod'dan düşmez)", parsed.success && parsed.data.sourceMachineId === m10, parsed.success ? "" : parsed.error.message);

    console.log("\n── §3 geçersiz makine → 400, top doğmaz, sayaç artmaz ──");
    for (const [ad, id] of [["yok", randomUUID()], ["havuz dışı", mDuz], ["pasif makine", mPasif], ["pasif istasyon", mPasifIst]] as const) {
      const once = await rollCount();
      const sayacOnce = await counterSum();
      const h = await hataYakala(() => giris(id));
      const sonra = await rollCount();
      const sayacSonra = await counterSum();
      check(`§3 ${ad} → 400 SOURCE_MACHINE_INVALID`, h?.status === 400 && h.code === "SOURCE_MACHINE_INVALID", JSON.stringify(h));
      check(`§3 ${ad} → top DOĞMADI, barkod sayacı ARTMADI`, once === sonra && sayacOnce === sayacSonra, `top ${once}→${sonra} sayaç ${sayacOnce}→${sayacSonra}`);
    }

    console.log("\n── §4 yarı mamul ──");
    const once4 = await rollCount();
    const h4 = await hataYakala(() => giris(m2, { forced: RollEntrySource.SEMI_FINISHED }));
    check("§4a yarı mamul + makine → 400 SOURCE_MACHINE_NOT_APPLICABLE, top doğmadı", h4?.status === 400 && h4.code === "SOURCE_MACHINE_NOT_APPLICABLE" && (await rollCount()) === once4, JSON.stringify(h4));
    check("§4b şema: semiFinished + sourceMachineId → Zod reddi", !initialEntrySchema.safeParse({ itemId, initialQty: 10, semiFinished: true, sourceMachineId: m2 }).success);
    check("§4c şema: doffEventId + sourceMachineId → Zod reddi", !initialEntrySchema.safeParse({ itemId, initialQty: 10, doffEventId: randomUUID(), sourceMachineId: m2 }).success);

    console.log("\n── §5 replay ──");
    const tok = randomUUID();
    const a5 = await giris(m2, { clientToken: tok });
    const b5 = await giris(m2, { clientToken: tok });
    check("§5a aynı token + aynı makine → aynı top, idempotent", a5.id === b5.id && !a5.idempotent && b5.idempotent);
    const h5 = await hataYakala(() => giris(m10, { clientToken: tok }));
    check("§5b aynı token + FARKLI makine → 409 CLIENT_TOKEN_COLLISION", h5?.status === 409 && h5.code === "CLIENT_TOKEN_COLLISION", JSON.stringify(h5));
    await prisma.machine.update({ where: { id: m2 }, data: { isActive: false } });
    const c5 = await giris(m2, { clientToken: tok });
    await prisma.machine.update({ where: { id: m2 }, data: { isActive: true } });
    check("§5c makine sonradan pasife alınsa da replay token'dan döner", c5.id === a5.id && c5.idempotent);

    console.log("\n── §6 düzeltme ucu ──");
    const d1 = await correctRollSourceMachine(r1.id, { sourceMachineId: m10, reason: "yanlış seçim" });
    const d1db = await prisma.roll.findUnique({ where: { id: r1.id }, select: { sourceMachineId: true } });
    check("§6a NULL → makine yazıldı (changed)", d1.data?.changed === true && d1db?.sourceMachineId === m10);
    const d2 = await correctRollSourceMachine(r1.id, { sourceMachineId: m10, reason: "tekrar" });
    check("§6b aynı değer → no-op (changed=false)", d2.data?.changed === false);
    const d3 = await correctRollSourceMachine(r1.id, { sourceMachineId: null, reason: "beyan kaldır" });
    check("§6c null → beyan kaldırıldı", d3.data?.changed === true && (await prisma.roll.findUnique({ where: { id: r1.id }, select: { sourceMachineId: true } }))?.sourceMachineId === null);
    const h6d = await hataYakala(() => correctRollSourceMachine(r1.id, { sourceMachineId: mDuz, reason: "havuz dışı" }));
    check("§6d havuz dışı hedef → 400 SOURCE_MACHINE_INVALID, değer değişmedi", h6d?.code === "SOURCE_MACHINE_INVALID" && (await prisma.roll.findUnique({ where: { id: r1.id }, select: { sourceMachineId: true } }))?.sourceMachineId === null, JSON.stringify(h6d));
    const iptal = await hamTop(10, null, { status: RollStatus.CANCELLED, createdAt: new Date() });
    const h6e = await hataYakala(() => correctRollSourceMachine(iptal, { sourceMachineId: m2, reason: "iptal top" }));
    check("§6e iptal edilmiş top → 400", h6e?.status === 400, JSON.stringify(h6e));
    const kesim = await cocuk(RollEntrySource.TAMBUR_SPLIT, { parentRollId: r2.id });
    const h6f = await hataYakala(() => correctRollSourceMachine(kesim, { sourceMachineId: m2, reason: "kesim çocuğu" }));
    check("§6f kesim çocuğu → 400 SOURCE_MACHINE_NOT_APPLICABLE", h6f?.code === "SOURCE_MACHINE_NOT_APPLICABLE", JSON.stringify(h6f));
    const h6g = await hataYakala(() => correctRollSourceMachine(randomUUID(), { sourceMachineId: m2, reason: "yok" }));
    check("§6g olmayan top → 404", h6g?.status === 404, JSON.stringify(h6g));

    console.log("\n── §7 seçici listesi ──");
    const liste = (await listSourceMachines()).data ?? [];
    const benim = liste.filter((x) => machineIds.includes(x.id));
    check("§7a yalnız havuz ∧ aktif (M2, M10)", benim.length === 2 && benim.every((x) => x.id === m2 || x.id === m10), benim.map((x) => x.name).join(","));
    const s2 = benim.find((x) => x.id === m2)?.sira ?? 0;
    const s10 = benim.find((x) => x.id === m10)?.sira ?? 0;
    check("§7b sıra sayı-duyarlı (Tezgah 2 < Tezgah 10)", s2 > 0 && s10 > 0 && s2 < s10, `sira ${s2} / ${s10}`);
    check("§7c sira 1..N kesintisiz", liste.every((x, i) => x.sira === i + 1));

    console.log("\n── §8 rota kapısı ──");
    const h8a = await hataYakala(() => assertStationsRoutable(prisma, [havuz]));
    check("§8a havuz istasyonu rotaya giremez → STATION_NOT_ROUTABLE", h8a?.code === "STATION_NOT_ROUTABLE", JSON.stringify(h8a));
    check("§8b düz istasyon rotaya girer", (await hataYakala(() => assertStationsRoutable(prisma, [duz]))) === null);
    routeId = (await prisma.route.create({ data: { name: `${T} rota` }, select: { id: true } })).id;
    await prisma.routeStep.create({ data: { routeId, stationId: duz, sequence: 1 } });
    const h8c = await hataYakala(() => stationService.update(duz, { isRollSource: true }));
    const duzDb = await prisma.station.findUnique({ where: { id: duz }, select: { isRollSource: true } });
    check("§8c rotadaki istasyona bayrak → 400 ROLL_SOURCE_STATION_ROUTED, bayrak açılmadı", h8c?.code === "ROLL_SOURCE_STATION_ROUTED" && duzDb?.isRollSource === false, JSON.stringify(h8c));
    const h8d = await hataYakala(() => stationService.update(havuz, { isRollSource: true }));
    check("§8d rotasız istasyona bayrak serbest", h8d === null, JSON.stringify(h8d));
    const canli = await DashboardService.getStationsLiveState();
    check("§8e havuz istasyonu pano canlı durumunda YOK, düz istasyon VAR", !canli.some((s) => s.id === havuz) && canli.some((s) => s.id === duz), `havuz=${canli.some((s) => s.id === havuz)} duz=${canli.some((s) => s.id === duz)}`);
    const yerler = await loadWorkOrderPlaceOptions({ firmBase: {}, stageBase: {} });
    check("§8f havuz istasyonu iş emri aşama süzgecinde YOK, düz istasyon VAR", !yerler.stages.some((s) => s.id === havuz) && yerler.stages.some((s) => s.id === duz), `havuz=${yerler.stages.some((s) => s.id === havuz)} duz=${yerler.stages.some((s) => s.id === duz)}`);

    console.log("\n── §9 rapor ──");
    // Makbuz başlığı CHECK'i iş emri + adım ister (`subcontractor_receipts_header_ck`).
    woId = (await prisma.workOrder.create({ data: { workOrderNumber: `${T}-WO`, status: "IN_PROGRESS" }, select: { id: true } })).id;
    woStepId = (await prisma.workOrderStep.create({ data: { workOrderId: woId, stationId: await station("FASON", false), stepSequence: 1 }, select: { id: true } })).id;
    subconId = (await prisma.subcontractor.create({ data: { code: `${T}-S`, name: `${T} boyahane` }, select: { id: true } })).id;
    const d1t = (await prisma.defectType.create({ data: { code: `${T}-D1`, name: `${T} delik` }, select: { id: true } })).id;
    const d2t = (await prisma.defectType.create({ data: { code: `${T}-D2`, name: `${T} leke` }, select: { id: true } })).id;
    defectIds.push(d1t, d2t);
    // M2: A1 (100, kendinde 2 hata) · A2 (50, kesim çocuğunda 1 hata) · C1 (10, karışık fason)
    const A1 = await hamTop(100, m2);
    await hata(A1, d1t, 2);
    const A2 = await hamTop(50, m2);
    await hata(await cocuk(RollEntrySource.TAMBUR_SPLIT, { parentRollId: A2 }), d2t);
    // M10: B1 + B2 tek makbuzda → doğan topta 1 hata (tek makine) · C2 (10, karışık fason)
    const B1 = await hamTop(80, m10);
    const B2 = await hamTop(20, m10);
    await hata(await cocuk(RollEntrySource.SUBCONTRACTOR_RETURN, { parentReceiptId: await makbuz([B1, B2]) }), d1t);
    const C1 = await hamTop(10, m2);
    const C2 = await hamTop(10, m10);
    await hata(await cocuk(RollEntrySource.SUBCONTRACTOR_RETURN, { parentReceiptId: await makbuz([C1, C2]) }), d2t);
    // Belirtilmemiş: U1 (30, 1 hata) · U2 (5) iptal makbuzda → doğan topun hatası SAYILMAZ
    await hata(await hamTop(30, null), d1t);
    const U2 = await hamTop(5, null);
    await hata(await cocuk(RollEntrySource.SUBCONTRACTOR_RETURN, { parentReceiptId: await makbuz([U2], true) }), d1t);
    // Kohort dışı: iptal top (M2) + pencere dışı top (M2) — ikisi de hatalı
    await hata(await hamTop(40, m2, { status: RollStatus.CANCELLED }), d1t);
    await hata(await hamTop(40, m2, { createdAt: new Date("2001-05-10T09:00:00Z") }), d1t);

    const rap = await getSourceMachineQuality(PENCERE);
    const satir = (k: string, id: string | null): SourceMachineQualityRow | undefined => rap.satirlar.find((s) => s.kind === k && s.machineId === id);
    const ozetle = (s?: SourceMachineQualityRow) => (s ? `${s.hamTop}/${s.girisMetre}/${s.hataliTop}/${s.hataAdedi}/${s.hataOrani}` : "YOK");
    const sM2 = satir("MACHINE", m2);
    const sM10 = satir("MACHINE", m10);
    const sU = satir("UNSPECIFIED", null);
    const sX = satir("UNKNOWN", null);
    check("§9a M2: 3 ham top, 160 m, 2 hatalı (A1 + kesim çocuğu → A2), 3 hata, %66.7", sM2?.hamTop === 3 && sM2.girisMetre === 160 && sM2.hataliTop === 2 && sM2.hataAdedi === 3 && sM2.hataOrani === 66.7, ozetle(sM2));
    check("§9b M10: fason tek makine → makineye; 3 top, 110 m, 1 hatalı", sM10?.hamTop === 3 && sM10.girisMetre === 110 && sM10.hataliTop === 1 && sM10.hataAdedi === 1, ozetle(sM10));
    check("§9c Belirtilmemiş: 2 top, 35 m, 1 hata (iptal makbuz zincire girmedi)", sU?.hamTop === 2 && sU.girisMetre === 35 && sU.hataliTop === 1 && sU.hataAdedi === 1, ozetle(sU));
    check("§9d karışık fason → Makinesi bilinmiyor: kohortsuz, 1 hata", sX?.hamTop === null && sX.hataOrani === null && sX.hataliTop === 1 && sX.hataAdedi === 1 && sX.ad === "Makinesi bilinmiyor", ozetle(sX));
    check("§9e özet: 8 top, 305 m, 5 hatalı, 6 hata (iptal + pencere dışı yok)", rap.ozet.hamTop === 8 && rap.ozet.girisMetre === 305 && rap.ozet.hataliTop === 5 && rap.ozet.hataAdedi === 6, JSON.stringify(rap.ozet));
    const tipM2 = sM2?.hataTipleri.map((t) => `${t.defectTypeId === d1t ? "D1" : "D2"}:${t.adet}`).join(",");
    check("§9f M2 hata tipleri adede göre (D1:2, D2:1)", tipM2 === "D1:2,D2:1", tipM2);
    check("§9g seçenekler havuz makinelerini taşır", (rap.secenekler.sourceMachineId ?? []).some((s) => s.id === m2) && (rap.secenekler.sourceMachineId ?? []).some((s) => s.id === m10));
    const f = await getSourceMachineQuality(PENCERE, { sourceMachineId: m10 });
    const kinds = f.satirlar.map((s) => `${s.kind}:${s.machineId === m10 ? "M10" : s.machineId ?? "-"}`).join(",");
    check("§9h süzgeç M10 → yalnız M10 + Makinesi bilinmiyor (Belirtilmemiş düşer)", kinds === "MACHINE:M10,UNKNOWN:-" && f.ozet.hamTop === 3, kinds);

    console.log("\n── §10 strict şemalar ──");
    check("§10a düzeltme gövdesi: bilinmeyen anahtar 400", !sourceMachineCorrectionSchema.safeParse({ sourceMachineId: m2, reason: "abc", x: 1 }).success);
    check("§10b düzeltme gövdesi: sebep < 3 reddedilir", !sourceMachineCorrectionSchema.safeParse({ sourceMachineId: null, reason: "ab" }).success);
    check("§10c düzeltme gövdesi: sourceMachineId zorunlu (null serbest)", !sourceMachineCorrectionSchema.safeParse({ reason: "abc" }).success && sourceMachineCorrectionSchema.safeParse({ sourceMachineId: null, reason: "abc" }).success);
    check("§10d rapor sorgusu: bilinmeyen anahtar 400, uuid olmayan makine 400", !sourceMachineQualityQuerySchema.safeParse({ machineId: m2 }).success && !sourceMachineQualityQuerySchema.safeParse({ sourceMachineId: "x" }).success);

    console.log("\n── §11 HTTP rapor ucu ──");
    await httpRaporUcu(sM2, m2, m10);
  } finally {
    await prisma.rollError.deleteMany({ where: { rollId: { in: rollIds } } });
    await prisma.subcontractorReceiptItem.deleteMany({ where: { receiptId: { in: receiptIds } } });
    await prisma.roll.deleteMany({ where: { parentReceiptId: { in: receiptIds } } });
    await prisma.subcontractorReceipt.deleteMany({ where: { id: { in: receiptIds } } });
    await prisma.roll.deleteMany({ where: { id: { in: rollIds }, parentRollId: { not: null } } });
    await prisma.roll.deleteMany({ where: { id: { in: rollIds } } });
    if (routeId) await prisma.route.delete({ where: { id: routeId } }).catch(() => undefined);
    if (woStepId) await prisma.workOrderStep.delete({ where: { id: woStepId } }).catch(() => undefined);
    if (woId) await prisma.workOrder.delete({ where: { id: woId } }).catch(() => undefined);
    await prisma.machine.deleteMany({ where: { id: { in: machineIds } } });
    await prisma.station.deleteMany({ where: { id: { in: stationIds } } });
    await prisma.defectType.deleteMany({ where: { id: { in: defectIds } } });
    if (subconId) await prisma.subcontractor.delete({ where: { id: subconId } }).catch(() => undefined);
    if (itemId) await prisma.item.delete({ where: { id: itemId } }).catch(() => undefined);
  }
  console.log(`\n=== Sonuç: ${pass} geçti, ${fail} başarısız ===`);
  await pool.end();
  process.exit(fail > 0 ? 1 : 0);
}

main().catch(async (e) => {
  console.error("HATA", e);
  await pool.end();
  process.exit(1);
});
