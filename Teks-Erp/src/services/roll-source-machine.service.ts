// =============================================================================
// TOPUN KAYNAK MAKİNESİ — seçici listesi · yazma kapısı · düzeltme (2026-11-28)
// =============================================================================
// Soru: "bu ham top HANGİ dokuma/örme makinesinden çıktı?" — `Roll.sourceMachineId`.
// `createdMachineId` (girişin yapıldığı KK1 tablet makinesi) başka bir sorudur; ikisi birbirinden
// türetilmez. Seçilebilir makine = AKTİF makine ∧ istasyonu AKTİF ∧ `Station.isRollSource`
// (devere `producesWarpBeam` kalıbı; `StationKind.WEAVING`e bağlanmaz — dokuma modülü kapalı).
//
// Üç birim tek kapıdan geçer (`assertSourceMachineSelectableTx`): KK1 girişi (inventory.service
// tx içinde), düzeltme ucu (burada) ve — yalnız okuyarak — seçici listesi. Kapsam sabiti
// (`SOURCE_MACHINE_ENTRY_SOURCES`) hangi topun beyan edebileceğini söyler.
// =============================================================================

import type { Prisma } from "@prisma/client";

import prisma from "../lib/prisma";
import { AppError } from "../utils/app-error";
import { ApiResponse } from "../types/api.types";
import { AuditService } from "./audit.service";
import { canDeclareSourceMachine } from "../constants/roll-source-machine";

type Db = Prisma.TransactionClient | typeof prisma;

/** Seçilebilir makine kümesinin TEK where'i — liste ve yazma kapısı aynı yüklemi okur. */
export const SELECTABLE_SOURCE_MACHINE_WHERE = {
  isActive: true,
  station: { isActive: true, isRollSource: true },
} as const satisfies Prisma.MachineWhereInput;

export interface SourceMachineOption {
  id: string;
  code: string;
  name: string;
  stationId: string;
  stationName: string;
  /** 1'den başlayan gösterim sırası — ada göre SAYI-DUYARLI ("Tezgah 2" < "Tezgah 10"). */
  sira: number;
}

/** Ada göre sayı-duyarlı sıralama (açık locale — `test_yerel_ayar_bagimliligi`). */
export function compareMachineNames(a: string, b: string): number {
  return a.localeCompare(b, "tr-TR", { numeric: true, sensitivity: "base" }) || (a < b ? -1 : a > b ? 1 : 0);
}

/** GET /api/rolls/source-machines — tablet KK1 seçicisi + panel. Boş liste = havuz tanımlı değil. */
export async function listSourceMachines(): Promise<ApiResponse<SourceMachineOption[]>> {
  const rows = await prisma.machine.findMany({
    where: SELECTABLE_SOURCE_MACHINE_WHERE,
    select: { id: true, code: true, name: true, stationId: true, station: { select: { name: true } } },
  });
  rows.sort((a, b) => compareMachineNames(a.name, b.name) || compareMachineNames(a.station.name, b.station.name));
  return {
    success: true,
    data: rows.map((m, i) => ({ id: m.id, code: m.code, name: m.name, stationId: m.stationId, stationName: m.station.name, sira: i + 1 })),
  };
}

/**
 * Yazma kapısı: makine var ∧ aktif ∧ kaynak havuzu istasyonunda. Değilse Türkçe 400
 * `SOURCE_MACHINE_INVALID` (istemci 4xx'te token'ı yeniler — kesin hata, tekrar denenmez).
 */
export async function assertSourceMachineSelectableTx(db: Db, machineId: string): Promise<void> {
  const m = await db.machine.findUnique({
    where: { id: machineId },
    select: { name: true, isActive: true, station: { select: { name: true, isActive: true, isRollSource: true } } },
  });
  if (!m) {
    throw AppError.badRequest("Seçilen kaynak makine bulunamadı. Makine listesini yenileyip tekrar seçin.", { code: "SOURCE_MACHINE_INVALID", sourceMachineId: machineId });
  }
  if (!m.station.isRollSource) {
    throw AppError.badRequest(`"${m.name}" kaynak makine olarak seçilemez — "${m.station.name}" istasyonu kaynak makine havuzu değil.`, { code: "SOURCE_MACHINE_INVALID", sourceMachineId: machineId });
  }
  if (!m.isActive || !m.station.isActive) {
    throw AppError.badRequest(`"${m.name}" pasif — kaynak makine olarak seçilemez.`, { code: "SOURCE_MACHINE_INVALID", sourceMachineId: machineId });
  }
}

/**
 * PATCH /api/rolls/:id/source-machine — sonradan DÜZELTME (yanlış/eksik seçilmiş makine).
 *
 * Neden ayrı uç (mevcut "nitelik düzelt" `applyManualProperties` DEĞİL): o motor statü kapsamlıdır
 * (fasona gitmiş/tüketilmiş topu reddeder) ve renk alanını TAM liste sayar; kaynak makine ise bir
 * DOĞUM niteliğidir — ham top fasonda tüketildikten sonra da düzeltilebilmeli ki rapor doğru olsun.
 * Satır `FOR UPDATE` ile kilitlenir (eski değer audit'e kilit altında okunur); aynı değer no-op.
 */
export async function correctRollSourceMachine(
  rollId: string,
  input: { sourceMachineId: string | null; reason: string },
  userId?: string,
): Promise<ApiResponse<{ id: string; barcode: string | null; sourceMachineId: string | null; changed: boolean }>> {
  const outcome = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string; barcode: string | null; entrySource: string; status: string; sourceMachineId: string | null }>>`
      SELECT id, barcode, "entrySource"::text AS "entrySource", status::text AS status, "sourceMachineId"
      FROM rolls WHERE id = ${rollId}::uuid FOR UPDATE`;
    const roll = locked[0];
    if (!roll) throw AppError.notFound("Top bulunamadı");
    if (!canDeclareSourceMachine(roll.entrySource as Parameters<typeof canDeclareSourceMachine>[0])) {
      throw AppError.badRequest("Bu top KK1 ham girişiyle doğmadı — kaynak makine yalnız ham topta tutulur (kesim/fason çocukları atfı soy zincirinden alır).", { code: "SOURCE_MACHINE_NOT_APPLICABLE" });
    }
    if (roll.status === "CANCELLED") throw AppError.badRequest("İptal edilmiş topun kaynak makinesi düzeltilemez.");
    if (roll.sourceMachineId === input.sourceMachineId) return { roll, changed: false as const };
    if (input.sourceMachineId) await assertSourceMachineSelectableTx(tx, input.sourceMachineId);
    await tx.roll.update({ where: { id: rollId }, data: { sourceMachineId: input.sourceMachineId } });
    return { roll, changed: true as const };
  });

  if (outcome.changed) {
    await AuditService.log({
      userId,
      action: "UPDATE",
      tableName: "ROLL",
      recordId: rollId,
      oldData: { sourceMachineId: outcome.roll.sourceMachineId },
      newData: { sourceMachineId: input.sourceMachineId, reason: input.reason },
    });
  }
  return {
    success: true,
    data: { id: rollId, barcode: outcome.roll.barcode, sourceMachineId: input.sourceMachineId, changed: outcome.changed },
    message: outcome.changed ? "Kaynak makine düzeltildi" : "Kaynak makine zaten bu değerde",
  };
}
