-- KK1 SORUN GÖZLEMİ — `roll_source_defects` (2026-11-28)
--
-- ADDITIVE: yeni boş tablo + 2 index + 4 FK. Mevcut hiçbir tablo/satır değişmez; tablo boş
-- doğar (geriye doldurma YOK) → KK1 alanı verilmeyen giriş bugünkü gibi davranır.
-- Ham top girişinde operatörün sorun beyanı; `roll_errors` DEĞİL (Tambur kararına girmez).
--
-- ⚠️ O-22 TUZAĞI — `--create-only` çıktısından İKİ SATIR ELLE SİLİNDİ ve GERİ EKLENMEZ:
--     ALTER TABLE "rolls"    DROP CONSTRAINT "rolls_sackId_shipmentId_consistency_fkey";
--     ALTER TABLE "swatches" DROP CONSTRAINT "swatches_sackId_shipmentId_consistency_fkey";
-- (ham SQL ile kurulmuş DEFERRABLE composite FK'lar; Prisma şemasında görünmez.)
--
-- `roll_source_defects_active_uq` PARTIAL (WHERE "revokedAt" IS NULL) — gözlem silinmez,
-- düzeltmede damgalanır; damgalı satır dururken aynı tip yeniden işaretlenebilsin
-- (`roll_operations_active_triple_uq` emsali). Şemada düz `@@unique(map:)`, envanter
-- `scripts/test_db_invariants.ts`. Ön eki `rollId` FK index'idir ([DB-12]).
--
-- İdempotent (IF NOT EXISTS / pg_constraint kontrolü) — apply-migration.ts ikinci koşumu.

SET statement_timeout = 0;

CREATE TABLE IF NOT EXISTS "roll_source_defects" (
    "id" UUID NOT NULL,
    "rollId" UUID NOT NULL,
    "defectTypeId" UUID NOT NULL,
    "defectName" VARCHAR(100) NOT NULL,
    "createdById" UUID,
    "revokedAt" TIMESTAMPTZ,
    "revokedById" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "roll_source_defects_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "roll_source_defects_defectTypeId_idx" ON "roll_source_defects"("defectTypeId");

CREATE UNIQUE INDEX IF NOT EXISTS "roll_source_defects_active_uq" ON "roll_source_defects"("rollId", "defectTypeId") WHERE "revokedAt" IS NULL;

DO $fk$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'roll_source_defects_rollId_fkey') THEN
    ALTER TABLE "roll_source_defects" ADD CONSTRAINT "roll_source_defects_rollId_fkey"
      FOREIGN KEY ("rollId") REFERENCES "rolls"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'roll_source_defects_defectTypeId_fkey') THEN
    ALTER TABLE "roll_source_defects" ADD CONSTRAINT "roll_source_defects_defectTypeId_fkey"
      FOREIGN KEY ("defectTypeId") REFERENCES "defect_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'roll_source_defects_createdById_fkey') THEN
    ALTER TABLE "roll_source_defects" ADD CONSTRAINT "roll_source_defects_createdById_fkey"
      FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'roll_source_defects_revokedById_fkey') THEN
    ALTER TABLE "roll_source_defects" ADD CONSTRAINT "roll_source_defects_revokedById_fkey"
      FOREIGN KEY ("revokedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $fk$;
