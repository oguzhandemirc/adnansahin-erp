// =============================================================================
// AKTİVİTE SATIR BAĞLAMI — "hangi iş emri, hangi fasoncu, kaç top, kaç metre"
// =============================================================================
// Aktivite Günlüğü satırı kaydın numarasını (`recordLabel`) zaten basar; bazı
// olaylarda soru o numaranın ÖTESİNDEDİR (2026-12-04, kullanıcı: "her satır tek
// cümlede ne oldu, hangi top/çuval/belge, ne kadar"):
//   · İş emri adımı / refakat kartı  → hangi İŞ EMRİ (adım/kartın kimliği join ister)
//   · Fason kabul (eski kayıt)        → fasoncu, dönen top + metre
//   · Sevkiyat oluşturma / sevk       → müşteri, çuval, top, metre
//
// İki sınıf, ayrı işaret:
//   - KİMLİK BAĞI (adımın iş emri, kartın iş emri, kabulün doğurduğu toplar):
//     kayıt doğduktan sonra değişmez → işaretsiz gösterilir.
//   - GÜNCEL BİLGİ (sevkiyatın bugünkü çuval/top/metresi): olay anından sonra
//     değişebilir → `guncel: true`, panel "(güncel bilgi)" diye işaretler. Olay
//     anı sayısı yükte varsa (yeni kayıt) bu yükleme HİÇ yapılmaz.
//
// ⚠️ Audit yalnız ayak izidir: burada `SystemLog` OKUNMAZ; yük yalnız "hangi
// kayıt, neye ihtiyaç var" sorusunu cevaplar. Sorgular SABİT SQL/select'tir,
// sayfada sınıf başına TEK sorgu; hata fail-open (bağlam yok, satır yine basılır).
// Sevkiyat sayıları BRÜT ve tek kaynaktan (`shipment-gross-totals.helper`).
// =============================================================================
import { Prisma } from "@prisma/client";
import prisma from "../../lib/prisma";
import { grossRollCount, loadShipmentGrossTotals, LIVE_RETURN_WHERE } from "./shipment-gross-totals.helper";

export interface AuditRecordContext {
  workOrderNo?: string;
  stationName?: string;
  subcontractorName?: string;
  customerName?: string;
  rollCount?: number;
  totalQty?: string;
  sackCount?: number;
  /** true → sayılar kaydın BUGÜNKÜ hâlinden (olay anı değil). */
  guncel?: boolean;
}

type ContextClass = "step" | "card" | "receipt" | "shipment";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Bu satır için bağlam gerekir mi, hangi sınıf? (yük yalnız "olay anı sayısı var mı" için okunur) */
export function recordContextClass(
  tableName: string,
  action: string,
  recordId: string,
  data: Record<string, unknown> | null | undefined,
): ContextClass | null {
  if (!UUID_RE.test(recordId)) return null;
  const d = data ?? {};
  if (tableName === "WORK_ORDER_STEP") return "step";
  if (tableName === "TRAVELER_CARD") return "card";
  if (tableName === "SUBCONTRACTOR_RECEIPT" && action === "CREATE" && d.rollCount == null) return "receipt";
  // Sevkiyat: oluşturmada olay anı çuval/top sayısı yoksa, sevkte olay anı metresi yoksa.
  if (tableName === "SHIPMENT") {
    if (d.kind === "DISPATCH" && d.totalQty == null) return "shipment";
    const isCreate = action === "CREATE" && (d.kind == null || d.kind === "QUICK_FROM_ROLLS");
    if (isCreate && d.sackCount == null && d.rollCount == null) return "shipment";
  }
  return null;
}

/** Bağlam anahtarı — sınıf + kayıt kimliği (küçük harf). */
export function contextKey(cls: ContextClass, recordId: string): string {
  return `${cls}:${recordId.toLowerCase()}`;
}

async function safe<T>(fn: () => Promise<T[]>): Promise<T[]> {
  try {
    return await fn();
  } catch {
    return [];
  }
}

/** İş emri adımı → iş emri no + istasyon (kimlik bağı). */
async function loadStepContexts(ids: Set<string>, out: Map<string, AuditRecordContext>): Promise<void> {
  if (ids.size === 0) return;
  const res = await safe(() =>
    prisma.$queryRaw<Array<{ id: string; wo: string | null; station: string | null }>>(Prisma.sql`
      SELECT s."id"::text AS id, wo."workOrderNumber" AS wo, st."name" AS station
        FROM "work_order_steps" s
        JOIN "work_orders" wo ON wo."id" = s."workOrderId"
        LEFT JOIN "stations" st ON st."id" = s."stationId"
       WHERE s."id" = ANY(${[...ids]}::uuid[])`),
  );
  for (const r of res) {
    out.set(contextKey("step", r.id), { ...(r.wo ? { workOrderNo: r.wo } : {}), ...(r.station ? { stationName: r.station } : {}) });
  }
}

async function loadCardContexts(ids: Set<string>, out: Map<string, AuditRecordContext>): Promise<void> {
  if (ids.size === 0) return;
  const res = await safe(() =>
    prisma.$queryRaw<Array<{ id: string; wo: string | null }>>(Prisma.sql`
      SELECT c."id"::text AS id, wo."workOrderNumber" AS wo
        FROM "traveler_cards" c
        JOIN "work_orders" wo ON wo."id" = c."workOrderId"
       WHERE c."id" = ANY(${[...ids]}::uuid[])`),
  );
  for (const r of res) if (r.wo) out.set(contextKey("card", r.id), { workOrderNo: r.wo });
}

async function loadReceiptContexts(ids: Set<string>, out: Map<string, AuditRecordContext>): Promise<void> {
  if (ids.size === 0) return;
  // Kabulün doğurduğu toplar ve metreleri (doğuş metresi `initialQty`) değişmez.
  const res = await safe(() =>
    prisma.$queryRaw<Array<{ id: string; sc: string | null; wo: string | null; n: number; qty: string | null }>>(Prisma.sql`
      SELECT r."id"::text AS id, sc."name" AS sc, wo."workOrderNumber" AS wo,
             count(i."id")::int AS n, sum(nr."initialQty")::text AS qty
        FROM "subcontractor_receipts" r
        LEFT JOIN "subcontractors" sc ON sc."id" = r."subcontractorId"
        LEFT JOIN "work_orders" wo ON wo."id" = r."workOrderId"
        LEFT JOIN "subcontractor_receipt_items" i ON i."receiptId" = r."id"
        LEFT JOIN "rolls" nr ON nr."id" = i."newRollId"
       WHERE r."id" = ANY(${[...ids]}::uuid[])
       GROUP BY r."id", sc."name", wo."workOrderNumber"`),
  );
  for (const r of res) {
    out.set(contextKey("receipt", r.id), {
      ...(r.sc ? { subcontractorName: r.sc } : {}),
      ...(r.wo ? { workOrderNo: r.wo } : {}),
      ...(r.n > 0 ? { rollCount: r.n } : {}),
      ...(r.qty ? { totalQty: r.qty } : {}),
    });
  }
}

async function loadShipmentContexts(ids: Set<string>, out: Map<string, AuditRecordContext>): Promise<void> {
  if (ids.size === 0) return;
  const list = [...ids];
  const res = await safe(() =>
    prisma.shipment.findMany({
      where: { id: { in: list } },
      select: {
        id: true,
        customer: { select: { name: true } },
        _count: { select: { sacks: true, rolls: true, returns: { where: LIVE_RETURN_WHERE } } },
      },
    }),
  );
  const gross = await loadShipmentGrossTotals(list).catch(() => new Map<string, never>());
  for (const r of res) {
    const rolls = grossRollCount(r._count.rolls, r._count.returns);
    const g = gross.get(r.id);
    out.set(contextKey("shipment", r.id), {
      ...(r.customer?.name ? { customerName: r.customer.name } : {}),
      sackCount: r._count.sacks,
      rollCount: rolls,
      ...(g && rolls > 0 ? { totalQty: g.grossMeters.toString() } : {}),
      guncel: true,
    });
  }
}

/**
 * Sayfadaki satırların bağlamları — sınıf başına TEK sorgu (sevkiyatta brüt
 * toplam helper'ının sabit üç okuması ek). Anahtar `contextKey(sınıf, kimlik)`.
 */
export async function loadRecordContexts(
  rows: ReadonlyArray<{ tableName: string; action: string; recordId: string; data: Record<string, unknown> | null | undefined }>,
): Promise<Map<string, AuditRecordContext>> {
  const ids: Record<ContextClass, Set<string>> = { step: new Set(), card: new Set(), receipt: new Set(), shipment: new Set() };
  for (const r of rows) {
    const cls = recordContextClass(r.tableName, r.action, r.recordId, r.data);
    if (cls) ids[cls].add(r.recordId.toLowerCase());
  }
  const out = new Map<string, AuditRecordContext>();

  await loadStepContexts(ids.step, out);
  await loadCardContexts(ids.card, out);
  await loadReceiptContexts(ids.receipt, out);
  await loadShipmentContexts(ids.shipment, out);
  return out;
}

/** Tek satırın bağlamı (liste ve detay aynı kuralla). */
export function pickContext(
  all: Map<string, AuditRecordContext>,
  row: { tableName: string; action: string; recordId: string; data: Record<string, unknown> | null | undefined },
): AuditRecordContext | null {
  const cls = recordContextClass(row.tableName, row.action, row.recordId, row.data);
  return cls ? (all.get(contextKey(cls, row.recordId)) ?? null) : null;
}
