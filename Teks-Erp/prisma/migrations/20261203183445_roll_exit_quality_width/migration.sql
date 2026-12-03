-- =============================================================================
-- Roll çıkış anı donmuş kalite + en (iş emri "Çıkan Toplar", 2026-12-03)
-- =============================================================================
-- NE: `rolls` tablosuna iki NULLABLE kolon — `exitQualityGrade` (TEXT, `qualityGrade`
-- ile aynı tip) ve `exitWidth` (DECIMAL(12,3), `width` ile aynı tip). Top üretimden
-- çıktığı an uygulama kodu bunları BİR KEZ yazar; kalite/en düzeltmesi dokunmaz.
-- Gerekçe ve NULL/'' işareti: `schema.prisma` Roll.exitQualityGrade `///` bloğu.
--
-- ADDITIVE: yalnız ADD COLUMN, varsayılansız + nullable → PG11+'ta metadata-only
-- (tablo yeniden yazılmaz, satır sayısından bağımsız). Index YOK, şema-dışı nesne YOK.
-- VERİ DOLDURMA YOK: eski toplar için elle adım `scripts/backfill_roll_exit_quality.ts`
-- (dry-run varsayılan, `--apply` ile yazar) — kurulumda KOŞMAZ.
--
-- ELLE SİLİNEN: `--create-only` çıktısındaki iki DEFERRABLE composite FK
-- `DropForeignKey` satırı (`rolls_sackId_shipmentId_consistency_fkey`,
-- `swatches_sackId_shipmentId_consistency_fkey`) — Teks-Erp/CLAUDE.md tuzağı.
-- IDEMPOTENT ([DB-23]): `IF NOT EXISTS`.
-- =============================================================================

ALTER TABLE "rolls"
  ADD COLUMN IF NOT EXISTS "exitQualityGrade" TEXT,
  ADD COLUMN IF NOT EXISTS "exitWidth" DECIMAL(12,3);
