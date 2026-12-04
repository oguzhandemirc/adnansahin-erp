// =============================================================================
// BEKÇİ — AKTİVİTE AYRINTISI: etiket içeriği · kesim içeriği · çuval okutma (2026-12-04)
// =============================================================================
// Kullanıcı şikâyeti: "etiket bastı" satırında etiketin İÇERİĞİ, "top kesildi"
// satırında kesilen parçanın içeriği yoktu. Bu bekçi sözleşmeyi tutar:
//   §1 Top etiketi basımı: yükte `labelContent` (barkod, kumaş, metre, kalite…)
//      — etikete giden payload'dan; anahtarlar izinli kümede; yük < 1 KB; sır yok
//   §2 Çuval etiketi basımı: `labelContent` top adedi + toplam metre
//   §3 Depo/ham top kesimi: `childRoll` (parça barkodu + kesilen metre + kumaş) ve
//      açık kumaş kesim noktası kaynakta `childRoll` + `parentBarcode` yazıyor
//   §4 Kesimi bitirme: kalan parçanın barkodu (`remainingChildBarcode`)
//   §5 Çuvala okutma / çıkarma: metre; çıkarmada barkod + hangi çuvaldan
//   §6 Liste: eski satıra (içeriksiz) topun BUGÜNKÜ özeti `guncel`; yeni satıra
//      `guncel` YOK; çuval etiketine YOK; özet kimlikleri `refLabels`le ada çevrilir;
//      güncel özet sayfa başına TEK sorgu
//   §7 Ayrıntı: eski satırda `guncel`
//
// Fikstür `TEST-AYR-${pid}` damgalı; temizlik finally'de.
//
// ⭐ NEGATİF SONDA (2026-12-04, üçü ayrı ayrı ölçüldü, her biri yedekten geri konuldu):
//   N1 label.service recordPrintEvent yükünden `labelContent` yayılımı silindi
//      → §1 dört kontrol + §6 "yeni etiket satırı" KIRMIZI (5).
//   N2 needsCurrentBrief LABEL_PRINT_EVENT için hep false → §6 eski etiket + §7 KIRMIZI (2).
//   N3 depo kesimi yükünden `childRoll` silindi → §3 iki kontrol KIRMIZI (2).
//   Temiz koşum 23/23.
// Koşum: npx tsx scripts/run-all-tests.ts aktivite_ayrinti
// =============================================================================
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { ItemType, Prisma, RollStatus, RollEntrySource, SystemLogCategory } from "@prisma/client";
import prisma from "../src/lib/prisma";
import { firstGrade } from "./fixture-quality-grade";
import { SystemLogService } from "../src/services/system-log.service";
import { ShippingService } from "../src/services/shipping.service";
import { LabelService } from "../src/services/label.service";
import { TamburService } from "../src/services/tambur.service";
import {
  loadRollBriefs,
  ROLL_BRIEF_NUMBER_KEYS,
  ROLL_BRIEF_TEXT_KEYS,
  type BriefSqlRunner,
} from "../src/services/helpers/audit-roll-brief.helper";

let pass = 0;
let fail = 0;
function check(label: string, ok: boolean, detail = ""): void {
  if (ok) { pass++; console.log(`✅ ${label}${detail ? ` — ${detail}` : ""}`); }
  else { fail++; console.error(`❌ ${label}${detail ? ` — ${detail}` : ""}`); }
}

type Row = {
  id: string; tableName: string; recordId: string;
  ozet: Record<string, unknown>; refLabels?: Record<string, string>; guncel?: Record<string, unknown>;
};
const STAMP = `TEST-AYR-${process.pid}`;
const ALLOWED = new Set<string>([...ROLL_BRIEF_TEXT_KEYS, ...ROLL_BRIEF_NUMBER_KEYS]);
const SECRET_RE = /pass|parola|pin|totp|secret|token|hash/i;

async function lastLog(tableName: string, recordId: string): Promise<Record<string, unknown>> {
  // Audit best-effort ve tx DIŞINDA — kısa tavanlı bekleme (CI yükü).
  for (let i = 0; i < 30; i++) {
    const r = await prisma.systemLog.findFirst({
      where: { tableName, recordId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { newData: true },
    });
    if (r) return (r.newData ?? {}) as Record<string, unknown>;
    await new Promise((res) => setTimeout(res, 100));
  }
  return {};
}

function keysOk(o: unknown): boolean {
  return !!o && typeof o === "object" && Object.keys(o as object).every((k) => ALLOWED.has(k));
}

async function main(): Promise<void> {
  const grade = await firstGrade();
  const item = await prisma.item.create({
    data: { code: STAMP, name: `${STAMP} KUMAS`, itemType: ItemType.FABRIC }, select: { id: true },
  });
  const ship = new ShippingService();
  const labels = new LabelService();
  const tambur = new TamburService();
  const rollIds: string[] = [];
  const sackIds: string[] = [];
  const logIds: string[] = [];
  let customerId: string | null = null;

  try {
    const customer = await prisma.customer.create({
      data: { code: STAMP, name: `TEST-AYR MÜŞTERİ ${process.pid}` }, select: { id: true },
    });
    customerId = customer.id;
    const mkRoll = async (barcode: string, qty: number, status: RollStatus) => {
      const r = await prisma.roll.create({
        data: {
          barcode, itemId: item.id, colorId: null, width: 150, initialQty: qty, currentQty: qty, weightKg: 21.5,
          status, qualityGrade: grade.code, entrySource: RollEntrySource.SUPPLIER_RECEIPT,
        },
        select: { id: true },
      });
      rollIds.push(r.id);
      return r.id;
    };

    // ── §1 Top etiketi basımı ──────────────────────────────────────────────
    const B1 = `${STAMP}-R1`;
    const roll1 = await mkRoll(B1, 85.5, RollStatus.WAREHOUSE);
    await labels.recordPrintEvent(roll1, undefined, { stock: true });
    const nd1 = await lastLog("LABEL_PRINT_EVENT", roll1);
    const lc = nd1.labelContent as Record<string, unknown> | undefined;
    check("§1 yükte labelContent var", !!lc, JSON.stringify(nd1));
    check("§1 içerik: barkod + kumaş + metre + kalite",
      lc?.barcode === B1 && lc.itemName === `${STAMP} KUMAS` && lc.itemCode === STAMP && lc.lengthMeters === 85.5 && lc.qualityGrade === grade.code,
      JSON.stringify(lc));
    check("§1 içerik: kg + en", lc?.weightKg === 21.5 && lc.widthCm === 150, JSON.stringify(lc));
    check("§1 içerik anahtarları izinli kümede (boş alan yazılmaz)", keysOk(lc) && !("colorName" in (lc ?? {})), Object.keys(lc ?? {}).join(","));
    const size = Buffer.byteLength(JSON.stringify(nd1), "utf8");
    check("§1 yük boyu makul (< 1 KB)", size < 1024, `${size} B`);
    check("§1 yükte sır/parola/PIN alanı yok", !JSON.stringify(Object.keys(nd1)).match(SECRET_RE) && !Object.keys(lc ?? {}).some((k) => SECRET_RE.test(k)));

    // ── §2 Çuval etiketi basımı ────────────────────────────────────────────
    const opened = await ship.openSack({ customerId });
    const sackId = (opened.data as { id: string }).id;
    sackIds.push(sackId);
    const sackNo = (await prisma.sack.findUnique({ where: { id: sackId }, select: { sackNo: true } }))!.sackNo!;
    const B2 = `${STAMP}-R2`;
    const roll2 = await mkRoll(B2, 40, RollStatus.WAREHOUSE);

    // ── §5 Çuvala okutma / çıkarma (çuval içeriği §2 için de kurulur) ─────
    await ship.scanIntoSack({ sackId, barcode: B2 });
    const scan = await lastLog("ROLL", roll2);
    check("§5 okutma: kind + çuval + metre", scan.kind === "SACK_SCAN" && scan.sackId === sackId && scan.lengthMeters === 40, JSON.stringify(scan));
    await ship.scanIntoSack({ sackId, barcode: B1 });

    await labels.recordSackPrintEvent(sackId);
    const nd2 = await lastLog("LABEL_PRINT_EVENT", sackId);
    const sc = nd2.labelContent as Record<string, unknown> | undefined;
    check("§2 çuval etiketi: top adedi + toplam metre", sc?.rollCount === 2 && sc.lengthMeters === 125.5, JSON.stringify(nd2));
    check("§2 çuval etiketi: müşteri adı, anahtarlar izinli", sc?.customerName === `TEST-AYR MÜŞTERİ ${process.pid}` && keysOk(sc), JSON.stringify(sc));

    await ship.removeRollFromSack({ rollId: roll1 });
    const un = await lastLog("ROLL", roll1);
    check("§5 çıkarma: barkod + hangi çuvaldan + metre",
      un.kind === "SACK_UNSCAN" && un.barcode === B1 && un.fromSackId === sackId && un.lengthMeters === 85.5, JSON.stringify(un));

    // ── §3 Depo/ham top kesimi ─────────────────────────────────────────────
    const B3 = `${STAMP}-R3`;
    const parent = await mkRoll(B3, 100, RollStatus.STOCK);
    const cut = await tambur.cutWarehouseRoll(parent, { cutLength: 30, rawDestination: "WAREHOUSE" });
    const child = cut.data!.childRoll;
    rollIds.push(child.id);
    const cutLog = await lastLog("ROLL", child.id);
    const cr = cutLog.childRoll as Record<string, unknown> | undefined;
    check("§3 kesim: childRoll = parça barkodu + kesilen metre + kumaş",
      cr?.barcode === child.barcode && cr.lengthMeters === 30 && cr.itemName === `${STAMP} KUMAS`, JSON.stringify(cr));
    check("§3 kesim: ana top + kalan yükte", cutLog.parentBarcode === B3 && cutLog.parentRemainingQty === 70, JSON.stringify(cutLog));
    check("§3 kesim: childRoll anahtarları izinli", keysOk(cr));
    const tsrc = fs.readFileSync(path.join(__dirname, "../src/services/tambur.service.ts"), "utf8");
    const ofi = tsrc.indexOf(`kind: "TAMBUR_CUT_FROM_OPEN_FABRIC",`);
    const ofBlock = ofi > 0 ? tsrc.slice(ofi, ofi + 400) : "";
    check("§3 açık kumaş kesim yükü childRoll + parentBarcode yazar (kaynak)",
      /childRoll/.test(ofBlock) && /parentBarcode: parent\.barcode/.test(ofBlock), ofi > 0 ? "" : "nokta bulunamadı");

    // ── §4 Kesimi bitirme ──────────────────────────────────────────────────
    const fin = await tambur.finalizeWarehouseCut(parent, { remainingAction: "keep_1kalite" });
    const remChild = (fin.data as { remainingChild: { id: string; barcode: string | null } | null }).remainingChild;
    if (remChild) rollIds.push(remChild.id);
    const finLog = await lastLog("ROLL", parent);
    check("§4 bitirme: kalan parçanın barkodu yükte",
      !!remChild && finLog.remainingChildBarcode === remChild.barcode && finLog.remainingQty === 70, JSON.stringify(finLog));

    // ── §6 Liste: eski/yeni satır, refLabels, tek sorgu ───────────────────
    const at = new Date(Date.now() - 30 * 60_000);
    const mk = async (tableName: string, recordId: string, newData: Record<string, unknown>) => {
      const r = await prisma.systemLog.create({
        data: { category: SystemLogCategory.DOMAIN, action: "CREATE", tableName, recordId, newData: newData as Prisma.InputJsonValue, createdAt: at },
        select: { id: true },
      });
      logIds.push(r.id);
      return r.id;
    };
    const oldLabel = await mk("LABEL_PRINT_EVENT", roll2, { rollId: roll2, barcode: B2, event: "LABEL_PRINTED" });
    const oldCut = await mk("ROLL", child.id, { kind: "TAMBUR_CUT_FROM_OPEN_FABRIC", parentOpenFabricId: parent, lengthMeters: 30, barcode: child.barcode });
    const kk1 = await mk("ROLL", roll2, { barcode: B2, itemId: item.id, initialQty: 40 });
    const scanOld = await mk("ROLL", roll2, { kind: "SACK_SCAN", sackId, barcode: B2 });
    const list = (await SystemLogService.list({ dateFrom: new Date(at.getTime() - 1000).toISOString(), dateTo: new Date(at.getTime() + 1000).toISOString(), limit: 50 })) as unknown as { data: Row[] };
    const byId = new Map(list.data.map((r) => [r.id, r]));
    const ol = byId.get(oldLabel);
    check("§6 eski etiket satırı: guncel = topun bugünkü özeti",
      ol?.guncel?.barcode === B2 && ol.guncel.itemName === `${STAMP} KUMAS` && ol.guncel.lengthMeters === 40, JSON.stringify(ol?.guncel));
    const oc = byId.get(oldCut);
    check("§6 eski kesim satırı: guncel + ana top kimliği ada çevrilir",
      oc?.guncel?.barcode === child.barcode && oc.refLabels?.[parent] === B3, JSON.stringify({ g: oc?.guncel, r: oc?.refLabels }));
    const k1 = byId.get(kk1);
    check("§6 top girişi: itemId → kumaş adı (refLabels), guncel YOK",
      k1?.refLabels?.[item.id] === `${STAMP} KUMAS` && k1.guncel === undefined && k1.ozet.initialQty === 40, JSON.stringify(k1));
    const so = byId.get(scanOld);
    check("§6 eski okutma: sackId → çuval no (refLabels)", so?.refLabels?.[sackId] === sackNo, JSON.stringify(so?.refLabels));

    const fresh = (await SystemLogService.list({ tableName: "LABEL_PRINT_EVENT", recordId: roll1, limit: 5 })) as unknown as { data: Row[] };
    const fr = fresh.data[0];
    check("§6 yeni etiket satırı: içerik özette, guncel YOK",
      (fr?.ozet.labelContent as Record<string, unknown> | undefined)?.barcode === B1 && fr?.guncel === undefined, JSON.stringify(fr));
    const sackRow = ((await SystemLogService.list({ tableName: "LABEL_PRINT_EVENT", recordId: sackId, limit: 5 })) as unknown as { data: Row[] }).data[0];
    check("§6 çuval etiketi satırına guncel eklenmez", !!sackRow && sackRow.guncel === undefined, JSON.stringify(sackRow?.guncel ?? null));

    const sqls: string[] = [];
    const counting: BriefSqlRunner = async <T,>(sql: Prisma.Sql) => { sqls.push(sql.sql); return prisma.$queryRaw<T[]>(sql); };
    const many = await loadRollBriefs([...Array(50)].map((_, i) => rollIds[i % rollIds.length]!), counting);
    check("§6 50 kimlik → TEK sorgu", sqls.length === 1 && many.size === new Set(rollIds).size, `${sqls.length} sorgu, ${many.size} top`);

    // ── §7 Ayrıntı ─────────────────────────────────────────────────────────
    const det = (await SystemLogService.findById(oldLabel)).data as unknown as { guncel?: Record<string, unknown> };
    check("§7 ayrıntı: eski etiket satırında guncel", det.guncel?.barcode === B2, JSON.stringify(det.guncel ?? null));
  } finally {
    if (logIds.length) await prisma.systemLog.deleteMany({ where: { id: { in: logIds } } }).catch(() => {});
    await prisma.systemLog.deleteMany({ where: { recordId: { in: [...rollIds, ...sackIds, item.id] } } }).catch(() => {});
    if (rollIds.length) await prisma.roll.updateMany({ where: { id: { in: rollIds } }, data: { sackId: null, shipmentId: null } }).catch(() => {});
    if (rollIds.length) {
      await prisma.rollMovement.deleteMany({ where: { rollId: { in: rollIds } } }).catch(() => {});
      await prisma.rollOperation.deleteMany({ where: { rollId: { in: rollIds } } }).catch(() => {});
      await prisma.$executeRaw`DELETE FROM "stock_ledger_entries" WHERE "rollId" = ANY(${rollIds}::uuid[])`.catch(() => {});
      await prisma.$executeRaw`DELETE FROM "roll_variances" WHERE "rollId" = ANY(${rollIds}::uuid[])`.catch(() => {});
      await prisma.roll.updateMany({ where: { id: { in: rollIds } }, data: { parentRollId: null } }).catch(() => {});
      await prisma.roll.deleteMany({ where: { id: { in: rollIds } } }).catch((e) => console.error("temizlik roll:", e));
    }
    if (sackIds.length) await prisma.sack.deleteMany({ where: { id: { in: sackIds } } }).catch((e) => console.error("temizlik sack:", e));
    if (customerId) await prisma.customer.deleteMany({ where: { id: customerId } }).catch(() => {});
    await prisma.item.deleteMany({ where: { id: item.id } }).catch((e) => console.error("temizlik item:", e));
  }

  console.log(`=== Sonuç: ${pass} geçti, ${fail} başarısız ===`);
  await prisma.$disconnect();
  process.exit(fail > 0 ? 1 : 0);
}

main().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect();
  process.exit(1);
});
