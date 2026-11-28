-- TOPUN KAYNAK MAKİNESİ — `rolls.sourceMachineId` + `stations.isRollSource` (2026-11-28)
--
-- ADDITIVE: iki yeni kolon + bir partial index + bir FK. Mevcut hiçbir satır değişmez:
--   · rolls.sourceMachineId  UUID NULL      → eski toplar NULL kalır (= bugünkü davranış, geriye doldurma YOK)
--   · stations.isRollSource  BOOLEAN false  → hiçbir istasyon kaynak havuzu değil (= bugünkü davranış)
-- İkisi de PG 11+ için yalnız katalog değişikliğidir (sabit varsayılan / varsayılansız NULL
-- kolon tabloyu yeniden yazmaz). Index tüm `rolls`u bir kez tarar ama predicate yüzünden
-- bugün BOŞ doğar.
--
-- ⚠️ O-22 TUZAĞI — `--create-only` çıktısından İKİ SATIR ELLE SİLİNDİ ve GERİ EKLENMEZ:
--     ALTER TABLE "rolls"    DROP CONSTRAINT "rolls_sackId_shipmentId_consistency_fkey";
--     ALTER TABLE "swatches" DROP CONSTRAINT "swatches_sackId_shipmentId_consistency_fkey";
-- (ham SQL ile kurulmuş DEFERRABLE composite FK'lar; Prisma şemasında görünmez.)
--
-- Index PARTIAL (WHERE "sourceMachineId" IS NOT NULL) — `rolls_goodsReceiptId_idx` emsali;
-- şemada düz `@@index([sourceMachineId])`, envanter `scripts/test_db_invariants.ts`.
-- Gerekçe: domain FK ([DB-12]) — makine silme guard'ı (`rollSourceCount`) ve RESTRICT FK
-- kontrolü bu ağaçtan geçer; NULL satırlar hiç aranmaz. Rapor evreni bu index'i DEĞİL
-- `rolls_entrySource_createdAt_idx`i kullanır.
--
-- İdempotent (IF NOT EXISTS / pg_constraint kontrolü) — apply-migration.ts ikinci koşumu.

SET statement_timeout = 0;

ALTER TABLE "rolls" ADD COLUMN IF NOT EXISTS "sourceMachineId" UUID;

ALTER TABLE "stations" ADD COLUMN IF NOT EXISTS "isRollSource" BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS "rolls_sourceMachineId_idx" ON "rolls"("sourceMachineId") WHERE "sourceMachineId" IS NOT NULL;

DO $fk$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'rolls_sourceMachineId_fkey') THEN
    ALTER TABLE "rolls" ADD CONSTRAINT "rolls_sourceMachineId_fkey"
      FOREIGN KEY ("sourceMachineId") REFERENCES "machines"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $fk$;
