// =============================================================================
// ÇIKAN TOP — DONMUŞ ÇIKIŞ KAYDI (metre · tarih · kalite)
// =============================================================================
// "Bu top iş emrinden çıktığında kaç metre / hangi kalite / ne zaman idi?" sorusu
// topun BUGÜNKÜ alanlarından cevaplanmaz (kesim, düzeltme, iade onları değiştirir).
// Ölçülen kaynaklar (2026-12-03) ve değişmezlik gerekçesi:
//   • METRE + TARİH → stok defterinin ÜRETİMDEN DEPOYA giriş satırı
//     (`WarehouseMovement` PRODUCTION · from boş · to dolu · ters kayıt değil ·
//     terslenmemiş). Defter append-only ve `defter_block_tamper` mühürlüdür; giriş
//     ölçümü düzeltmesi (`postEntryCorrectionTx`) ve aşım AYRI satır (ADJUST) yazar,
//     bu satıra dokunmaz. `Roll.initialQty` BU YÜZDEN kaynak değildir: ölçüm
//     düzeltmesi onu yeniden yazar, aşım büyütür.
//     Satır yoksa (fire çocuğu — stok dışına doğar; defter öncesi eski top) sırayla
//     ilk kapanış künyesi kalemi (`producedQtyM`), o da yoksa `initialQty` (kaynak
//     `TOP` diye beyan edilir).
//   • KALİTE + EN → sırayla (2026-12-03, İş 3):
//     ① `Roll.exitQualityGrade`/`exitWidth` — çıkış anında BİR KEZ yazılan donmuş
//       kolonlar (`roll-exit-freeze.helper`; kaynak `CIKIS`). Açık iş emrinde de
//       "Kalite: 1.K → A1" / "En: 330 → 320" kurulur.
//     ② kolon boşsa (kolon öncesi eski top, doldurma betiği koşmadı) iş emrinin İLK
//       kapanış künyesi (en düşük sürüm; kaynak `KUNYE`).
//     ③ o da yoksa topun güncel kalitesi (kaynak `CANLI`) — "değişti" cümlesi kurulmaz.
//     Kalite düzeltmesi yalnız topun canlı kolonunu yazar; audit karar kaynağı değildir.
// =============================================================================
import { Prisma, QualityGradeRole, RollEntrySource, WarehouseEventType, type PrismaClient } from "@prisma/client";
import { gradeRoleOf, qualityRolesWhere } from "./ready-roll.helper";
import type { QualityRoles } from "./quality-role.helper";
import { MOVEMENT_ASC } from "./warehouse-ledger.helper";

type ReadDb = PrismaClient | Prisma.TransactionClient;

export type ExitQtySource = "DEFTER" | "KUNYE" | "TOP";
/** `CIKIS` = topun donmuş çıkış kolonu · `KUNYE` = ilk kapanış künyesi · `CANLI` = güncel kalite (izi yok). */
export type ExitQualitySource = "CIKIS" | "KUNYE" | "CANLI";
export const OUTPUT_QUALITY_KEYS = ["FIRST", "SECOND", "SCRAP", "OTHER"] as const;
export type OutputQualityKey = (typeof OUTPUT_QUALITY_KEYS)[number];
const ROLE_KEYS: QualityGradeRole[] = [QualityGradeRole.FIRST, QualityGradeRole.SECOND, QualityGradeRole.SCRAP];

/** İlk kapanış künyesindeki kalem (rollId → donmuş kalite + üretim metresi + en). */
export interface FrozenLine {
  qualityGrade: string | null;
  producedQtyM: Prisma.Decimal;
  /** Kapanıştaki en (cm) — çıkış kolonu boş eski topun yedek kaynağı. */
  width: Prisma.Decimal | null;
}

/** İş emrinin künyelerinden her top için EN ESKİ sürümdeki kalemi döner. */
export async function loadFirstCloseLines(db: ReadDb, workOrderId: string): Promise<Map<string, FrozenLine>> {
  const snaps = await db.workOrderCloseSnapshot.findMany({
    where: { workOrderId },
    orderBy: { version: "asc" },
    select: { lines: { select: { rollId: true, qualityGrade: true, producedQtyM: true, width: true } } },
  });
  const out = new Map<string, FrozenLine>();
  for (const s of snaps) {
    for (const l of s.lines) {
      if (!out.has(l.rollId)) out.set(l.rollId, { qualityGrade: l.qualityGrade, producedQtyM: l.producedQtyM, width: l.width });
    }
  }
  return out;
}

/** Üretimden depoya giriş satırı (terslenmemiş, en son) — rollId → {qty, at}. */
export async function loadExitLedgerRows(
  db: ReadDb,
  rollIds: string[],
): Promise<Map<string, { qty: Prisma.Decimal; at: Date }>> {
  if (rollIds.length === 0) return new Map();
  const rows = await db.warehouseMovement.findMany({
    where: {
      rollId: { in: rollIds },
      eventType: WarehouseEventType.PRODUCTION,
      fromWarehouseId: null,
      toWarehouseId: { not: null },
      reversesMovementId: null,
      reversedBy: { none: {} },
    },
    orderBy: MOVEMENT_ASC,
    select: { rollId: true, qty: true, createdAt: true },
  });
  const out = new Map<string, { qty: Prisma.Decimal; at: Date }>();
  // Artan sıra → son yazan kazanır: yeniden çıkışta (geri taşınıp tekrar biten top) en son çıkış.
  for (const r of rows) out.set(r.rollId, { qty: r.qty, at: r.createdAt });
  return out;
}

export interface ExitRollInput {
  id: string;
  entrySource: RollEntrySource;
  initialQty: Prisma.Decimal;
  qualityGrade: string | null;
  createdAt: Date;
  finalizedAt: Date | null;
  /** Donmuş çıkış kolonu: NULL = donmamış, '' = çıkışta kalitesiz (bkz. `roll-exit-freeze.helper`). */
  exitQualityGrade: string | null;
  exitWidth: Prisma.Decimal | null;
}

export interface ExitRecord {
  at: Date;
  qtyM: number;
  qtySource: ExitQtySource;
  qualityCode: string | null;
  qualitySource: ExitQualitySource;
  /** Donmuş çıkış eni — çıkış kolonundan, yoksa künyeden; ikisi de yoksa null (izi yok). */
  frozenWidth: number | null;
}

/**
 * Çıkış kalitesi KODU + kaynağı — TEK kural (satır, özet ve seçenek sayıları bunu çağırır):
 * ① donmuş kolon (`CIKIS`) → ② ilk kapanış künyesi (`KUNYE`) → ③ güncel kalite (`CANLI`).
 * '' (çıkışta kalitesiz) dışarıya null olarak verilir; rolü yine 1. kalitedir.
 */
export function exitQualityCodeOf(
  r: { id: string; qualityGrade: string | null; exitQualityGrade: string | null },
  frozen: Map<string, FrozenLine>,
): { code: string | null; source: ExitQualitySource } {
  if (r.exitQualityGrade !== null) return { code: r.exitQualityGrade || null, source: "CIKIS" };
  const line = frozen.get(r.id);
  if (line) return { code: line.qualityGrade, source: "KUNYE" };
  return { code: r.qualityGrade, source: "CANLI" };
}

export function resolveExit(
  r: ExitRollInput,
  ledger: Map<string, { qty: Prisma.Decimal; at: Date }>,
  frozen: Map<string, FrozenLine>,
): ExitRecord {
  const led = ledger.get(r.id);
  const line = frozen.get(r.id);
  const qtySource: ExitQtySource = led ? "DEFTER" : line ? "KUNYE" : "TOP";
  const qty = led?.qty ?? line?.producedQtyM ?? r.initialQty;
  // Kesimle doğan top doğduğu an çıkar (createdAt değişmez); diğer dalda finalize damgası.
  const fallbackAt = r.entrySource === RollEntrySource.TAMBUR_SPLIT ? r.createdAt : (r.finalizedAt ?? r.createdAt);
  const quality = exitQualityCodeOf(r, frozen);
  // En: kolon donmuşsa (işaret = exitQualityGrade dolu) çıkış kolonundan — o an en yoksa null;
  // donmamışsa künyeden.
  const width = quality.source === "CIKIS" ? r.exitWidth : (line?.width ?? null);
  return {
    at: led?.at ?? fallbackAt,
    qtyM: Number(qty),
    qtySource,
    qualityCode: quality.code,
    qualitySource: quality.source,
    frozenWidth: width != null ? Number(width) : null,
  };
}

/** Kalite kodu → süzgeç anahtarı (rolsüz/bilinmeyen kod = OTHER). */
export function qualityKeyOf(code: string | null | undefined, roles: QualityRoles): OutputQualityKey {
  const role = gradeRoleOf(code, roles);
  return role ?? "OTHER";
}

/** Ekran etiketi: 1. kalite "1.K", diğerleri katalog kodu. */
export function qualityLabelOf(code: string | null | undefined, roles: QualityRoles): string {
  return qualityKeyOf(code, roles) === "FIRST" ? "1.K" : (code ?? "—");
}

const codesFor = (roles: QualityRoles, rs: QualityGradeRole[]): string[] => rs.flatMap((r) => roles.codesOf(r));

/** Seçilen kalite anahtarları — topun GÜNCEL kalitesi üzerinden Prisma yüklemi. */
function liveQualityWhere(keys: OutputQualityKey[], roles: QualityRoles): Prisma.RollWhereInput {
  const picked = ROLE_KEYS.filter((k) => keys.includes(k as OutputQualityKey));
  const ors: Prisma.RollWhereInput[] = [];
  if (picked.length > 0) ors.push(qualityRolesWhere(picked, codesFor(roles, picked)));
  if (keys.includes("OTHER")) ors.push({ NOT: qualityRolesWhere(ROLE_KEYS, codesFor(roles, ROLE_KEYS)) });
  return ors.length === 1 ? ors[0]! : { OR: ors };
}

/**
 * Seçilen kalite anahtarları — DONMUŞ çıkış kolonu üzerinden (`qualityKeyOf` ikizi:
 * '' = 1. kalite, katalogda rolsüz/bilinmeyen kod = OTHER). Yalnız kolonu dolu topları tutar.
 */
function columnQualityWhere(keys: OutputQualityKey[], roles: QualityRoles): Prisma.RollWhereInput {
  const picked = ROLE_KEYS.filter((k) => keys.includes(k as OutputQualityKey));
  const codes = codesFor(roles, picked);
  if (picked.includes(QualityGradeRole.FIRST)) codes.push("");
  const ors: Prisma.RollWhereInput[] = [];
  if (codes.length > 0) ors.push({ exitQualityGrade: { in: codes } });
  // OTHER: dolu ama hiçbir rolün kodu değil ('' her zaman listede → `notIn` boş değil).
  if (keys.includes("OTHER")) {
    ors.push({ AND: [{ exitQualityGrade: { not: null } }, { exitQualityGrade: { notIn: [...codesFor(roles, ROLE_KEYS), ""] } }] });
  }
  if (ors.length === 0) return { id: { in: [] } };
  return ors.length === 1 ? ors[0]! : { OR: ors };
}

/**
 * ÇIKIŞ KALİTESİ süzgeci — `exitQualityCodeOf` ile AYNI sıra: donmuş kolonu dolu top
 * kolonla, değilse künyede donmuş top künyeyle, diğerleri güncel kaliteyle süzülür.
 * Boş seçim = hiçbir top.
 */
export function exitQualityWhere(
  keys: OutputQualityKey[],
  roles: QualityRoles,
  frozen: Map<string, FrozenLine>,
): Prisma.RollWhereInput {
  if (keys.length === 0) return { id: { in: [] } };
  const frozenIds = [...frozen.keys()];
  const live = liveQualityWhere(keys, roles);
  let legacy: Prisma.RollWhereInput = live;
  if (frozenIds.length > 0) {
    const frozenHit = frozenIds.filter((id) => keys.includes(qualityKeyOf(frozen.get(id)!.qualityGrade, roles)));
    const ors: Prisma.RollWhereInput[] = [{ AND: [{ id: { notIn: frozenIds } }, live] }];
    if (frozenHit.length > 0) ors.push({ id: { in: frozenHit } });
    legacy = { OR: ors };
  }
  return {
    OR: [
      { AND: [{ exitQualityGrade: { not: null } }, columnQualityWhere(keys, roles)] },
      { AND: [{ exitQualityGrade: null }, legacy] },
    ],
  };
}
