// =============================================================================
// KAYNAK MAKİNE KALİTE RAPORU — satır süzgeçleri + özet (2026-11-29, Operasyon "Makine Hataları")
// =============================================================================
// `source-machine-quality.report.service.ts`in parçasıdır (dosya boyu sınırı için ayrıldı). Özet,
// satır süzgeçlerinden (`onlyProblem`, `q`) SONRA kalan satırlardan toplanır: liste ↔ özet tek evren.
// =============================================================================

import { Prisma } from "@prisma/client";
import { pctOf } from "./_breakdown";
import { foldedIncludes } from "../../utils/search-fold";
import type { SourceMachineQualityReport, SourceMachineQualityRow } from "./source-machine-quality.report.service";

export interface SourceMachineQualityOptions {
  /** Tek kimlik (eski çağrı) ya da liste; boş = hepsi. Verilirse "Belirtilmemiş" satırı düşer. */
  sourceMachineId?: string | readonly string[];
  /** Tür süzgeci: KK1 gözlemi + sonraki hata yalnız bu tiplerden sayılır (`hamTop` paydası aynı). */
  defectTypeIds?: readonly string[];
  /** KK1 sorunu da hatası da olmayan satırı düşür. */
  onlyProblem?: boolean;
  /** Makine adı/kodu araması (katlamalı); makinesiz satırlar etiketleriyle eşleşir. */
  q?: string;
}

/** Kurulmuş satır + kesin (Decimal) giriş metresi — özetin metre toplamı yuvarlanmış satır değerinden değil buradan. */
export interface BuiltRow { row: SourceMachineQualityRow; metre: Prisma.Decimal }

/** Satır süzgeçleri (`onlyProblem`, `q`). */
export function keepRow(r: SourceMachineQualityRow, opts: SourceMachineQualityOptions): boolean {
  if (opts.onlyProblem && (r.kk1SorunluTop ?? 0) === 0 && r.hataliTop === 0) return false;
  const q = opts.q?.trim();
  if (q && !foldedIncludes(`${r.ad} ${r.machineCode ?? ""}`, q)) return false;
  return true;
}

export function summarize(kept: BuiltRow[]): SourceMachineQualityReport["ozet"] {
  const rows = kept.map((k) => k.row);
  const rawRolls = rows.reduce((s, r) => s + (r.hamTop ?? 0), 0);
  const entryMeters = Number(kept.reduce((s, k) => s.plus(k.metre), new Prisma.Decimal(0)).toFixed(3));
  const defectiveRolls = rows.reduce((s, r) => s + r.hataliTop, 0);
  const defectCount = rows.reduce((s, r) => s + r.hataAdedi, 0);
  const kk1Rolls = rows.reduce((s, r) => s + (r.kk1SorunluTop ?? 0), 0);
  const kk1Count = rows.reduce((s, r) => s + (r.kk1SorunAdedi ?? 0), 0);
  return {
    hamTop: rawRolls,
    girisMetre: entryMeters,
    hataliTop: defectiveRolls,
    hataAdedi: defectCount,
    hataOrani: rawRolls > 0 ? pctOf(defectiveRolls, rawRolls) : null,
    kk1SorunluTop: kk1Rolls,
    kk1SorunAdedi: kk1Count,
    kk1SorunOrani: rawRolls > 0 ? pctOf(kk1Rolls, rawRolls) : null,
  };
}
