// =============================================================================
// KK1 SORUN GÖZLEMİ — gövde sözleşmesinin TEK kaynağı (2026-11-28)
// =============================================================================
// Ham top girişinde operatörün işaretlediği sorun tipleri (`RollSourceDefect`). KK1 girişi
// (`sourceDefectTypeIds`) ve düzeltme ucu (`defectTypeIds`) AYNI liste kuralını okur: en çok 5,
// tekrarsız, uuid. Kapsam kaynak makineyle aynıdır (`canDeclareSourceMachine`) ama makineden
// bağımsızdır — makinesiz sorun beyanı geçerlidir.
import { z } from "zod";

export const MAX_SOURCE_DEFECTS = 5;

export const sourceDefectTypeIdsSchema = z
  .array(z.string().uuid("Geçersiz hata tipi"))
  .max(MAX_SOURCE_DEFECTS, `En çok ${MAX_SOURCE_DEFECTS} sorun seçilebilir`)
  .refine((ids) => new Set(ids).size === ids.length, "Aynı sorun iki kez seçilemez");
