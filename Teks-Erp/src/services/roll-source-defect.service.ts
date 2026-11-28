// =============================================================================
// KK1 SORUN GÖZLEMİ — yazma kapısı · doğumda yazım · düzeltme (2026-11-28)
// =============================================================================
// Soru: "bu ham top KK1'e geldiğinde operatör hangi sorunları gördü?" — `RollSourceDefect`.
// `RollError` DEĞİLDİR: metresi yoktur, Tambur kararına (`isProcessed`) ve mutabakata girmez; yalnız
// kaynak makine kalite raporu okur. Gözlem beyanıdır → fiziksel silme YOK, düzeltmede kaldırılan
// satır `revokedAt` ile damgalanır (defter.md ticari pivot kuralı; aktif tekillik partial unique).
//
// Yazma kapısı tek (`resolveSourceDefectTypesTx`): tip var ∧ aktif, değilse 400
// `SOURCE_DEFECT_INVALID`. KK1 girişi onu tx içinde barkod sayacından ÖNCE çağırır (red boşluk
// bırakmaz, top doğmaz); düzeltme ucu yalnız YENİ eklenen tipleri doğrular (pasife alınmış tipin
// eski gözlemi korunur).
// =============================================================================

import type { Prisma } from "@prisma/client";

import prisma from "../lib/prisma";
import { AppError } from "../utils/app-error";
import { ApiResponse } from "../types/api.types";
import { AuditService } from "./audit.service";
import { canDeclareSourceMachine } from "../constants/roll-source-machine";

type Db = Prisma.TransactionClient | typeof prisma;

/** Aktif (damgasız) gözlem yüklemi — detay, rapor ve replay aynı yüklemi okur. */
export const ACTIVE_SOURCE_DEFECT = { revokedAt: null } as const satisfies Prisma.RollSourceDefectWhereInput;

export interface SourceDefectType { id: string; name: string }

/** Yanıt şekli (top detayı + düzeltme ucu): `[{ defectTypeId, ad }]`, ada göre. */
export interface SourceDefectView { defectTypeId: string; ad: string }

export function toSourceDefectView(rows: Array<{ defectTypeId: string; defectName: string }>): SourceDefectView[] {
  return rows
    .map((r) => ({ defectTypeId: r.defectTypeId, ad: r.defectName }))
    .sort((a, b) => a.ad.localeCompare(b.ad, "tr-TR") || (a.defectTypeId < b.defectTypeId ? -1 : 1));
}

/**
 * Yazma kapısı: her id için hata tipi var ∧ aktif. Değilse Türkçe 400 `SOURCE_DEFECT_INVALID`
 * (`details.defectTypeIds` = reddedilenler). Dönüş girdi sırasında `{id, name}` (ad snapshot'ı için).
 */
export async function resolveSourceDefectTypesTx(db: Db, ids: readonly string[]): Promise<SourceDefectType[]> {
  if (ids.length === 0) return [];
  const rows = await db.defectType.findMany({ where: { id: { in: [...ids] } }, select: { id: true, name: true, isActive: true } });
  const byId = new Map(rows.map((r) => [r.id, r]));
  const bad = ids.filter((id) => !byId.get(id)?.isActive);
  if (bad.length > 0) {
    const missing = bad.some((id) => !byId.has(id));
    throw AppError.badRequest(
      missing
        ? "Seçilen sorunlardan biri bulunamadı. Sorun listesini yenileyip tekrar seçin."
        : `Seçilen sorun pasif: ${bad.map((id) => byId.get(id)?.name).join(", ")}. Sorun listesini yenileyip tekrar seçin.`,
      { code: "SOURCE_DEFECT_INVALID", defectTypeIds: bad },
    );
  }
  return ids.map((id) => ({ id, name: byId.get(id)!.name }));
}

/** Doğumda / düzeltmede yeni gözlem satırları (tx içinde, top kilitliyken). */
export async function writeSourceDefectsTx(db: Db, rollId: string, types: readonly SourceDefectType[], userId: string | null): Promise<void> {
  if (types.length === 0) return;
  await db.rollSourceDefect.createMany({
    data: types.map((t) => ({ rollId, defectTypeId: t.id, defectName: t.name.slice(0, 100), createdById: userId })),
  });
}

/**
 * PUT /api/rolls/:id/source-defects — sonradan DÜZELTME: aktif gözlem kümesini verilen kümeyle
 * değiştirir. Kaldırılan tip DAMGALANIR (`revokedAt`/`revokedById`, satır kalır), eklenen tip yeni
 * satırdır; aynı küme no-op. Kapsam kaynak makineyle aynı (ham top, iptal hariç, statüden bağımsız).
 * Top satırı `FOR UPDATE` ile kilitlenir — eşzamanlı iki düzeltme sıraya girer.
 */
export async function replaceRollSourceDefects(
  rollId: string,
  input: { defectTypeIds: string[]; reason: string },
  userId?: string,
): Promise<ApiResponse<{ id: string; barcode: string | null; sourceDefects: SourceDefectView[]; changed: boolean }>> {
  const outcome = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string; barcode: string | null; entrySource: string; status: string }>>`
      SELECT id, barcode, "entrySource"::text AS "entrySource", status::text AS status
      FROM rolls WHERE id = ${rollId}::uuid FOR UPDATE`;
    const roll = locked[0];
    if (!roll) throw AppError.notFound("Top bulunamadı");
    if (!canDeclareSourceMachine(roll.entrySource as Parameters<typeof canDeclareSourceMachine>[0])) {
      throw AppError.badRequest("Bu top KK1 ham girişiyle doğmadı — KK1 sorun gözlemi yalnız ham topta tutulur.", { code: "SOURCE_DEFECT_NOT_APPLICABLE" });
    }
    if (roll.status === "CANCELLED") throw AppError.badRequest("İptal edilmiş topun KK1 sorunları düzeltilemez.");

    const active = await tx.rollSourceDefect.findMany({ where: { rollId, ...ACTIVE_SOURCE_DEFECT }, select: { defectTypeId: true, defectName: true } });
    const wanted = new Set(input.defectTypeIds);
    const current = new Set(active.map((a) => a.defectTypeId));
    const removed = active.filter((a) => !wanted.has(a.defectTypeId)).map((a) => a.defectTypeId);
    const addedIds = input.defectTypeIds.filter((id) => !current.has(id));
    if (removed.length === 0 && addedIds.length === 0) return { roll, before: active, after: active, changed: false as const };

    const added = await resolveSourceDefectTypesTx(tx, addedIds);
    if (removed.length > 0) {
      // DAMGA — satır silinmez (gözlem beyanının tarihçesi). Yüklem `revokedAt: null` + kilit altında.
      await tx.rollSourceDefect.updateMany({
        where: { rollId, defectTypeId: { in: removed }, ...ACTIVE_SOURCE_DEFECT },
        data: { revokedAt: new Date(), revokedById: userId ?? null },
      });
    }
    await writeSourceDefectsTx(tx, rollId, added, userId ?? null);
    const after = [
      ...active.filter((a) => wanted.has(a.defectTypeId)),
      ...added.map((t) => ({ defectTypeId: t.id, defectName: t.name })),
    ];
    return { roll, before: active, after, changed: true as const };
  });

  if (outcome.changed) {
    await AuditService.log({
      userId,
      action: "UPDATE",
      tableName: "ROLL",
      recordId: rollId,
      oldData: { sourceDefectTypeIds: outcome.before.map((d) => d.defectTypeId) },
      newData: { sourceDefectTypeIds: input.defectTypeIds, reason: input.reason },
    });
  }
  return {
    success: true,
    data: { id: rollId, barcode: outcome.roll.barcode, sourceDefects: toSourceDefectView(outcome.after), changed: outcome.changed },
    message: outcome.changed ? "KK1 sorunları düzeltildi" : "KK1 sorunları zaten bu değerde",
  };
}
