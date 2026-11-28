// =============================================================================
// KAYNAK MAKİNE KALİTE RAPORU — "hangi makineden çıkan ham top ne kadar hatalı?" (2026-11-28)
// =============================================================================
// EVREN (kohort): dönemde KK1'de DOĞAN ham toplar — `entrySource ∈ SOURCE_MACHINE_ENTRY_SOURCES`,
// `createdAt ∈ [from, to]`, iptal edilmiş top HARİÇ (yanlış giriştir, yeniden girilmiştir). Çıpa
// `createdAt`: `rolls_entrySource_createdAt_idx` evreni keser. Satır = topun `sourceMachineId`si;
// NULL → "Belirtilmemiş". Hata, topun KENDİSİNDE ya da SOYUNDA (kesim çocukları `parentRollId`, fason
// dönüşü doğan toplar) bulunan `RollError` satırıdır — tespit tarihi değil kohort sayılır (hata
// oranının payı ve paydası aynı toplardan doğsun).
//
// ── FASON ZİNCİRİ VE "MAKİNESİ BİLİNMİYOR" ─────────────────────────────────────
// Ölçüldü (subcontractor.service receive): fason kabulünde ham top `SUBCONTRACTOR_CONSUMED` olur,
// kabul kalemi (`SubcontractorReceiptItem.newRollId` = ORİJİNAL top, adı yanıltıcı) MAKBUZA bağlanır,
// yeni açık kumaş yalnız MAKBUZ BAŞLIĞINA bağlanır (`Roll.parentReceiptId`). Boyahane topları
// birleştirir: bir makbuzun N ham topundan M yeni top doğar ve "hangi yeni top hangi ham toptan"
// bilgisi MODELDE YOKTUR. Bu yüzden hatalı topun kökleri (yukarı doğru tüm ham atalar) çıkarılır:
//   · tek kök → hata o ham topa ve makinesine yazılır (hatalı top = o ham top);
//   · çok kök, hepsi AYNI makine (ya da hepsi belirtilmemiş) → hata o satıra yazılır, hatalı top
//     birimi doğan toptur (hangi ham top olduğu bilinemez);
//   · kökler farklı makinelerden ya da ham olmayan bir kök (yarı mamul, tezgah) karışmışsa →
//     "Makinesi bilinmiyor" satırı (uydurulmaz; `Belirtilmemiş`ten AYRI: orada beyan yok, burada
//     beyan var ama fason birleştirmesi izi kopardı). İptal edilmiş makbuz zincire girmez.
//
// ── KK1 GÖZLEMİ (`kk1*` alanları) ─────────────────────────────────────────────
// Aynı kohortun ham toplarına KK1'de işaretlenmiş AKTİF `RollSourceDefect` satırları. Soy zinciri
// gerekmez (gözlem ham topun kendisindedir) → fason birleştirmesinden etkilenmez, "Makinesi
// bilinmiyor" satırında yoktur (`null`). Sonraki aşama hatalarıyla (`hata*`) TOPLANMAZ.
//
// Yalnız okur (`services/reports/`). Ağır kısım tek `$queryRaw` (özyinelemeli CTE, N+1 yok).
// =============================================================================

import { Prisma } from "@prisma/client";
import prisma from "../../lib/prisma";
import type { DateRange } from "./_shared";
import type { Secenek, Secenekler } from "./_secenekler";
import { pctOf } from "./_breakdown";
import { SOURCE_MACHINE_ENTRY_SOURCES } from "../../constants/roll-source-machine";
import { SELECTABLE_SOURCE_MACHINE_WHERE, compareMachineNames } from "../roll-source-machine.service";

export type SourceMachineRowKind = "MACHINE" | "UNSPECIFIED" | "UNKNOWN";

export interface SourceMachineDefectCount {
  /** `DefectType.id`; katalogsuz eski kayıtta `null` (ad snapshot'tan). */
  defectTypeId: string | null;
  ad: string;
  adet: number;
}

export interface SourceMachineQualityRow {
  kind: SourceMachineRowKind;
  machineId: string | null;
  machineCode: string | null;
  /** Makine adı; `UNSPECIFIED` → "Belirtilmemiş", `UNKNOWN` → "Makinesi bilinmiyor". */
  ad: string;
  /** Makine pasifse `false` (geçmiş yine görünür); makinesiz satırlarda `null`. */
  aktif: boolean | null;
  /** Dönemde doğan ham top adedi — `UNKNOWN` satırda `null` (o satırın kendi kohortu yok). */
  hamTop: number | null;
  /** Ham topların giriş metresi toplamı (`initialQty`, 3 ondalık) — `UNKNOWN`da `null`. */
  girisMetre: number | null;
  /** Hata bulunan top sayısı (birim: tek köklü hatada HAM top, çok köklüde hatanın bulunduğu doğan top). */
  hataliTop: number;
  /** `RollError` satır sayısı. */
  hataAdedi: number;
  /** % — hataliTop / hamTop × 100, 1 ondalık; hamTop 0 ya da `UNKNOWN` → `null`. */
  hataOrani: number | null;
  hataTipleri: SourceMachineDefectCount[];
  /** KK1 GÖZLEMİ — en az bir aktif KK1 sorunu işaretlenmiş kohort ham topu; `UNKNOWN`da `null`. */
  kk1SorunluTop: number | null;
  /** Aktif `RollSourceDefect` satır sayısı (top başına ≤ 5); `UNKNOWN`da `null`. */
  kk1SorunAdedi: number | null;
  /** % — kk1SorunluTop / hamTop × 100, 1 ondalık; hamTop 0 ya da `UNKNOWN` → `null`. */
  kk1SorunOrani: number | null;
  /** Tip kırılımı (adet azalan); ad = tipin GÜNCEL adı (katalogsuzsa kayıt anı kopyası). */
  kk1SorunKirilimi: SourceMachineDefectCount[];
}

export interface SourceMachineQualityReport {
  satirlar: SourceMachineQualityRow[];
  ozet: {
    hamTop: number; girisMetre: number; hataliTop: number; hataAdedi: number; hataOrani: number | null;
    kk1SorunluTop: number; kk1SorunAdedi: number; kk1SorunOrani: number | null;
  };
  secenekler: Secenekler;
}

const RAW_SOURCES_SQL = Prisma.join(SOURCE_MACHINE_ENTRY_SOURCES.map((s) => Prisma.sql`${s}::"RollEntrySource"`));

/** Kohortun TEK where'i — sayım sorgusu ve zincir sorgusu aynı evreni okur. */
function cohortWhere(range: DateRange, sourceMachineId?: string): Prisma.Sql {
  return Prisma.sql`r."entrySource" IN (${RAW_SOURCES_SQL})
    AND r."createdAt" >= ${range.from} AND r."createdAt" <= ${range.to}
    AND r.status <> 'CANCELLED'::"RollStatus"
    ${sourceMachineId ? Prisma.sql`AND r."sourceMachineId" = ${sourceMachineId}::uuid` : Prisma.empty}`;
}

interface CohortRow { machine_id: string | null; ham_top: number; giris_m: string }
interface ErrorRow { kind: SourceMachineRowKind; machine_id: string | null; unit_id: string; defect_type_id: string | null; defect_name: string | null; error_count: number }

async function loadCohort(range: DateRange, sourceMachineId?: string): Promise<CohortRow[]> {
  return prisma.$queryRaw<CohortRow[]>(Prisma.sql`
    SELECT r."sourceMachineId"::text AS machine_id, COUNT(*)::int AS ham_top, COALESCE(SUM(r."initialQty"), 0)::text AS giris_m
    FROM rolls r WHERE ${cohortWhere(range, sourceMachineId)}
    GROUP BY 1`);
}

interface Kk1Row { machine_id: string | null; is_total: boolean; defect_type_id: string | null; defect_name: string | null; adet: number; top: number }

/**
 * KK1 SORUN GÖZLEMİ — kohortun AKTİF `RollSourceDefect` satırları, makine × tip + makine toplamı
 * (GROUPING SETS; toplam satırında `top` = DISTINCT ham top). Soy zinciri YOK: gözlem ham topun
 * kendisine yazılır. Yol: kohort `rolls_entrySource_createdAt_idx` → `roll_source_defects_active_uq`
 * (ön ek `rollId`, partial = yalnız aktif satır).
 */
export function kk1ObservationsSql(range: DateRange, sourceMachineId?: string): Prisma.Sql {
  return Prisma.sql`
    SELECT r."sourceMachineId"::text AS machine_id,
      GROUPING(s."defectTypeId") = 1 AS is_total,
      s."defectTypeId"::text AS defect_type_id,
      MAX(COALESCE(dt.name, s."defectName")) AS defect_name,
      COUNT(*)::int AS adet,
      COUNT(DISTINCT s."rollId")::int AS top
    FROM rolls r
    JOIN roll_source_defects s ON s."rollId" = r.id AND s."revokedAt" IS NULL
    LEFT JOIN defect_types dt ON dt.id = s."defectTypeId"
    WHERE ${cohortWhere(range, sourceMachineId)}
    GROUP BY GROUPING SETS ((r."sourceMachineId", s."defectTypeId"), (r."sourceMachineId"))`;
}

async function loadKk1Observations(range: DateRange, sourceMachineId?: string): Promise<Kk1Row[]> {
  return prisma.$queryRaw<Kk1Row[]>(kk1ObservationsSql(range, sourceMachineId));
}

/** Kohort + soyu → hatalar → hatalı topun ham kökleri → atıf. Satır başına (kova, birim, hata tipi) adet. */
export async function loadAttributedErrors(range: DateRange, sourceMachineId?: string): Promise<ErrorRow[]> {
  return prisma.$queryRaw<ErrorRow[]>(attributedErrorsSql(range, sourceMachineId));
}

/** Atıf sorgusunun kendisi — bekçi aynı SQL'i `EXPLAIN ANALYZE` ile ölçer (kopya yok). */
export function attributedErrorsSql(range: DateRange, sourceMachineId?: string): Prisma.Sql {
  return Prisma.sql`
    WITH RECURSIVE
    cohort AS (SELECT r.id FROM rolls r WHERE ${cohortWhere(range, sourceMachineId)}),
    down(id) AS (
      SELECT id FROM cohort
      UNION
      SELECT e.child_id FROM down d
      CROSS JOIN LATERAL (
        SELECT c.id AS child_id FROM rolls c WHERE c."parentRollId" = d.id
        UNION ALL
        SELECT b.id FROM subcontractor_receipt_items ri
          JOIN subcontractor_receipts sr ON sr.id = ri."receiptId" AND sr."cancelledAt" IS NULL
          JOIN rolls b ON b."parentReceiptId" = ri."receiptId"
        WHERE ri."newRollId" = d.id
      ) e
    ),
    errs AS (
      SELECT e."rollId" AS roll_id, e."defectTypeId" AS defect_type_id, COALESCE(dt.name, e."errorType") AS defect_name
      FROM down d JOIN roll_errors e ON e."rollId" = d.id
      LEFT JOIN defect_types dt ON dt.id = e."defectTypeId"
    ),
    up(err_roll, anc) AS (
      SELECT DISTINCT roll_id, roll_id FROM errs
      UNION
      SELECT u.err_roll, p.pid FROM up u
      JOIN rolls a ON a.id = u.anc
      CROSS JOIN LATERAL (
        SELECT a."parentRollId" AS pid WHERE a."parentRollId" IS NOT NULL
        UNION ALL
        SELECT ri."newRollId" FROM subcontractor_receipt_items ri
          JOIN subcontractor_receipts sr ON sr.id = ri."receiptId" AND sr."cancelledAt" IS NULL
        WHERE ri."receiptId" = a."parentReceiptId"
      ) p
    ),
    roots AS (
      SELECT u.err_roll, a.id AS root_id, a."entrySource", a."sourceMachineId"
      FROM up u JOIN rolls a ON a.id = u.anc
      WHERE a."parentRollId" IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM subcontractor_receipt_items ri
          JOIN subcontractor_receipts sr ON sr.id = ri."receiptId" AND sr."cancelledAt" IS NULL
          WHERE ri."receiptId" = a."parentReceiptId")
    ),
    attr AS (
      SELECT err_roll,
        COUNT(*) AS n_roots,
        bool_and("entrySource" IN (${RAW_SOURCES_SQL})) AS all_raw,
        COUNT(DISTINCT COALESCE("sourceMachineId"::text, '-')) AS n_bucket,
        MAX("sourceMachineId"::text) AS machine_id,
        MIN(root_id::text) AS one_root
      FROM roots GROUP BY err_roll
    )
    SELECT
      CASE WHEN NOT a.all_raw OR a.n_bucket > 1 THEN 'UNKNOWN' WHEN a.machine_id IS NULL THEN 'UNSPECIFIED' ELSE 'MACHINE' END AS kind,
      CASE WHEN a.all_raw AND a.n_bucket = 1 THEN a.machine_id END AS machine_id,
      CASE WHEN a.n_roots = 1 THEN a.one_root ELSE x.roll_id::text END AS unit_id,
      x.defect_type_id::text AS defect_type_id,
      x.defect_name,
      COUNT(*)::int AS error_count
    FROM errs x JOIN attr a ON a.err_roll = x.roll_id
    GROUP BY 1, 2, 3, 4, 5`;
}

const UNSPECIFIED_LABEL = "Belirtilmemiş";
const UNKNOWN_LABEL = "Makinesi bilinmiyor";
const NO_DEFECT_TYPE_LABEL = "Tipi belirtilmemiş";

interface Bucket {
  hamTop: number; girisMetre: Prisma.Decimal; units: Set<string>; hataAdedi: number; tipler: Map<string, SourceMachineDefectCount>;
  kk1Top: number; kk1Adet: number; kk1Tipler: SourceMachineDefectCount[];
}

const bucketKey = (kind: SourceMachineRowKind, machineId: string | null): string => (kind === "MACHINE" ? `M:${machineId}` : kind);
const newBucket = (): Bucket => ({
  hamTop: 0, girisMetre: new Prisma.Decimal(0), units: new Set(), hataAdedi: 0, tipler: new Map(),
  kk1Top: 0, kk1Adet: 0, kk1Tipler: [],
});
const byCountThenName = (x: SourceMachineDefectCount, y: SourceMachineDefectCount) => y.adet - x.adet || x.ad.localeCompare(y.ad, "tr-TR");

function foldKk1(buckets: Map<string, Bucket>, rows: Kk1Row[]): void {
  for (const k of rows) {
    const key = k.machine_id ? bucketKey("MACHINE", k.machine_id) : "UNSPECIFIED";
    const b = buckets.get(key) ?? newBucket();
    buckets.set(key, b);
    if (k.is_total) {
      b.kk1Top = k.top;
      b.kk1Adet = k.adet;
    } else {
      b.kk1Tipler.push({ defectTypeId: k.defect_type_id, ad: k.defect_name ?? NO_DEFECT_TYPE_LABEL, adet: k.adet });
    }
  }
}

function foldErrors(buckets: Map<string, Bucket>, errors: ErrorRow[]): void {
  for (const e of errors) {
    const key = bucketKey(e.kind, e.machine_id);
    const b = buckets.get(key) ?? newBucket();
    buckets.set(key, b);
    b.units.add(e.unit_id);
    b.hataAdedi += e.error_count;
    const tipKey = e.defect_type_id ?? `ad:${e.defect_name ?? ""}`;
    const t = b.tipler.get(tipKey) ?? { defectTypeId: e.defect_type_id, ad: e.defect_name ?? NO_DEFECT_TYPE_LABEL, adet: 0 };
    t.adet += e.error_count;
    b.tipler.set(tipKey, t);
  }
}

type MachineInfo = { id: string; code: string; name: string; isActive: boolean };

async function loadMachines(ids: string[], includePool: boolean): Promise<MachineInfo[]> {
  const where: Prisma.MachineWhereInput = includePool ? { OR: [{ id: { in: ids } }, SELECTABLE_SOURCE_MACHINE_WHERE] } : { id: { in: ids } };
  const rows = await prisma.machine.findMany({ where, select: { id: true, code: true, name: true, isActive: true } });
  return rows.sort((a, b) => compareMachineNames(a.name, b.name));
}

function toRow(kind: SourceMachineRowKind, b: Bucket, m: MachineInfo | null): SourceMachineQualityRow {
  const hasCohort = kind !== "UNKNOWN";
  return {
    kind,
    machineId: m?.id ?? null,
    machineCode: m?.code ?? null,
    ad: m?.name ?? (kind === "UNSPECIFIED" ? UNSPECIFIED_LABEL : UNKNOWN_LABEL),
    aktif: m ? m.isActive : null,
    hamTop: hasCohort ? b.hamTop : null,
    girisMetre: hasCohort ? Number(b.girisMetre.toFixed(3)) : null,
    hataliTop: b.units.size,
    hataAdedi: b.hataAdedi,
    hataOrani: hasCohort && b.hamTop > 0 ? pctOf(b.units.size, b.hamTop) : null,
    hataTipleri: [...b.tipler.values()].sort(byCountThenName),
    kk1SorunluTop: hasCohort ? b.kk1Top : null,
    kk1SorunAdedi: hasCohort ? b.kk1Adet : null,
    kk1SorunOrani: hasCohort && b.hamTop > 0 ? pctOf(b.kk1Top, b.hamTop) : null,
    kk1SorunKirilimi: [...b.kk1Tipler].sort(byCountThenName),
  };
}

/**
 * Rapor gövdesi. `sourceMachineId` verilirse kohort o makineye daralır: satırlar o makine + (varsa)
 * "Makinesi bilinmiyor" (kökleri bu makineyi de içeren karışık fason hataları); "Belirtilmemiş" düşer.
 */
export async function getSourceMachineQuality(range: DateRange, opts: { sourceMachineId?: string } = {}): Promise<SourceMachineQualityReport> {
  const cohort = await loadCohort(range, opts.sourceMachineId);
  const errors = await loadAttributedErrors(range, opts.sourceMachineId);
  const kk1 = await loadKk1Observations(range, opts.sourceMachineId);

  const buckets = new Map<string, Bucket>();
  for (const c of cohort) {
    const key = c.machine_id ? bucketKey("MACHINE", c.machine_id) : "UNSPECIFIED";
    const b = buckets.get(key) ?? newBucket();
    b.hamTop += c.ham_top;
    b.girisMetre = b.girisMetre.plus(c.giris_m);
    buckets.set(key, b);
  }
  foldErrors(buckets, errors);
  foldKk1(buckets, kk1);

  // Seçici kaynağı süzgeçten BAĞIMSIZ: havuz + pencerede görülen makineler (süzgeçliyse kohort bir kez daha süzgeçsiz).
  const windowIds = (opts.sourceMachineId ? await loadCohort(range) : cohort).flatMap((c) => (c.machine_id ? [c.machine_id] : []));
  const seenIds = [...buckets.keys()].filter((k) => k.startsWith("M:")).map((k) => k.slice(2));
  const machines = await loadMachines([...new Set([...windowIds, ...seenIds])], true);

  const rows: SourceMachineQualityRow[] = [];
  for (const m of machines) {
    if (opts.sourceMachineId && m.id !== opts.sourceMachineId) continue;
    rows.push(toRow("MACHINE", buckets.get(bucketKey("MACHINE", m.id)) ?? newBucket(), m));
  }
  if (!opts.sourceMachineId) rows.push(toRow("UNSPECIFIED", buckets.get("UNSPECIFIED") ?? newBucket(), null));
  const unknown = buckets.get("UNKNOWN");
  if (unknown) rows.push(toRow("UNKNOWN", unknown, null));

  const rawRolls = rows.reduce((s, r) => s + (r.hamTop ?? 0), 0);
  const entryMeters = Number(cohort.reduce((s, c) => s.plus(c.giris_m), new Prisma.Decimal(0)).toFixed(3));
  const defectiveRolls = rows.reduce((s, r) => s + r.hataliTop, 0);
  const defectCount = rows.reduce((s, r) => s + r.hataAdedi, 0);
  const kk1Rolls = rows.reduce((s, r) => s + (r.kk1SorunluTop ?? 0), 0);
  const kk1Count = rows.reduce((s, r) => s + (r.kk1SorunAdedi ?? 0), 0);
  const options: Secenek[] = machines.map((m) => ({ id: m.id, ad: m.name, kod: m.code }));
  return {
    satirlar: rows,
    ozet: {
      hamTop: rawRolls,
      girisMetre: entryMeters,
      hataliTop: defectiveRolls,
      hataAdedi: defectCount,
      hataOrani: rawRolls > 0 ? pctOf(defectiveRolls, rawRolls) : null,
      kk1SorunluTop: kk1Rolls,
      kk1SorunAdedi: kk1Count,
      kk1SorunOrani: rawRolls > 0 ? pctOf(kk1Rolls, rawRolls) : null,
    },
    secenekler: { sourceMachineId: options },
  };
}
