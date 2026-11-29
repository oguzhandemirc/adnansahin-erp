// =============================================================================
// MAKİNE HATALARI (Operasyon ekranı) — rapor servisi ekleri + son hareketler ucu
// =============================================================================
// Koşum: npx tsx scripts/run-all-tests.ts makine_hatalari  (DB'ye YAZAR — `_test` hedefi)
//
// NEDEN (2026-11-29): Operasyon > "Makine Hataları" günlük takip ekranı, Makine Karnesi'nin servisini
// (`getSourceMachineQuality`) YENİDEN KULLANIR; ek süzgeçler (çoklu tezgâh, tür, yalnız sorunlu, arama)
// ve "son sorun" anları aynı servise İSTEĞE BAĞLI eklendi. Satırın son hareketleri ayrı ince uçtan
// (`GET /api/reports/quality/source-machine/:machineId/events`) gelir ve atfı aynı CTE'den okur.
//
// Bölümler:
//   §0  körlük zemini — fikstür doğdu
//   §1  geriye uyum: süzgeçsiz çağrı eski alanları aynen verir (kohort, KK1, hata), tek-kimlik çağrısı çalışır
//   §2  son sorun anları: KK1 gözlemi createdAt'i, hata detectedAt'i, büyüğü; DAMGALI gözlem sayılmaz/an taşımaz
//   §3  iptal top ve pencere dışı top hiçbir sayıya girmez
//   §4  tür süzgeci: KK1 ve hata aynı türe daralır, `hamTop` paydası değişmez
//   §5  çoklu makine süzgeci: yalnız seçilenler, "Belirtilmemiş" düşer
//   §6  yalnız sorunlu + arama (katlamalı) — satır düşer
//   §7  liste ↔ özet: her süzgeç bileşiminde özet = satır toplamı (tek evren)
//   §8  son hareketler servisi: sıra (en yeni önce), içerik, tür/sorunlu süzgeci, Belirtilmemiş, bilinmeyen kimlik boş
//   §9  cursor: limit 2 ile iki sayfa, tekrarsız/eksiksiz; AYNI mikrosaniyedeki iki top limit 1 ile ikisi de gelir;
//       bozuk imleç 400
//   §10 HTTP: 401 · 403 (izinsiz) · 200 · bilinmeyen sorgu anahtarı 400 · geçersiz makine 400 · limit 0 400 ·
//       rapor ucu çoklu süzgeç yankısı (tek makine düz metin — eski biçim)
//
// NEGATİF SONDA (2026-11-29, her biri tek değişiklik, dosya geri yüklendi):
//   · kk1ObservationsSql'den `AND s."revokedAt" IS NULL` silindi → §1a §1c §2a §2b §2c §4a kırmızı
//   · olay SQL'inde `ORDER BY at DESC` → `at ASC` → §8a §9a kırmızı
//   · imleç PG metni yerine JS ISO (ms) ile kuruldu → §9b kırmızı (aynı µs'deki ikinci top kayboldu)
//   · `summarize(kept)` → `summarize(built)` → §6a §6b §7 kırmızı (özet süzgeçten önceki evreni topladı)
//   · `defectTypeSql` errs CTE'sinden çıkarıldı → §4b §8f kırmızı (tür süzgeci hatayı daraltmadı)
//   · olay ucunda `...reportGate(...)` yerine yalnız `verifyToken` → §10b kırmızı (izinsiz 200 aldı)
//   · kohort where'inden `status <> 'CANCELLED'` silindi → §1a §1c §1d §2a–§2c §3a §4a §4b §5a kırmızı
//   · `b.kk1Last = k.last_at` silindi → §2a kırmızı
// ⚠️ DB'ye YAZAR → `hedefDbEngeli()` ilk adım; fikstür `TEST-MH-<ts>` önekiyle doğar ve `finally`de silinir.
// Pencere 2002 — paylaşılan test DB'sinde başka verilerle karışmaz.
// =============================================================================
import { randomBytes } from "node:crypto";
import * as bcrypt from "bcryptjs";
import { RollEntrySource, RollStatus } from "@prisma/client";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import prisma, { pool } from "../src/lib/prisma";
import app from "../src/app";
import { AuthService } from "../src/services/auth.service";
import { PASSWORD_POLICY_VERSION } from "../src/services/helpers/password-policy.helper";
import { getSourceMachineQuality, type SourceMachineQualityReport, type SourceMachineQualityRow } from "../src/services/reports/source-machine-quality.report.service";
import { getSourceMachineEvents, type SourceMachineEventsQuery } from "../src/services/reports/source-machine-events.report.service";
import { hedefDbEngeli } from "./lib/hedef-db-kapisi";

let pass = 0;
let fail = 0;
function check(label: string, ok: boolean, detail = ""): void {
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "✅" : "❌"} ${label}${detail ? " — " + detail : ""}`);
}

const T = `TEST-MH-${Date.now()}`;
const PENCERE = { from: new Date("2002-04-01T00:00:00Z"), to: new Date("2002-04-30T23:59:59Z") };
const at = (s: string) => new Date(`2002-04-${s}Z`);
const rollIds: string[] = [];
const stationIds: string[] = [];
const machineIds: string[] = [];
const defectIds: string[] = [];
const userIds: string[] = [];
let itemId = "";
let woId = "";
let stepId = "";

async function station(code: string, isRollSource: boolean, name = `${T} ${code}`) {
  const s = await prisma.station.create({ data: { code: `${T}-${code}`.slice(0, 32), name, type: "INTERNAL", isRollSource }, select: { id: true } });
  stationIds.push(s.id);
  return s.id;
}
async function machine(stationId: string, code: string, name: string) {
  const m = await prisma.machine.create({ data: { stationId, code: `${T}-${code}`.slice(0, 32), name: `${name} ${T}` }, select: { id: true } });
  machineIds.push(m.id);
  return m.id;
}
async function hamTop(tag: string, qty: number, sourceMachineId: string | null, createdAt: Date, o: { status?: RollStatus; createdById?: string } = {}) {
  const r = await prisma.roll.create({
    data: { itemId, barcode: `${T}-${tag}`, initialQty: qty, currentQty: qty, entrySource: RollEntrySource.SUPPLIER_RECEIPT, sourceMachineId, status: o.status ?? RollStatus.STOCK, createdAt, createdById: o.createdById ?? null },
    select: { id: true },
  });
  rollIds.push(r.id);
  return r.id;
}
async function gozlem(rollId: string, defectTypeId: string, createdAt: Date, revokedAt: Date | null = null) {
  await prisma.rollSourceDefect.create({ data: { rollId, defectTypeId, defectName: "snap", createdAt, revokedAt } });
}
async function hata(rollId: string, defectTypeId: string, detectedAt: Date, o: { stepId?: string; userId?: string } = {}) {
  const e = await prisma.rollError.create({ data: { rollId, defectTypeId, startMeter: 12.5, detectedAt, detectedAtStepId: o.stepId ?? null, detectedByUserId: o.userId ?? null }, select: { id: true } });
  return e.id;
}
async function mkUser(tag: string, codes: readonly string[]) {
  const username = `${T}-${tag}`.slice(0, 50);
  const password = `Zq-${randomBytes(12).toString("base64url")}`;
  const u = await prisma.user.create({
    data: { username, fullName: `${T} ${tag}`, passwordHash: await bcrypt.hash(password, 10), passwordPolicyVersion: PASSWORD_POLICY_VERSION },
    select: { id: true },
  });
  userIds.push(u.id);
  for (const code of codes) {
    const p = await prisma.permission.findUnique({ where: { code }, select: { id: true } });
    if (!p) throw new Error(`izin DB'de yok: ${code}`);
    await prisma.userPermission.create({ data: { userId: u.id, permissionId: p.id } });
  }
  return { id: u.id, username, password };
}

const pick = (r: SourceMachineQualityReport, kind: string, id: string | null) => r.satirlar.find((s) => s.kind === kind && s.machineId === id);
const brief = (s?: SourceMachineQualityRow) => (s ? `top=${s.hamTop} m=${s.girisMetre} kk1=${s.kk1SorunluTop}/${s.kk1SorunAdedi} hata=${s.hataliTop}/${s.hataAdedi} son=${s.sonSorunAt}` : "YOK");

/** §7 — özet satırların toplamı mı (aynı evren)? */
function ozetTutar(r: SourceMachineQualityReport): boolean {
  const sum = (f: (s: SourceMachineQualityRow) => number | null) => r.satirlar.reduce((a, s) => a + (f(s) ?? 0), 0);
  const metre = Math.round(sum((s) => s.girisMetre) * 1000) / 1000;
  return r.ozet.hamTop === sum((s) => s.hamTop) && r.ozet.girisMetre === metre && r.ozet.kk1SorunluTop === sum((s) => s.kk1SorunluTop)
    && r.ozet.kk1SorunAdedi === sum((s) => s.kk1SorunAdedi) && r.ozet.hataliTop === sum((s) => s.hataliTop) && r.ozet.hataAdedi === sum((s) => s.hataAdedi);
}

interface Fx { m2: string; m10: string; d1: string; d2: string; A: string; B: string; C: string; E1: string; E2: string; U: string; errB: string; kkUser: { id: string; username: string; password: string } }

async function kur(): Promise<Fx> {
  itemId = (await prisma.item.create({ data: { code: `${T}-I`, name: `${T} kumaş`, itemType: "FABRIC", unit: "MT" }, select: { id: true } })).id;
  const havuz = await station("HAVUZ", true);
  const kk2 = await station("KK2", false, `${T} Kalite 2`);
  const m2 = await machine(havuz, "M2", "MH Tezgah 2");
  const m10 = await machine(havuz, "M10", "MH Tezgah 10");
  const d1 = (await prisma.defectType.create({ data: { code: `${T}-D1`, name: `${T} delik` }, select: { id: true } })).id;
  const d2 = (await prisma.defectType.create({ data: { code: `${T}-D2`, name: `${T} leke` }, select: { id: true } })).id;
  defectIds.push(d1, d2);
  woId = (await prisma.workOrder.create({ data: { workOrderNumber: `${T}-WO`, status: "IN_PROGRESS" }, select: { id: true } })).id;
  stepId = (await prisma.workOrderStep.create({ data: { workOrderId: woId, stationId: kk2, stepSequence: 1 }, select: { id: true } })).id;
  const kkUser = await mkUser("KALITE", ["report:quality"]);
  // M2: A (100 m, D1+D2 aktif) · B (50 m, D1 DAMGALI — sonradan, + D2 hatası) · C (30 m, temiz)
  const A = await hamTop("A", 100, m2, at("10T08:00:00"), { createdById: kkUser.id });
  await gozlem(A, d1, at("10T08:05:00"));
  await gozlem(A, d2, at("10T08:05:00"));
  const B = await hamTop("B", 50, m2, at("11T09:00:00"));
  await gozlem(B, d1, at("25T10:00:00"), at("26T10:00:00"));
  const errB = await hata(B, d2, at("20T10:00:00"), { stepId, userId: kkUser.id });
  const C = await hamTop("C", 30, m2, at("12T07:00:00"));
  // Kohort dışı: iptal top (M2, aktif D1 + hata) · pencere dışı top (M2, aktif D1)
  const X = await hamTop("X", 40, m2, at("13T07:00:00"), { status: RollStatus.CANCELLED });
  await gozlem(X, d1, at("28T07:00:00"));
  await hata(X, d1, at("29T07:00:00"));
  const Y = await hamTop("Y", 40, m2, new Date("2002-06-10T07:00:00Z"));
  await gozlem(Y, d1, new Date("2002-06-10T07:00:00Z"));
  // M10: E1 + E2 AYNI mikrosaniyede (cursor sınaması), E1'de D2
  const E1 = await hamTop("E1", 40, m10, at("15T06:00:00"));
  const E2 = await hamTop("E2", 10, m10, at("15T06:00:00"));
  await prisma.$executeRaw`UPDATE rolls SET "createdAt" = '2002-04-15 06:00:00.000123+00' WHERE id IN (${E1}::uuid, ${E2}::uuid)`;
  await gozlem(E1, d2, at("15T12:00:00"));
  // Belirtilmemiş: U (20 m, D1)
  const U = await hamTop("U", 20, null, at("16T06:00:00"));
  await gozlem(U, d1, at("16T06:10:00"));
  return { m2, m10, d1, d2, A, B, C, E1, E2, U, errB, kkUser };
}

async function raporBolumleri(f: Fx): Promise<void> {
  console.log("\n── §1 geriye uyum ──");
  const r = await getSourceMachineQuality(PENCERE);
  const s2 = pick(r, "MACHINE", f.m2);
  const s10 = pick(r, "MACHINE", f.m10);
  const sU = pick(r, "UNSPECIFIED", null);
  check("§1a M2: 3 top, 180 m, KK1 1 top/2 sorun, 1 hatalı/1 hata, %33.3", s2?.hamTop === 3 && s2.girisMetre === 180 && s2.kk1SorunluTop === 1 && s2.kk1SorunAdedi === 2 && s2.hataliTop === 1 && s2.hataAdedi === 1 && s2.kk1SorunOrani === 33.3 && s2.hataOrani === 33.3, brief(s2));
  check("§1b M10 ve Belirtilmemiş satırları", s10?.hamTop === 2 && s10.girisMetre === 50 && s10.kk1SorunluTop === 1 && sU?.hamTop === 1 && sU.kk1SorunluTop === 1, `${brief(s10)} · ${brief(sU)}`);
  check("§1c damgalı gözlem sayılmaz (B'nin D1'i yok; M2 kırılımı D1:1, D2:1)", s2?.kk1SorunKirilimi.map((k) => `${k.defectTypeId === f.d1 ? "D1" : "D2"}:${k.adet}`).sort().join(",") === "D1:1,D2:1", JSON.stringify(s2?.kk1SorunKirilimi));
  const tek = await getSourceMachineQuality(PENCERE, { sourceMachineId: f.m2 });
  check("§1d eski tek-kimlik çağrısı: yalnız M2 (Belirtilmemiş düşer)", tek.satirlar.every((s) => s.kind !== "UNSPECIFIED") && pick(tek, "MACHINE", f.m2)?.hamTop === 3 && tek.ozet.hamTop === 3);
  check("§1e seçenekler: makine + tür (yeni) seçicileri", (r.secenekler.sourceMachineId ?? []).some((s) => s.id === f.m2) && (r.secenekler.defectTypeId ?? []).some((s) => s.id === f.d1));

  console.log("\n── §2 son sorun anları ──");
  check("§2a M2 sonKk1SorunAt = A'nın gözlemi (10 Nis 08:05)", s2?.sonKk1SorunAt === at("10T08:05:00").toISOString(), String(s2?.sonKk1SorunAt));
  check("§2b M2 sonHataAt = B'nin hatası; sonSorunAt büyüğü (20 Nis 10:00)", s2?.sonHataAt === at("20T10:00:00").toISOString() && s2.sonSorunAt === s2.sonHataAt, `${s2?.sonHataAt} / ${s2?.sonSorunAt}`);
  check("§2c damgalı gözlem (25 Nis) ve iptal top (28/29 Nis) son ana girmez", s2?.sonSorunAt === at("20T10:00:00").toISOString());
  const temiz = r.satirlar.find((s) => s.kind === "MACHINE" && s.hamTop === 0 && s.kk1SorunAdedi === 0 && s.hataAdedi === 0);
  check("§2d sorunsuz satırın son anı null", !temiz || (temiz.sonSorunAt === null && temiz.sonKk1SorunAt === null && temiz.sonHataAt === null));

  console.log("\n── §3 iptal + pencere dışı ──");
  check("§3a iptal top ve Haziran topu M2 kohortunda yok (3 top, 180 m)", s2?.hamTop === 3 && s2.girisMetre === 180);

  console.log("\n── §4 tür süzgeci ──");
  const t1 = await getSourceMachineQuality(PENCERE, { defectTypeIds: [f.d1] });
  const t1m2 = pick(t1, "MACHINE", f.m2);
  check("§4a D1: M2 KK1 1 top/1 sorun, payda aynı (3 top)", t1m2?.kk1SorunluTop === 1 && t1m2.kk1SorunAdedi === 1 && t1m2.hamTop === 3, brief(t1m2));
  check("§4b D1: M2'nin D2 hatası düşer (0 hatalı), M10 KK1 0", t1m2?.hataliTop === 0 && t1m2.hataAdedi === 0 && pick(t1, "MACHINE", f.m10)?.kk1SorunluTop === 0, brief(t1m2));
  const t2 = await getSourceMachineQuality(PENCERE, { defectTypeIds: [f.d2] });
  const t2m2 = pick(t2, "MACHINE", f.m2);
  check("§4c D2: M2 KK1 1/1, hata 1, son an D2'den", t2m2?.kk1SorunluTop === 1 && t2m2.hataliTop === 1 && t2m2.sonSorunAt === at("20T10:00:00").toISOString(), brief(t2m2));

  console.log("\n── §5 çoklu makine ──");
  const cm = await getSourceMachineQuality(PENCERE, { sourceMachineId: [f.m2, f.m10] });
  const kinds = cm.satirlar.map((s) => (s.machineId === f.m2 ? "M2" : s.machineId === f.m10 ? "M10" : s.kind)).join(",");
  check("§5a yalnız M2 + M10 (ad sırası, Belirtilmemiş yok)", kinds === "M2,M10" && cm.ozet.hamTop === 5, kinds);

  console.log("\n── §6 yalnız sorunlu + arama ──");
  const sp = await getSourceMachineQuality(PENCERE, { defectTypeIds: [f.d1], onlyProblem: true });
  const spIds = sp.satirlar.map((s) => (s.machineId === f.m2 ? "M2" : s.machineId === f.m10 ? "M10" : s.kind)).join(",");
  check("§6a D1 + yalnız sorunlu: M2 + Belirtilmemiş (M10 ve boş havuz makineleri düşer)", spIds === "M2,UNSPECIFIED" && sp.ozet.hamTop === 4 && sp.ozet.girisMetre === 200, spIds);
  const q = await getSourceMachineQuality(PENCERE, { q: `TEZGÂH 10 ${T}` });
  check("§6b arama katlamalı (TEZGÂH ↔ Tezgah): yalnız M10", q.satirlar.length === 1 && q.satirlar[0]?.machineId === f.m10 && q.ozet.hamTop === 2, q.satirlar.map((s) => s.ad).join(","));

  console.log("\n── §7 liste ↔ özet ──");
  const hepsi = [r, tek, t1, t2, cm, sp, q];
  check("§7 her bileşimde özet = satır toplamı", hepsi.every(ozetTutar), hepsi.map((x) => (ozetTutar(x) ? "✓" : "✗")).join(""));
}

async function olayBolumleri(f: Fx): Promise<void> {
  const ev = (o: Partial<SourceMachineEventsQuery>) => getSourceMachineEvents({ range: PENCERE, machine: f.m2, limit: 50, ...o });
  console.log("\n── §8 son hareketler ──");
  const all = await ev({});
  const seq = all.items.map((i) => `${i.tur}:${i.barkod?.slice(T.length + 1)}`).join(",");
  check("§8a M2 en yeni önce: HATA B (20) · KK1 C (12) · KK1 B (11) · KK1 A (10); iptal/pencere dışı yok", seq === "HATA:B,KK1:C,KK1:B,KK1:A" && all.nextCursor === null, seq);
  const kA = all.items.find((i) => i.tur === "KK1" && i.rollId === f.A);
  check("§8b KK1 içerik: metre 100, iki aktif sorun, giren kullanıcı", kA?.metre === 100 && kA.sorunlar.length === 2 && kA.kullanici === `${T} KALITE`, JSON.stringify(kA));
  const kB = all.items.find((i) => i.tur === "KK1" && i.rollId === f.B);
  check("§8c damgalı gözlem KK1 satırında görünmez", kB?.sorunlar.length === 0);
  const h = all.items.find((i) => i.tur === "HATA");
  check("§8d HATA içerik: id = RollError, tür D2, istasyon, metre noktası, tespit eden", h?.id === f.errB && h.sorunlar[0] === `${T} leke` && h.istasyon === `${T} Kalite 2` && h.metre === 12.5 && h.kullanici === `${T} KALITE`, JSON.stringify(h));
  const yh = await ev({ tur: "HATA" });
  const ys = await ev({ tur: "KK1", sorunlu: true });
  check("§8e tür=HATA yalnız hata; KK1+sorunlu yalnız A", yh.items.length === 1 && yh.items[0]?.tur === "HATA" && ys.items.map((i) => i.rollId).join() === f.A);
  const td = await ev({ defectTypeIds: [f.d1] });
  check("§8f tür süzgeci D1: yalnız A'nın KK1 girişi (B'nin D2 hatası düşer)", td.items.map((i) => `${i.tur}:${i.rollId === f.A ? "A" : "?"}`).join() === "KK1:A", JSON.stringify(td.items.map((i) => i.tur)));
  const un = await ev({ machine: "UNSPECIFIED" });
  check("§8g Belirtilmemiş: U'nun KK1 girişi", un.items.length === 1 && un.items[0]?.rollId === f.U);
  const yok = await ev({ machine: "00000000-0000-4000-8000-000000000000" });
  check("§8h tanınmayan makine → boş sayfa (404 değil)", yok.items.length === 0 && yok.nextCursor === null);

  console.log("\n── §9 cursor ──");
  const p1 = await ev({ limit: 2 });
  const p2 = p1.nextCursor ? await ev({ limit: 2, cursor: p1.nextCursor }) : null;
  const ids = [...p1.items, ...(p2?.items ?? [])].map((i) => i.id);
  check("§9a limit 2: iki sayfa, sıra korunur, tekrar/eksik yok", p1.items.length === 2 && p2?.items.length === 2 && p2.nextCursor === null && ids.join() === all.items.map((i) => i.id).join());
  const q1 = await ev({ machine: f.m10, limit: 1, tur: "KK1" });
  const q2 = q1.nextCursor ? await ev({ machine: f.m10, limit: 1, tur: "KK1", cursor: q1.nextCursor }) : null;
  const ikiz = [q1.items[0]?.rollId, q2?.items[0]?.rollId].sort().join();
  check("§9b aynı mikrosaniyedeki iki top limit 1 ile ikisi de gelir", ikiz === [f.E1, f.E2].sort().join(), ikiz);
  const q3 = q2?.nextCursor ? await ev({ machine: f.m10, limit: 1, tur: "KK1", cursor: q2.nextCursor }) : null;
  check("§9c üçüncü sayfa yok (imleç µs taşıyor, tekrar yok)", q2?.nextCursor === null || (q3?.items.length ?? 0) === 0, String(q2?.nextCursor));
  let bozuk = 0;
  try { await ev({ cursor: "bozuk-imlec" }); } catch (e) { bozuk = (e as { statusCode?: number }).statusCode ?? -1; }
  check("§9d bozuk imleç 400", bozuk === 400, String(bozuk));
}

interface HttpBody {
  data?: { items?: Array<{ rollId?: string }>; nextCursor?: unknown; satirlar?: Array<{ machineId: string }> };
  suzgec?: Record<string, unknown>;
  meta?: { secenekler?: { defectTypeId?: unknown } };
}

async function httpBolumleri(f: Fx): Promise<void> {
  console.log("\n── §10 HTTP ──");
  const server: Server = await new Promise((resolve) => { const s = app.listen(0, "127.0.0.1", () => resolve(s)); });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const pencere = `dateFrom=${PENCERE.from.toISOString()}&dateTo=${PENCERE.to.toISOString()}`;
  const get = async (p: string, token: string | null) => {
    const r = await fetch(`${base}${p}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    return { status: r.status, body: (await r.json().catch(() => ({}))) as HttpBody };
  };
  try {
    const evUrl = (m: string, q = "") => `/api/reports/quality/source-machine/${m}/events?${pencere}${q}`;
    check("§10a kimliksiz → 401", (await get(evUrl(f.m2), null)).status === 401);
    const izinsiz = await mkUser("IZINSIZ", ["roll:read"]);
    const tIzinsiz = (await AuthService.login(izinsiz.username, izinsiz.password, { clientType: "electron" })).token;
    check("§10b report:quality yok → 403 (olay ucu + rapor ucu)", (await get(evUrl(f.m2), tIzinsiz)).status === 403 && (await get(`/api/reports/quality/source-machine?${pencere}`, tIzinsiz)).status === 403);
    const tok = (await AuthService.login(f.kkUser.username, f.kkUser.password, { clientType: "electron" })).token;
    const ok = await get(evUrl(f.m2, "&limit=2"), tok);
    check("§10c 200: data.items + data.nextCursor", ok.status === 200 && ok.body.data?.items?.length === 2 && typeof ok.body.data?.nextCursor === "string", `status=${ok.status}`);
    const un = await get(evUrl("unspecified"), tok);
    check("§10d unspecified yolu 200", un.status === 200 && un.body.data?.items?.[0]?.rollId === f.U);
    check("§10e bilinmeyen sorgu anahtarı 400", (await get(evUrl(f.m2, "&page=2"), tok)).status === 400);
    check("§10f geçersiz makine 400 · limit 0 400 · tur yanlış 400", (await get(evUrl("abc"), tok)).status === 400 && (await get(evUrl(f.m2, "&limit=0"), tok)).status === 400 && (await get(evUrl(f.m2, "&tur=x"), tok)).status === 400);
    const tek = await get(`/api/reports/quality/source-machine?${pencere}&sourceMachineId=${f.m2}`, tok);
    check("§10g rapor ucu tek makine yankısı düz metin (eski biçim)", tek.status === 200 && tek.body.suzgec?.sourceMachineId === f.m2);
    const cok = await get(`/api/reports/quality/source-machine?${pencere}&sourceMachineId=${f.m2},${f.m10}&defectTypeId=${f.d1}&sorunlu=true&q=MH`, tok);
    check("§10h çoklu süzgeç: yankı dizi + sorunlu + q; satırlar yalnız M2", cok.status === 200 && Array.isArray(cok.body.suzgec?.sourceMachineId) && cok.body.suzgec?.sorunlu === "true" && cok.body.data?.satirlar?.map((s: { machineId: string }) => s.machineId).join() === f.m2, JSON.stringify(cok.body.suzgec));
    check("§10i rapor ucu süzgeçsiz: suzgec YOK, meta.secenekler.defectTypeId var", !("suzgec" in (await get(`/api/reports/quality/source-machine?${pencere}`, tok)).body) && Array.isArray((await get(`/api/reports/quality/source-machine?${pencere}`, tok)).body.meta?.secenekler?.defectTypeId));
    check("§10j rapor ucu sorunlu=evet → 400", (await get(`/api/reports/quality/source-machine?${pencere}&sorunlu=evet`, tok)).status === 400);
  } finally {
    await new Promise((res) => server.close(() => res(undefined)));
  }
}

async function temizle(): Promise<void> {
  await prisma.rollSourceDefect.deleteMany({ where: { rollId: { in: rollIds } } });
  await prisma.rollError.deleteMany({ where: { rollId: { in: rollIds } } });
  await prisma.roll.deleteMany({ where: { id: { in: rollIds } } });
  if (stepId) await prisma.workOrderStep.delete({ where: { id: stepId } }).catch(() => undefined);
  if (woId) await prisma.workOrder.delete({ where: { id: woId } }).catch(() => undefined);
  await prisma.machine.deleteMany({ where: { id: { in: machineIds } } });
  await prisma.station.deleteMany({ where: { id: { in: stationIds } } });
  await prisma.defectType.deleteMany({ where: { id: { in: defectIds } } });
  if (itemId) await prisma.item.delete({ where: { id: itemId } }).catch(() => undefined);
  await prisma.userPermission.deleteMany({ where: { userId: { in: userIds } } });
  for (const id of userIds) await prisma.user.update({ where: { id }, data: { isActive: false, deletedAt: new Date() } }).catch(() => undefined);
}

async function main(): Promise<void> {
  const engel = hedefDbEngeli();
  if (engel) {
    console.log(`⛔ ${engel}`);
    process.exit(2);
  }
  console.log("=== MAKİNE HATALARI BEKÇİSİ ===\n");
  try {
    const f = await kur();
    console.log("── §0 Körlük zemini ──");
    check("§0 fikstür doğdu (2 makine, 8 top, 2 tür)", machineIds.length === 2 && rollIds.length === 8 && defectIds.length === 2);
    await raporBolumleri(f);
    await olayBolumleri(f);
    await httpBolumleri(f);
  } finally {
    await temizle();
  }
  console.log(`\n=== Sonuç: ${pass} geçti, ${fail} başarısız ===`);
  await pool.end();
  process.exit(fail > 0 ? 1 : 0);
}

main().catch(async (e) => {
  console.error("HATA", e);
  await temizle().catch(() => undefined);
  await pool.end();
  process.exit(1);
});
