import apiClient from "@/services/apiClient";
import type { ApiResponse } from "@/types/api";

// Ham topun KAYNAK MAKİNESİ ve KK1 SORUN GÖZLEMİ (2026-11-28) — gösterim + düzeltme.
// Backend: GET /api/rolls/source-machines · PATCH /api/rolls/:id/source-machine ·
// PUT /api/rolls/:id/source-defects (ikisi de roll:manual-adjust, sebep zorunlu).

/** Kaynak makine yalnız KK1 ham girişiyle doğan topta tutulur (backend `SOURCE_MACHINE_ENTRY_SOURCES`). */
export const SOURCE_ENTRY_SOURCES = ["SUPPLIER_RECEIPT", "MANUAL_ENTRY"] as const;
export const MAX_SOURCE_DEFECTS = 5;
export const MIN_REASON = 3;
export const MAX_REASON = 500;

export interface SourceMachineOption {
  id: string;
  code: string;
  name: string;
  stationId: string;
  stationName: string;
}

export interface RollSourceDefect {
  defectTypeId: string;
  ad: string;
}

export function isRawSourceRoll(entrySource: string | null | undefined): boolean {
  return (SOURCE_ENTRY_SOURCES as readonly string[]).includes(entrySource ?? "");
}

/** Detay satırı metni: "Delik, Leke" ya da "—". */
export function sourceDefectsText(list: readonly RollSourceDefect[] | null | undefined): string {
  return list && list.length > 0 ? list.map((d) => d.ad).join(", ") : "—";
}

/** Aynı küme mi (sıra önemsiz) — değişmeyen bölüm için istek atılmaz. */
export function sameIdSet(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const s = new Set(a);
  return b.every((x) => s.has(x));
}

/** Kaydet düğmesi kapısı: sebep 3..500, en az bir değişiklik, sorun ≤ 5. */
export function canSaveSourceCorrection(o: { reason: string; machineChanged: boolean; defectsChanged: boolean; defectCount: number }): boolean {
  const r = o.reason.trim().length;
  return r >= MIN_REASON && r <= MAX_REASON && (o.machineChanged || o.defectsChanged) && o.defectCount <= MAX_SOURCE_DEFECTS;
}

export const rollSourceService = {
  listMachines: (): Promise<SourceMachineOption[]> =>
    apiClient.get<ApiResponse<SourceMachineOption[]>>("/api/rolls/source-machines").then((r) => r.data.data ?? []),
  setMachine: (rollId: string, sourceMachineId: string | null, reason: string) =>
    apiClient.patch(`/api/rolls/${rollId}/source-machine`, { sourceMachineId, reason }).then((r) => r.data),
  setDefects: (rollId: string, defectTypeIds: string[], reason: string) =>
    apiClient.put(`/api/rolls/${rollId}/source-defects`, { defectTypeIds, reason }).then((r) => r.data),
};
