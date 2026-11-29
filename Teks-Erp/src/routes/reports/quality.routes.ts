// =============================================================================
// TeksERP - Quality Reports Routes
// =============================================================================

import { Router, Request, Response, NextFunction } from "express";
import { z } from "zod";
import { verifyToken } from "../../middlewares/auth.middleware";
import { requirePermission } from "../../middlewares/rbac.middleware";
import { requireReportOpen } from "../../middlewares/report.middleware";
import type { ReportKey } from "../../constants/report-catalog";
import {
  compareRangeSchema,
  dateRangeSchema,
  reportEnvelope,
  resolveCompareRange,
  resolveDateRange,
  splitOptions,
} from "../../services/reports/_shared";
import { UNSPECIFIED_SCOPE, getSourceMachineQuality } from "../../services/reports/source-machine-quality.report.service";
import { getSourceMachineEvents } from "../../services/reports/source-machine-events.report.service";
import { getQualityScorecard } from "../../services/reports/quality-scorecard.report.service";
import { getScrapScorecard } from "../../services/reports/scrap-scorecard.report.service";
import { getPlanDeviationScorecard } from "../../services/reports/plan-deviation-scorecard.report.service";
import { filterEcho, sourceMachineAxis } from "../../services/reports/_filters";

const router = Router();
/**
 * Kimlik → RAPOR KAPISI → izin. Sıra load-bearing (K4): kimliksiz istek 401 almalı
 * (kapalı raporun varlığı anonim çağırana sızmaz), rapor kapısı ise izin reddinden
 * ÖNCE koşar ki kapalı bir rapor "yetkin yok" değil "kapalı" desin.
 */
const reportGate = (key: ReportKey) => [verifyToken, requireReportOpen(key), requirePermission("report:quality")];

/** Kalite/fire karnesi sorgusu: karşılaştırma aralığı + LEVENT/LOT ekseni (R5b-b; top → CONSUMED.rollId, defterden). İkizler aynı şemayı paylaşır. */
const LEVENT_ANAHTARLARI = ["warpBeamId", "lotNo"] as const;
export const qualityQuerySchema = compareRangeSchema
  .extend({ warpBeamId: z.string().uuid("Geçersiz levent").optional(), lotNo: z.string().trim().min(1).max(64).optional() })
  .strict();

/**
 * KAYNAK MAKİNE KALİTE RAPORU sorgusu (servis `getSourceMachineQuality`, 2026-11-28) — panel
 * "Makine Karnesi" + Operasyon "Makine Hataları" (2026-11-29). Makine süzgeci tek uuid ya da liste;
 * ek süzgeçler İSTEĞE BAĞLI (verilmezse cevap eskisiyle aynı): `defectTypeId` (tür), `sorunlu`, `q`.
 * Karşılaştırma YOK.
 */
const boolText = z.enum(["true", "false"]).optional();
export const sourceMachineQualityQuerySchema = dateRangeSchema
  .extend({ ...sourceMachineAxis, sorunlu: boolText, q: z.string().trim().max(64).optional() })
  .strict();
const SOURCE_MACHINE_FILTER_KEYS = ["sourceMachineId", "defectTypeId", "sorunlu", "q"] as const;

/** Son hareketler sorgusu — `limit` verilmezse 50 (hatalı değer 400, sessiz düşüş yok). */
export const sourceMachineEventsQuerySchema = dateRangeSchema
  .extend({
    cursor: z.string().min(1).max(200).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
    tur: z.enum(["kk1", "hata"]).optional(),
    sorunlu: boolText,
    defectTypeId: sourceMachineAxis.defectTypeId,
  })
  .strict();
/** Yol parametresi: makine kimliği ya da beyansız ham toplar için `unspecified`. */
export const sourceMachineEventsParamSchema = z.object({ machineId: z.union([z.string().uuid("Geçersiz makine"), z.literal("unspecified")]) }).strict();

/**
 * KALİTE KARNESİ — dönem karşılaştırmalı.
 *
 * `compare=prev|prevYear|custom` verilmezse karşılaştırma sorgusu HİÇ koşmaz
 * (karşılaştırma istemeyen ekran maliyetini ödemesin). `compareRangeSchema`
 * `.strict()` olduğu için yanlış yazılmış bir parametre sessizce yok sayılmaz,
 * 400 döner — sessiz "karşılaştırma çalışmıyor" şikâyetinin önü kapalı.
 */
router.get("/scorecard", ...reportGate("quality/scorecard"), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const input = qualityQuerySchema.parse(req.query);
    const range = resolveDateRange({ dateFrom: input.dateFrom, dateTo: input.dateTo });
    const compareRange = resolveCompareRange(input, range);
    const data = await getQualityScorecard(range, compareRange, { warpBeamId: input.warpBeamId, lotNo: input.lotNo });
    res.status(200).json(reportEnvelope(data, range, compareRange, { suzgec: filterEcho(input, LEVENT_ANAHTARLARI) }));
  } catch (e) {
    next(e);
  }
});

/**
 * FİRE KARNESİ — Kalite Karnesi'nin ikizi, aynı evren ve aynı çıpa.
 * İkisinin `producedQty`'si birebir aynı olmak zorunda (bekçi: test_scrap_scorecard).
 */
router.get("/scrap-scorecard", ...reportGate("quality/scrap-scorecard"), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const input = qualityQuerySchema.parse(req.query);
    const range = resolveDateRange({ dateFrom: input.dateFrom, dateTo: input.dateTo });
    const compareRange = resolveCompareRange(input, range);
    const data = await getScrapScorecard(range, compareRange, { warpBeamId: input.warpBeamId, lotNo: input.lotNo });
    res.status(200).json(reportEnvelope(data, range, compareRange, { suzgec: filterEcho(input, LEVENT_ANAHTARLARI) }));
  } catch (e) {
    next(e);
  }
});

/**
 * PLAN-SAPMA KARNESİ (2026-08-19) — Tambur plan kapısında "yine de bitir" ile
 * onaylanan, yani plan dışı kimlikle depoya inen malın karnesi.
 *
 * ⚠️ Kaynağı `roll_plan_deviations` KALICI defteridir, audit DEĞİL: audit 6 ayda
 * arşive taşınır ve rapor katmanı arşivi okumaz (aynı ders `Roll.entryReason`
 * notunda yazılı). Yeni izin kodu YOK — `report:quality` kategorisi.
 */
router.get(
  "/plan-deviation-scorecard",
  ...reportGate("quality/plan-deviation-scorecard"),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = compareRangeSchema.parse(req.query);
      const range = resolveDateRange({ dateFrom: input.dateFrom, dateTo: input.dateTo });
      const compareRange = resolveCompareRange(input, range);
      const data = await getPlanDeviationScorecard(range, compareRange);
      res.status(200).json(reportEnvelope(data, range, compareRange));
    } catch (e) {
      next(e);
    }
  },
);

/**
 * @openapi
 * /api/reports/quality/source-machine:
 *   get:
 *     tags: [Reports]
 *     summary: Makine karnesi — ham topun çıktığı makineye göre KK1 sorun gözlemi ve sonraki aşama hataları
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: query, name: dateFrom, schema: { type: string, format: date-time } }
 *       - { in: query, name: dateTo, schema: { type: string, format: date-time } }
 *       - { in: query, name: sourceMachineId, schema: { type: string }, description: "Kaynak makine süzgeci — tek uuid ya da virgüllü uuid listesi" }
 *       - { in: query, name: defectTypeId, schema: { type: string }, description: "Tür süzgeci — virgüllü uuid listesi; KK1 sorunu ve sonraki hata bu türlere daralır" }
 *       - { in: query, name: sorunlu, schema: { type: string, enum: ["true", "false"] }, description: "true → sorunu/hatası olmayan satır düşer" }
 *       - { in: query, name: q, schema: { type: string, maxLength: 64 }, description: "Makine adı/kodu araması" }
 *     responses:
 *       200: { description: "satirlar (MACHINE · UNSPECIFIED · UNKNOWN; sonKk1SorunAt · sonHataAt · sonSorunAt dahil) + ozet (son satır kümesinden); meta.secenekler.sourceMachineId + defectTypeId süzgeçten bağımsız seçici kaynağı; süzgeçliyse zarfta suzgec" }
 *       400: { description: "Geçersiz tarih / makine kimliği ya da bilinmeyen sorgu anahtarı" }
 */
router.get("/source-machine", ...reportGate("quality/source-machine"), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const input = sourceMachineQualityQuerySchema.parse(req.query);
    const range = resolveDateRange({ dateFrom: input.dateFrom, dateTo: input.dateTo });
    const ids = input.sourceMachineId;
    const { data, secenekler } = splitOptions(await getSourceMachineQuality(range, {
      sourceMachineId: ids,
      defectTypeIds: input.defectTypeId,
      onlyProblem: input.sorunlu === "true",
      q: input.q,
    }));
    // Yankı: tek makine eskisi gibi düz metin (geriye uyum), çoklu seçim dizi.
    const echo = { ...input, sourceMachineId: ids.length === 1 ? ids[0] : ids };
    res.status(200).json(reportEnvelope(data, range, null, { suzgec: filterEcho(echo, SOURCE_MACHINE_FILTER_KEYS), secenekler }));
  } catch (e) {
    next(e);
  }
});

/**
 * @openapi
 * /api/reports/quality/source-machine/{machineId}/events:
 *   get:
 *     tags: [Reports]
 *     summary: Makine hataları — bir tezgâhın (ya da "Belirtilmemiş" satırının) son hareketleri, en yeni önce
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - { in: path, name: machineId, required: true, schema: { type: string }, description: "Makine uuid'i ya da unspecified" }
 *       - { in: query, name: dateFrom, schema: { type: string, format: date-time } }
 *       - { in: query, name: dateTo, schema: { type: string, format: date-time } }
 *       - { in: query, name: cursor, schema: { type: string }, description: "Önceki sayfanın nextCursor'ı" }
 *       - { in: query, name: limit, schema: { type: integer, minimum: 1, maximum: 100 }, description: "Varsayılan 50" }
 *       - { in: query, name: tur, schema: { type: string, enum: [kk1, hata] }, description: "Yalnız KK1 girişleri ya da yalnız sonradan hatalar" }
 *       - { in: query, name: sorunlu, schema: { type: string, enum: ["true", "false"] }, description: "KK1 girişlerinden yalnız sorun işaretlenenler" }
 *       - { in: query, name: defectTypeId, schema: { type: string }, description: "Tür süzgeci — virgüllü uuid listesi" }
 *     responses:
 *       200: { description: "data.items (tur KK1|HATA, id, at, rollId, barkod, metre, sorunlar, istasyon, kullanici) + data.nextCursor" }
 *       400: { description: "Geçersiz makine / tarih / imleç ya da bilinmeyen sorgu anahtarı" }
 */
router.get("/source-machine/:machineId/events", ...reportGate("quality/source-machine"), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { machineId } = sourceMachineEventsParamSchema.parse(req.params);
    const input = sourceMachineEventsQuerySchema.parse(req.query);
    const range = resolveDateRange({ dateFrom: input.dateFrom, dateTo: input.dateTo });
    const data = await getSourceMachineEvents({
      range,
      machine: machineId === "unspecified" ? UNSPECIFIED_SCOPE : machineId,
      limit: input.limit ?? 50,
      cursor: input.cursor,
      tur: input.tur === "kk1" ? "KK1" : input.tur === "hata" ? "HATA" : undefined,
      sorunlu: input.sorunlu === "true",
      defectTypeIds: input.defectTypeId,
    });
    res.status(200).json(reportEnvelope(data, range));
  } catch (e) {
    next(e);
  }
});

export default router;
