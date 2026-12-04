// =============================================================================
// AUDIT TOP ÖZETİ — Aktivite "hangi top, ne, ne kadar" sorusunun cevabı (2026-12-04)
// =============================================================================
// Kullanıcı şikâyeti: "Osman etiket bastı" satırında etiketin İÇERİĞİ, "top
// kesildi" satırında kesilen parçanın içeriği yoktu. İki kaynak:
//
//  1. YAZMA ANI (yeni kayıt): olay anındaki içerik audit yüküne küçük bir nesne
//     olarak girer — etiket basımında `labelContent` (etikete basılan veriden),
//     kesimde `childRoll`. Satır başına ~150-250 bayt; boş alan yazılmaz.
//  2. GÖSTERİM ANI (eski kayıt): yükte içerik yoksa topun BUGÜNKÜ bilgisi
//     sayfa başına TEK sorguyla okunur ve panelde "güncel bilgi" diye işaretlenir.
//
// ⚠️ Audit yalnız ayak izidir: buradaki hiçbir değer karar/sayı/durum için
// okunmaz; okuma rolls/items/colors/batches/work_orders tablolarındandır,
// SystemLog'dan DEĞİL. Sır alanı (parola/PIN/TOTP/quickPin) şekle hiç girmez —
// izinli anahtar kümesi aşağıdaki `RollBrief` arayüzüdür.
// =============================================================================

import prisma from "../../lib/prisma";
import { Prisma } from "@prisma/client";
import type { LabelPayload } from "../../types/label.types";

/** Top özeti — yalnız bu anahtarlar; null/boş olanlar yazılmaz. */
export interface RollBrief {
  barcode?: string;
  itemCode?: string;
  itemName?: string;
  colorName?: string;
  lengthMeters?: number;
  weightKg?: number;
  qualityGrade?: string;
  widthCm?: number;
  foldType?: string;
  workOrderNumber?: string;
  orderNumber?: string;
  customerName?: string;
  /** Yalnız çuval etiketinde: şube ve içindeki top adedi. */
  branchName?: string;
  rollCount?: number;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** İzinli anahtarlar — bekçi bu kümenin dışına çıkılmadığını ölçer. */
export const ROLL_BRIEF_TEXT_KEYS = [
  "barcode", "itemCode", "itemName", "colorName", "qualityGrade", "foldType",
  "workOrderNumber", "orderNumber", "customerName", "branchName",
] as const;
export const ROLL_BRIEF_NUMBER_KEYS = ["lengthMeters", "weightKg", "widthCm", "rollCount"] as const;

/** Boş/null alanları atar, sayıları sonlu sayıya çevirir, metni 80 karakterle sınırlar. */
export function compactBrief(src: Record<string, unknown>): RollBrief {
  const out: Record<string, string | number> = {};
  const text: readonly string[] = ROLL_BRIEF_TEXT_KEYS;
  const nums: readonly string[] = ROLL_BRIEF_NUMBER_KEYS;
  for (const k of text) {
    const v = src[k];
    if (typeof v === "string" && v.trim() !== "") out[k] = v.trim().slice(0, 80);
  }
  for (const k of nums) {
    const v = src[k];
    const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
    if (Number.isFinite(n)) out[k] = Math.round(n * 100) / 100;
  }
  return out as RollBrief;
}

/** Etikete basılan veriden (çözülmüş `LabelPayload`) içerik özeti. */
export function labelContentFromPayload(p: LabelPayload): RollBrief {
  return compactBrief({
    barcode: p.barcode,
    itemCode: p.itemCode,
    itemName: p.itemName,
    colorName: p.colorName,
    lengthMeters: p.lengthMeters,
    weightKg: p.weightKg,
    qualityGrade: p.qualityGrade,
    widthCm: p.widthCm,
    foldType: p.foldType,
    workOrderNumber: p.workOrderNumber,
    orderNumber: p.orderNumber,
    customerName: p.customerName,
  });
}

/** Ham SQL çalıştırıcısı — bekçi sorgu sayısını ölçmek için enjekte eder. */
export type BriefSqlRunner = <T>(sql: Prisma.Sql) => Promise<T[]>;
const defaultRunner: BriefSqlRunner = <T>(sql: Prisma.Sql) => prisma.$queryRaw<T[]>(sql);

/**
 * Topların BUGÜNKÜ özeti — kimlik listesi için TEK sorgu. Çözülemeyen kimlik
 * sonuçta yoktur. Hata yutulur (fail-open: denetim ekranı düşmez).
 */
export async function loadRollBriefs(
  ids: ReadonlyArray<string>,
  run: BriefSqlRunner = defaultRunner,
): Promise<Map<string, RollBrief>> {
  const uniq = [...new Set(ids.filter((v) => UUID_RE.test(v)).map((v) => v.toLowerCase()))];
  const out = new Map<string, RollBrief>();
  if (uniq.length === 0) return out;
  try {
    const rows = await run<Record<string, unknown> & { id: string }>(
      Prisma.sql`SELECT r."id"::text AS id, r."barcode", i."code" AS "itemCode", i."name" AS "itemName",
                        c."name" AS "colorName", r."currentQty"::float8 AS "lengthMeters",
                        r."weightKg"::float8 AS "weightKg", r."qualityGrade", r."width"::float8 AS "widthCm",
                        r."foldType", wo."workOrderNumber"
                 FROM "rolls" r
                 LEFT JOIN "items" i ON i."id" = r."itemId"
                 LEFT JOIN "colors" c ON c."id" = r."colorId"
                 LEFT JOIN "batches" b ON b."id" = r."batchId"
                 LEFT JOIN "work_orders" wo ON wo."id" = b."workOrderId"
                 WHERE r."id" = ANY(${uniq}::uuid[])`,
    );
    for (const r of rows) out.set(r.id, compactBrief(r));
  } catch {
    // Fail-open: özet yoksa satır eski hâliyle gösterilir.
  }
  return out;
}

/** Tek topun özeti (yazma anı, tx DIŞINDA, best-effort). */
export async function rollBriefForAudit(rollId: string): Promise<RollBrief | null> {
  const m = await loadRollBriefs([rollId]);
  return m.get(rollId.toLowerCase()) ?? null;
}
