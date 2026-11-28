// =============================================================================
// KK1 SORUN GÖZLEMİ — alan · yazma kapısı · replay · düzeltme (damga) · top detayı · rapor · izin
// =============================================================================
// Koşum: npx tsx scripts/test_kk1_sorun_gozlemi.ts  (DB'ye YAZAR — `_test` hedefi)
//
// NEDEN (2026-11-28): fason kabulü ham topları tek açık kumaşta birleştirdiği için sonraki aşama
// hataları (`RollError`) çoğu zaman tek makineye atfedilemiyor. Saha "hangi makinede ne sorun
// çıkıyor" sorusunu KK1'de operatör gözlemiyle cevaplar: `POST /api/rolls/initial-entry`
// gövdesinde opsiyonel `sourceDefectTypeIds` (≤ 5, tekrarsız) → `RollSourceDefect` satırları.
// `RollError` DEĞİL — Tambur kararına girmez.
//
// Bölümler:
//   §0  körlük zemini — fikstür (havuz istasyonu + makine, 6 aktif + 1 pasif tip, kalem) doğdu
//   §1  alan yok / boş liste → satır yok (bugünkü davranış)
//   §2  geçerli tipler yazılır (ad kopyası, makinesiz de); HTTP şeması alanı TAŞIR
//   §3  yok / pasif tip → 400 SOURCE_DEFECT_INVALID, top DOĞMAZ, barkod sayacı ARTMAZ
//   §4  6 tip / tekrar / uuid olmayan → Zod reddi; yarı mamul → Zod + servis 400 SOURCE_DEFECT_NOT_APPLICABLE
//   §5  replay: aynı küme (farklı sıra) → idempotent; farklı küme → 409; alansız replay → idempotent
//   §6  düzeltme: küme değişir, kaldırılan DAMGALANIR (silinmez) · no-op · [] · yeniden ekleme ·
//       pasif yeni tip 400 · iptal top 400 · kesim çocuğu NOT_APPLICABLE · 404 · strict gövde
//   §7  top detayı (`findRollById`): sourceMachine {id,code,name} + sourceDefects [{defectTypeId, ad}] (yalnız aktif)
//   §8  rapor KK1 alanları: makine/Belirtilmemiş satırı, damgalı + pencere dışı + iptal sayılmaz,
//       sonraki aşama hata alanları aynen, özet toplamları, süzgeç
//   §9  `GET /api/defect-types` ve `/:id` kapısı `mobile:kk1`i kabul eder; yazma kapıları kabul ETMEZ
//
// NEGATİF SONDA (2026-11-28, cp ile geri alındı):
//   · `inventory.controller.ts` initialEntrySchema'dan `sourceDefectTypeIds` satırı silindi → §2c kırmızı
//   · `inventory.service.ts` `resolveSourceDefectTypesTx(...)` çağrısı `[]`e çevrildi (tipler doğrulanmadan
//     yazılmaz hale geldi) → §2a + §3 kırmızı
//   · `defect-type.routes.ts` MOBILE_DEFECT_READ'den `mobile:kk1` çıkarıldı → §9a kırmızı
// ⚠️ DB'ye YAZAR → `hedefDbEngeli()` ilk adım; fikstür `TEST-KSG-<ts>` önekiyle doğar ve `finally`de silinir.
// =============================================================================
import { randomUUID } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { RollEntrySource, RollStatus } from "@prisma/client";
import prisma, { pool } from "../src/lib/prisma";
import { InventoryService } from "../src/services/inventory.service";
import { replaceRollSourceDefects } from "../src/services/roll-source-defect.service";
import { getSourceMachineQuality } from "../src/services/reports/source-machine-quality.report.service";
import { sourceDefectsCorrectionSchema } from "../src/routes/inventory.routes";
import defectTypeRouter from "../src/routes/defect-type.routes";
import { initialEntrySchema } from "../src/controllers/inventory.controller";
import { hedefDbEngeli } from "./lib/hedef-db-kapisi";

let pass = 0;
let fail = 0;
function check(label: string, ok: boolean, detail = ""): void {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "✅" : "❌"} ${label}${detail ? " — " + detail : ""}`);
}

const inventory = new InventoryService();
const T = `TEST-KSG-${Date.now()}`;
const rollIds: string[] = [];
const stationIds: string[] = [];
const machineIds: string[] = [];
const defectIds: string[] = [];
let itemId = "";
let userId: string | undefined;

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

async function giris(o: { ids?: string[]; machine?: string | null; clientToken?: string; forced?: RollEntrySource } = {}) {
  const res = await inventory.createInitialEntry(
    { itemId, initialQty: 10, ...(o.clientToken ? { clientToken: o.clientToken } : {}) },
    userId,
    undefined,
    true,
    {
      ...(o.ids !== undefined ? { sourceDefectTypeIds: o.ids } : {}),
      ...(o.machine !== undefined ? { sourceMachineId: o.machine } : {}),
      ...(o.forced ? { forcedEntrySource: o.forced } : {}),
    },
  );
  const data = res.data as { id: string };
  if (!rollIds.includes(data.id)) rollIds.push(data.id);
  return { id: data.id, idempotent: (res as { idempotent?: boolean }).idempotent === true, data: res.data as Record<string, unknown> };
}

const rollCount = () => prisma.roll.count({ where: { itemId } });
const counterSum = async () => (await prisma.$queryRaw<Array<{ s: bigint | null }>>`SELECT SUM(n)::bigint AS s FROM roll_barcode_counters`)[0]?.s ?? 0n;
const aktifKume = async (rollId: string) =>
  (await prisma.rollSourceDefect.findMany({ where: { rollId, revokedAt: null }, select: { defectTypeId: true } })).map((r) => r.defectTypeId).sort().join(",");
const kume = (ids: string[]) => [...ids].sort().join(",");

async function tip(kod: string, ad: string, isActive = true) {
  const d = await prisma.defectType.create({ data: { code: `${T}-${kod}`.slice(0, 32), name: `${ad} ${T}`, isActive }, select: { id: true } });
  defectIds.push(d.id);
  return d.id;
}

// Rapor fikstürü — penceresi geçmişte (diğer bekçilerin 2001-03 penceresinden AYRI).
const PENCERE = { from: new Date("2002-05-01T00:00:00Z"), to: new Date("2002-05-31T23:59:59Z") };
const ICERDE = new Date("2002-05-15T09:00:00Z");
async function hamTop(sourceMachineId: string | null, defects: string[], o: { status?: RollStatus; createdAt?: Date; entrySource?: RollEntrySource; parentRollId?: string } = {}) {
  const r = await prisma.roll.create({
    data: {
      itemId, initialQty: 10, currentQty: 10, entrySource: o.entrySource ?? RollEntrySource.SUPPLIER_RECEIPT, sourceMachineId,
      status: o.status ?? RollStatus.STOCK, createdAt: o.createdAt ?? ICERDE, ...(o.parentRollId ? { parentRollId: o.parentRollId } : {}),
    },
    select: { id: true },
  });
  rollIds.push(r.id);
  for (const d of defects) await prisma.rollSourceDefect.create({ data: { rollId: r.id, defectTypeId: d, defectName: "kopya" } });
  return r.id;
}

/** Router katmanından RBAC ara katmanını (verifyToken'dan sonraki) bulur ve sahte kullanıcıyla koşar. */
function rbacGecer(method: "get" | "post" | "patch", path: string, permissions: string[]): boolean | null {
  type Layer = { route?: { path: string; methods: Record<string, boolean>; stack: Array<{ handle: (req: Request, res: Response, next: NextFunction) => void }> } };
  const layer = (defectTypeRouter as unknown as { stack: Layer[] }).stack.find((l) => l.route?.path === path && l.route.methods[method]);
  const rbac = layer?.route?.stack[1]?.handle;
  if (!rbac) return null;
  let err: unknown = "çağrılmadı";
  rbac({ user: { permissions } } as unknown as Request, {} as Response, (e?: unknown) => {
    err = e ?? null;
  });
  return err === null;
}

async function main(): Promise<void> {
  const engel = hedefDbEngeli();
  if (engel) {
    console.log(`⛔ ${engel}`);
    process.exit(2);
  }
  console.log("=== KK1 SORUN GÖZLEMİ BEKÇİSİ ===\n");
  try {
    // Kullanıcısız koşulur: fikstür kullanıcısı audit satırı (`system_logs_userId_fkey`) yüzünden temizlenemez,
    // ortamdaki kullanıcıya yaslanmak `test_keyfi_arama`yı kırar. Künye kolonları bu yüzden NULL beklenir.
    userId = undefined;
    itemId = (await prisma.item.create({ data: { code: `${T}-I`, name: `${T} kumaş`, itemType: "FABRIC", unit: "MT" }, select: { id: true } })).id;
    const st = await prisma.station.create({ data: { code: `${T}-H`.slice(0, 32), name: `${T} havuz`, type: "INTERNAL", isRollSource: true }, select: { id: true } });
    stationIds.push(st.id);
    const m1 = (await prisma.machine.create({ data: { stationId: st.id, code: `${T}-M1`.slice(0, 32), name: `KSG Tezgah 1 ${T}` }, select: { id: true } })).id;
    machineIds.push(m1);
    const [d1, d2, d3, d4, d5, d6] = [await tip("D1", "delik"), await tip("D2", "leke"), await tip("D3", "iplik"), await tip("D4", "atlama"), await tip("D5", "en"), await tip("D6", "koku")];
    const dPasif = await tip("DP", "pasif", false);

    console.log("── §0 Körlük zemini ──");
    check("§0 fikstür doğdu (istasyon, makine, 7 tip, kalem)", stationIds.length === 1 && machineIds.length === 1 && defectIds.length === 7 && !!itemId);

    console.log("\n── §1 alan yok → satır yok ──");
    const r1 = await giris();
    check("§1a alan verilmedi → gözlem satırı YOK", (await prisma.rollSourceDefect.count({ where: { rollId: r1.id } })) === 0);
    const r1b = await giris({ ids: [] });
    check("§1b boş liste → gözlem satırı YOK", (await prisma.rollSourceDefect.count({ where: { rollId: r1b.id } })) === 0);

    console.log("\n── §2 geçerli tipler yazılır ──");
    const r2 = await giris({ ids: [d1, d2], machine: m1 });
    const r2rows = await prisma.rollSourceDefect.findMany({ where: { rollId: r2.id }, select: { defectTypeId: true, defectName: true, createdById: true, revokedAt: true } });
    check("§2a iki tip yazıldı, ad kopyası + createdById + damgasız",
      kume(r2rows.map((r) => r.defectTypeId)) === kume([d1, d2]) && r2rows.every((r) => r.defectName.startsWith("delik") || r.defectName.startsWith("leke")) &&
      r2rows.every((r) => r.createdById === (userId ?? null) && r.revokedAt === null), JSON.stringify(r2rows));
    const r2m = await giris({ ids: [d3] });
    check("§2b makinesiz gözlem geçerli (makineden bağımsız)", (await aktifKume(r2m.id)) === d3);
    const parsed = initialEntrySchema.parse({ itemId, initialQty: 5, sourceDefectTypeIds: [d1] }) as { sourceDefectTypeIds?: string[] };
    check("§2c HTTP şeması `sourceDefectTypeIds`i TAŞIR (Zod'dan sessizce düşmez)", parsed.sourceDefectTypeIds?.[0] === d1);
    check("§2d 5 tip sınırda kabul", initialEntrySchema.safeParse({ itemId, initialQty: 5, sourceDefectTypeIds: [d1, d2, d3, d4, d5] }).success);

    console.log("\n── §3 geçersiz/pasif tip → 400, top doğmaz ──");
    for (const [ad, ids] of [["yok tip", [d1, randomUUID()]], ["pasif tip", [dPasif]]] as const) {
      const once = await rollCount();
      const sayac = await counterSum();
      const h = await hataYakala(() => giris({ ids: [...ids] }));
      check(`§3 ${ad} → 400 SOURCE_DEFECT_INVALID, top doğmadı, sayaç artmadı`,
        h?.status === 400 && h.code === "SOURCE_DEFECT_INVALID" && (await rollCount()) === once && (await counterSum()) === sayac, JSON.stringify(h));
    }

    console.log("\n── §4 liste kuralı + kapsam ──");
    check("§4a 6 tip → Zod reddi", !initialEntrySchema.safeParse({ itemId, initialQty: 5, sourceDefectTypeIds: [d1, d2, d3, d4, d5, d6] }).success);
    check("§4b tekrar → Zod reddi", !initialEntrySchema.safeParse({ itemId, initialQty: 5, sourceDefectTypeIds: [d1, d1] }).success);
    check("§4c uuid olmayan → Zod reddi", !initialEntrySchema.safeParse({ itemId, initialQty: 5, sourceDefectTypeIds: ["x"] }).success);
    check("§4d yarı mamul + tip → Zod reddi", !initialEntrySchema.safeParse({ itemId, initialQty: 5, semiFinished: true, sourceDefectTypeIds: [d1] }).success);
    const once4 = await rollCount();
    const h4 = await hataYakala(() => giris({ ids: [d1], forced: RollEntrySource.SEMI_FINISHED }));
    check("§4e servis: yarı mamul + tip → 400 SOURCE_DEFECT_NOT_APPLICABLE, top doğmadı",
      h4?.status === 400 && h4.code === "SOURCE_DEFECT_NOT_APPLICABLE" && (await rollCount()) === once4, JSON.stringify(h4));

    console.log("\n── §5 replay ──");
    const tok = randomUUID();
    const r5 = await giris({ ids: [d1, d2], clientToken: tok });
    const r5b = await giris({ ids: [d2, d1], clientToken: tok });
    check("§5a aynı token + aynı küme (farklı sıra) → idempotent aynı top, satır çoğalmadı",
      r5b.idempotent && r5b.id === r5.id && (await prisma.rollSourceDefect.count({ where: { rollId: r5.id } })) === 2);
    check("§5b replay yanıtı taze yanıtın şeklinde (sourceDefects sızmaz)", !("sourceDefects" in r5b.data));
    const h5 = await hataYakala(() => giris({ ids: [d1, d3], clientToken: tok }));
    check("§5c aynı token + farklı küme → 409 CLIENT_TOKEN_COLLISION", h5?.status === 409 && h5.code === "CLIENT_TOKEN_COLLISION", JSON.stringify(h5));
    const r5d = await giris({ clientToken: tok });
    check("§5d alansız replay → idempotent (makine emsali)", r5d.idempotent && r5d.id === r5.id);
    const tok2 = randomUUID();
    await giris({ clientToken: tok2 });
    const h5e = await hataYakala(() => giris({ ids: [d1], clientToken: tok2 }));
    check("§5e gözlemsiz doğan top + gözlemli replay → 409", h5e?.code === "CLIENT_TOKEN_COLLISION", JSON.stringify(h5e));

    console.log("\n── §6 düzeltme ucu ──");
    const c1 = await replaceRollSourceDefects(r2.id, { defectTypeIds: [d2, d3], reason: "düzeltme" }, userId);
    const d1row = await prisma.rollSourceDefect.findFirst({ where: { rollId: r2.id, defectTypeId: d1 }, select: { revokedAt: true, revokedById: true } });
    check("§6a küme değişti: d1 DAMGALANDI (satır duruyor), d3 eklendi, d2 korundu",
      c1.data?.changed === true && (await aktifKume(r2.id)) === kume([d2, d3]) && !!d1row?.revokedAt && d1row.revokedById === (userId ?? null) &&
      kume((c1.data?.sourceDefects ?? []).map((s) => s.defectTypeId)) === kume([d2, d3]), JSON.stringify(c1.data));
    const c2 = await replaceRollSourceDefects(r2.id, { defectTypeIds: [d3, d2], reason: "aynı" }, userId);
    check("§6b aynı küme → no-op (changed:false)", c2.data?.changed === false && (await prisma.rollSourceDefect.count({ where: { rollId: r2.id } })) === 3);
    await replaceRollSourceDefects(r2.id, { defectTypeIds: [], reason: "hepsi yanlış" }, userId);
    check("§6c [] → aktif küme boş, satırlar damgalı duruyor", (await aktifKume(r2.id)) === "" && (await prisma.rollSourceDefect.count({ where: { rollId: r2.id } })) === 3);
    await replaceRollSourceDefects(r2.id, { defectTypeIds: [d1], reason: "geri ekle" }, userId);
    check("§6d damgalı tip yeniden eklenebilir (partial unique)", (await aktifKume(r2.id)) === d1 && (await prisma.rollSourceDefect.count({ where: { rollId: r2.id, defectTypeId: d1 } })) === 2);
    const h6e = await hataYakala(() => replaceRollSourceDefects(r2.id, { defectTypeIds: [d1, dPasif], reason: "pasif" }, userId));
    check("§6e pasif YENİ tip → 400 SOURCE_DEFECT_INVALID, küme değişmedi", h6e?.code === "SOURCE_DEFECT_INVALID" && (await aktifKume(r2.id)) === d1, JSON.stringify(h6e));
    await prisma.defectType.update({ where: { id: d1 }, data: { isActive: false } });
    const c6f = await replaceRollSourceDefects(r2.id, { defectTypeIds: [d1, d4], reason: "pasif eski kalsın" }, userId);
    await prisma.defectType.update({ where: { id: d1 }, data: { isActive: true } });
    check("§6f sonradan pasife alınan ESKİ tip korunabilir (yalnız yeni eklenen doğrulanır)", c6f.data?.changed === true && (await aktifKume(r2.id)) === kume([d1, d4]));
    const iptal = await hamTop(null, [], { status: RollStatus.CANCELLED, createdAt: new Date() });
    const h6g = await hataYakala(() => replaceRollSourceDefects(iptal, { defectTypeIds: [d1], reason: "iptal" }, userId));
    check("§6g iptal top → 400", h6g?.status === 400, JSON.stringify(h6g));
    const cocuk = await hamTop(null, [], { entrySource: RollEntrySource.TAMBUR_SPLIT, parentRollId: r2.id, createdAt: new Date() });
    const h6h = await hataYakala(() => replaceRollSourceDefects(cocuk, { defectTypeIds: [d1], reason: "kesim" }, userId));
    check("§6h kesim çocuğu → 400 SOURCE_DEFECT_NOT_APPLICABLE", h6h?.code === "SOURCE_DEFECT_NOT_APPLICABLE", JSON.stringify(h6h));
    const h6i = await hataYakala(() => replaceRollSourceDefects(randomUUID(), { defectTypeIds: [], reason: "yok" }, userId));
    check("§6i olmayan top → 404", h6i?.status === 404, JSON.stringify(h6i));
    check("§6j strict gövde: bilinmeyen anahtar / sebep < 3 / 6 tip / tekrar / alan eksik reddedilir; [] kabul",
      !sourceDefectsCorrectionSchema.safeParse({ defectTypeIds: [], reason: "abc", x: 1 }).success &&
      !sourceDefectsCorrectionSchema.safeParse({ defectTypeIds: [], reason: "ab" }).success &&
      !sourceDefectsCorrectionSchema.safeParse({ defectTypeIds: [d1, d2, d3, d4, d5, d6], reason: "abc" }).success &&
      !sourceDefectsCorrectionSchema.safeParse({ defectTypeIds: [d1, d1], reason: "abc" }).success &&
      !sourceDefectsCorrectionSchema.safeParse({ reason: "abc" }).success &&
      sourceDefectsCorrectionSchema.safeParse({ defectTypeIds: [], reason: "abc" }).success);

    console.log("\n── §7 top detayı ──");
    const det = (await inventory.findRollById(r2.id)).data as unknown as { sourceMachine: { id: string; code: string; name: string } | null; sourceDefects: Array<{ defectTypeId: string; ad: string }> };
    check("§7a sourceMachine {id, code, name}", det.sourceMachine?.id === m1 && typeof det.sourceMachine.code === "string" && det.sourceMachine.name.startsWith("KSG Tezgah 1"), JSON.stringify(det.sourceMachine));
    check("§7b sourceDefects yalnız aktif, şekil {defectTypeId, ad}",
      kume(det.sourceDefects.map((s) => s.defectTypeId)) === kume([d1, d4]) && det.sourceDefects.every((s) => Object.keys(s).sort().join(",") === "ad,defectTypeId"), JSON.stringify(det.sourceDefects));
    const det1 = (await inventory.findRollById(r1.id)).data as unknown as { sourceMachine: unknown; sourceDefects: unknown[] };
    check("§7c beyansız top → sourceMachine null, sourceDefects []", det1.sourceMachine === null && det1.sourceDefects.length === 0);

    console.log("\n── §8 rapor KK1 alanları ──");
    const a = await hamTop(m1, [d1, d2]);
    const b = await hamTop(m1, [d1]);
    const c = await hamTop(m1, []);
    await prisma.rollSourceDefect.create({ data: { rollId: c, defectTypeId: d3, defectName: "x", revokedAt: new Date() } });
    await hamTop(null, [d3]);
    await hamTop(m1, [d5], { status: RollStatus.CANCELLED });
    await hamTop(m1, [d5], { createdAt: new Date("2002-06-15T09:00:00Z") });
    await prisma.rollError.create({ data: { rollId: b, defectTypeId: d6, startMeter: 1 } });
    const rep = await getSourceMachineQuality(PENCERE);
    const satM = rep.satirlar.find((s) => s.machineId === m1);
    const satU = rep.satirlar.find((s) => s.kind === "UNSPECIFIED");
    const kir = (satM?.kk1SorunKirilimi ?? []).map((k) => `${k.defectTypeId === d1 ? "d1" : k.defectTypeId === d2 ? "d2" : "?"}:${k.adet}`).join(",");
    check("§8a makine satırı: hamTop 3, kk1SorunluTop 2, kk1SorunAdedi 3, oran 66.7, kırılım d1:2,d2:1 (damgalı/iptal/pencere dışı yok)",
      satM?.hamTop === 3 && satM.kk1SorunluTop === 2 && satM.kk1SorunAdedi === 3 && satM.kk1SorunOrani === 66.7 && kir === "d1:2,d2:1", JSON.stringify(satM));
    check("§8b sonraki aşama alanları aynen (hataliTop 1, hataAdedi 1, hataOrani 33.3)", satM?.hataliTop === 1 && satM.hataAdedi === 1 && satM.hataOrani === 33.3);
    check("§8c Belirtilmemiş satırı: hamTop 1, kk1 1/1, %100, kırılım d3", satU?.hamTop === 1 && satU.kk1SorunluTop === 1 && satU.kk1SorunAdedi === 1 && satU.kk1SorunOrani === 100 && satU.kk1SorunKirilimi[0]?.defectTypeId === d3, JSON.stringify(satU));
    check("§8d özet: kk1SorunluTop 3, kk1SorunAdedi 4, oran 75",
      rep.ozet.kk1SorunluTop === 3 && rep.ozet.kk1SorunAdedi === 4 && rep.ozet.kk1SorunOrani === 75 && rep.ozet.hamTop === 4, JSON.stringify(rep.ozet));
    const repF = await getSourceMachineQuality(PENCERE, { sourceMachineId: m1 });
    check("§8e süzgeç m1 → yalnız m1, özet kk1 2/3", repF.satirlar.length === 1 && repF.ozet.kk1SorunluTop === 2 && repF.ozet.kk1SorunAdedi === 3, JSON.stringify(repF.ozet));
    void a;

    console.log("\n── §9 defect-types izni ──");
    check("§9a GET / `mobile:kk1` ile geçer (403 değil)", rbacGecer("get", "/", ["mobile:kk1"]) === true);
    check("§9b GET /:id `mobile:kk1` ile geçer", rbacGecer("get", "/:id", ["mobile:kk1"]) === true);
    check("§9c POST / `mobile:kk1` ile REDDEDİLİR (yalnız okuma açıldı)", rbacGecer("post", "/", ["mobile:kk1"]) === false);
    check("§9d GET / izinsiz kullanıcı reddedilir (kapı vakum değil)", rbacGecer("get", "/", ["mobile:depo"]) === false);
  } finally {
    await prisma.rollSourceDefect.deleteMany({ where: { rollId: { in: rollIds } } });
    await prisma.rollError.deleteMany({ where: { rollId: { in: rollIds } } });
    await prisma.roll.deleteMany({ where: { id: { in: rollIds }, parentRollId: { not: null } } });
    await prisma.roll.deleteMany({ where: { id: { in: rollIds } } });
    await prisma.machine.deleteMany({ where: { id: { in: machineIds } } });
    await prisma.station.deleteMany({ where: { id: { in: stationIds } } });
    await prisma.defectType.deleteMany({ where: { id: { in: defectIds } } });
    if (itemId) await prisma.item.delete({ where: { id: itemId } }).catch(() => undefined);  }
  console.log(`\n=== Sonuç: ${pass} geçti, ${fail} başarısız ===`);
  await pool.end();
  process.exit(fail > 0 ? 1 : 0);
}

main().catch(async (e) => {
  console.error("HATA", e);
  await pool.end();
  process.exit(1);
});
