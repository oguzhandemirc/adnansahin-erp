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
//   • KALİTE → çıkış anının kalitesini tutan bir DEFTER YOK (kalite düzeltmesi
//     yalnız topun kolonunu yazar, izi audit'tedir ve audit karar kaynağı değildir).
//     Donmuş tek kayıt kapanış künyesidir: top iş emrinin İLK kapanış künyesinde
//     (en düşük sürüm) yer alıyorsa kalite oradan, yoksa topun güncel kalitesi
//     (kaynak `CANLI`) — o durumda "kalite değişti" cümlesi kurulamaz (izi yok).
// =============================================================================
import { Prisma, QualityGradeRole, RollEntrySource, WarehouseEventType, type PrismaClient } from "@prisma/client";
import { gradeRoleOf, qualityRolesWhere } from "./ready-roll.helper";
import type { QualityRoles } from "./quality-role.helper";

type ReadDb = PrismaClient | Prisma.TransactionClient;

export type ExitQtySource = "DEFTER" | "KUNYE" | "TOP";
export type ExitQualitySource = "KUNYE" | "CANLI";
export const OUTPUT_QUALITY_KEYS = ["FIRST", "SECOND", "SCRAP", "OTHER"] as const;
export type OutputQualityKey = (typeof OUTPUT_QUALITY_KEYS)[number];
const ROLE_KEYS: QualityGradeRole[] = [QualityGradeRole.FIRST, QualityGradeRole.SECOND, QualityGradeRole.SCRAP];

/** İlk kapanış künyesindeki kalem (rollId → donmuş kalite + üretim metresi + en). */
export interface FrozenLine {
  qualityGrade: string | null;
  producedQtyM: Prisma.Decimal;
  /** Kapanıştaki en (cm). Açık iş emrinde donmuş en kaynağı YOK → "En: X → Y" söylenmez. */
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
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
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
}

export interface ExitRecord {
  at: Date;
  qtyM: number;
  qtySource: ExitQtySource;
  qualityCode: string | null;
  qualitySource: ExitQualitySource;
  /** Donmuş çıkış eni — yalnız künyeden; yoksa null (izi yok). */
  frozenWidth: number | null;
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
  return {
    at: led?.at ?? fallbackAt,
    qtyM: Number(qty),
    qtySource,
    qualityCode: line ? line.qualityGrade : r.qualityGrade,
    qualitySource: line ? "KUNYE" : "CANLI",
    frozenWidth: line?.width != null ? Number(line.width) : null,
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

/** Seçilen kalite anahtarları — topun GÜNCEL kalitesi üzerinden Prisma yüklemi. */
function liveQualityWhere(keys: OutputQualityKey[], roles: QualityRoles): Prisma.RollWhereInput {
  const picked = ROLE_KEYS.filter((k) => keys.includes(k as OutputQualityKey));
  const codesFor = (rs: QualityGradeRole[]) => rs.flatMap((r) => roles.codesOf(r));
  const ors: Prisma.RollWhereInput[] = [];
  if (picked.length > 0) ors.push(qualityRolesWhere(picked, codesFor(picked)));
  if (keys.includes("OTHER")) ors.push({ NOT: qualityRolesWhere(ROLE_KEYS, codesFor(ROLE_KEYS)) });
  return ors.length === 1 ? ors[0]! : { OR: ors };
}

/**
 * ÇIKIŞ KALİTESİ süzgeci — künyede donmuş top künyedeki kaliteyle, diğerleri güncel
 * kaliteyle süzülür (`resolveExit` ile aynı kural). Boş seçim = hiçbir top.
 */
export function exitQualityWhere(
  keys: OutputQualityKey[],
  roles: QualityRoles,
  frozen: Map<string, FrozenLine>,
): Prisma.RollWhereInput {
  if (keys.length === 0) return { id: { in: [] } };
  const frozenIds = [...frozen.keys()];
  const live = liveQualityWhere(keys, roles);
  if (frozenIds.length === 0) return live;
  const frozenHit = frozenIds.filter((id) => keys.includes(qualityKeyOf(frozen.get(id)!.qualityGrade, roles)));
  const ors: Prisma.RollWhereInput[] = [{ AND: [{ id: { notIn: frozenIds } }, live] }];
  if (frozenHit.length > 0) ors.push({ id: { in: frozenHit } });
  return { OR: ors };
}
