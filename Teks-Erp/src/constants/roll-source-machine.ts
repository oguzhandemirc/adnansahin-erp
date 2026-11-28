// =============================================================================
// KAYNAK MAKİNE KAPSAMI — "hangi top bir kaynak makine beyan edebilir" sorusunun TEK cevabı
// =============================================================================
// `Roll.sourceMachineId` yalnız fabrikanın KENDİ ürettiği ham topta anlamlıdır: KK1 tableti
// (`SUPPLIER_RECEIPT`) ve panelin "Manuel Top Ekle"si (`MANUAL_ENTRY`). Yarı mamul dışarıdan
// gelir (makinesi bizde değil), tezgahtan inen top (`WEAVING`) dokuma modülünün indirme bağını
// taşır ve bu özellik ona BAĞLANMAZ; kesim/fason çocukları atfı soy zincirinden alır.
// Üç okuyucu: KK1 girişi (yazma kapısı), düzeltme ucu, makine-kalite raporunun evreni.
import { RollEntrySource } from "@prisma/client";

export const SOURCE_MACHINE_ENTRY_SOURCES = [
  RollEntrySource.SUPPLIER_RECEIPT,
  RollEntrySource.MANUAL_ENTRY,
] as const satisfies readonly RollEntrySource[];

export function canDeclareSourceMachine(entrySource: RollEntrySource): boolean {
  return (SOURCE_MACHINE_ENTRY_SOURCES as readonly RollEntrySource[]).includes(entrySource);
}
