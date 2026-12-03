// =============================================================================
// SİSTEM KAYDI LİSTESİ — süzgeç, sıralama ve satır zenginleştirme (2026-12-03)
// =============================================================================
// `SystemLogService.list` ve `listArchive` AYNI süzgeci ve AYNI zenginleştirmeyi
// kullanır (sıcak ↔ arşiv paritesi). Burada audit tablosu OKUNMAZ: ikinci PK
// okuması servis işlevlerinin içindedir (beyan: scripts/lib/audit-okuma-beyan.ts);
// bu dosya yalnız projeksiyon parçasını (`SUMMARY_SELECT`) ve iş tablolarından ad
// çözümünü taşır.
// =============================================================================

import prisma from "../../lib/prisma";
import { Prisma, SystemLogCategory } from "@prisma/client";
import { cursorWhere, cursorWhereAsc } from "../../utils/cursor";
import {
  resolveChangeValues,
  attachLabels,
  resolveRecordLabels,
  resolveRefLabels,
  recordKey,
  type AuditSearchMatch,
} from "./audit-value-resolver";

export type SystemLogSort = "newest" | "oldest";

export interface SystemLogListParams {
  cursor?: string;
  limit?: number;
  userId?: string;
  tableName?: string;
  /**
   * TEK KAYDIN geçmişi (Faz B1, 2026-08-19) — "bu iş emrini kim ne zaman
   * değiştirmiş" sorusu bugüne kadar API'den SORULAMIYORDU; oysa DB'de
   * `@@index([tableName, recordId])` zaten vardı. `tableName` ile BİRLİKTE
   * verilmelidir, yoksa index'in ilk kolonu boş kalır ve sorgu seq scan'e döner.
   */
  recordId?: string;
  // "DOMAIN" — CUD audit (Activity Page). "AUTH" / "SYSTEM" — Sistem Kayıtları sayfası.
  // Birden fazla kategori için virgülle ayrılmış string kabul edilir.
  category?: string;
  action?: string;
  dateFrom?: string;
  dateTo?: string;
  /**
   * TEK İSTEĞİN tüm satırları (2026-08-19) — "bu üç değişiklik aynı kaydetme
   * tuşundan mı çıktı?" sorusunun cevabı. Değer UUID'dir ve `readRequestId`
   * ile elenir: kolon `@db.Uuid` olduğu için ham metin P2023 → 500 üretirdi.
   */
  requestId?: string;
  /**
   * Numara/barkod araması (2026-12-03): barkod, çuval, sevkiyat, iş emri,
   * sipariş, fason, sayım no ya da kayıt kimliği. Eşleşen kayıtların satırları
   * döner; bulunamazsa sonuç BOŞTUR (filtre sessizce düşmez).
   */
  q?: string;
  /** Tablet/cihaz kimliği (`Device.deviceId`). Index YOK → şema tarih penceresi ister. */
  deviceId?: string;
  /** Tarih sıralaması — varsayılan en yeni önce. Cursor yönü buradan seçilir. */
  sort?: SystemLogSort;
}

/**
 * requestId filtresi — YALNIZ geçerli UUID kabul eder.
 *
 * ⚠️ Kolon `@db.Uuid`: ham metin gönderilirse Prisma P2023 fırlatır ve uç 500
 * verir. Geçersiz değeri sessizce YOK SAYMAK da yanlış olurdu — kullanıcı hatalı
 * bir id ile filtresiz "tüm kayıtlar" görürdü. Bu yüzden eşleşmeyen bir sabite
 * çevrilir ve sonuç boş gelir. (`readIdCondition` dersinin bu uca uyarlanmış
 * hâli: uuid→400 · düz string→sessiz 0 satır · ön-süzgeçli→filtre sessizce düşer.)
 */
const REQUEST_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_MATCH_UUID = "00000000-0000-0000-0000-000000000000";

function readRequestId(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const v = raw.trim();
  return REQUEST_ID_RE.test(v) ? v : NO_MATCH_UUID;
}

function parseCategories(raw: string | undefined): SystemLogCategory[] | undefined {
  if (!raw) return undefined;
  const allowed = new Set<string>(Object.values(SystemLogCategory));
  const parts = raw
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && allowed.has(s));
  return parts.length ? (parts as SystemLogCategory[]) : undefined;
}

export function clampLimit(raw: number | undefined): number {
  return Math.min(Math.max(1, raw ?? 50), 100);
}

/**
 * Sıcak ve arşiv tablosunun ORTAK skaler süzgeci — iki modelin where tipine de
 * yapısal olarak atanır (yalnız ortak skaler kolonlar).
 */
export interface SystemLogScalarWhere {
  userId?: string;
  tableName?: string;
  recordId?: string;
  action?: string;
  requestId?: string;
  deviceId?: string;
  category?: SystemLogCategory | { in: SystemLogCategory[] };
  createdAt?: { gte?: Date; lte?: Date };
  OR?: Array<{ recordId: string; tableName?: { in: string[] } }>;
}

/**
 * Liste süzgecinin TEK kaynağı — `list` ve `listArchive` bunu kullanır; cursor
 * koşulu bunun ÜSTÜNE `AND` ile eklenir (2. sayfa da süzülü kalır).
 * `arama` verilmiş ama boşsa `null` döner → çağıran BOŞ sonuç verir.
 */
export function buildSystemLogWhere(
  params: SystemLogListParams,
  arama: readonly AuditSearchMatch[] | null,
): SystemLogScalarWhere | null {
  const where: SystemLogScalarWhere = {};
  if (params.userId) where.userId = params.userId;
  if (params.tableName) where.tableName = params.tableName;
  if (params.recordId) where.recordId = params.recordId;
  if (params.action) where.action = params.action;
  if (params.deviceId) where.deviceId = params.deviceId;
  const reqId = readRequestId(params.requestId);
  if (reqId) where.requestId = reqId;
  const cats = parseCategories(params.category);
  if (cats) where.category = cats.length === 1 ? cats[0] : { in: cats };

  if (params.dateFrom || params.dateTo) {
    where.createdAt = {};
    if (params.dateFrom) {
      const d = new Date(params.dateFrom);
      if (!Number.isNaN(d.getTime())) where.createdAt.gte = d;
    }
    if (params.dateTo) {
      const d = new Date(params.dateTo);
      if (!Number.isNaN(d.getTime())) where.createdAt.lte = d;
    }
  }

  if (arama) {
    if (arama.length === 0) return null;
    where.OR = arama.map((m) =>
      m.tableNames ? { tableName: { in: m.tableNames }, recordId: m.recordId } : { recordId: m.recordId },
    );
  }
  return where;
}

/** Sıralama → (orderBy yönü, cursor koşulu). İkisi aynı yerden seçilir. */
export function sortPlan(sort: SystemLogSort | undefined) {
  const asc = sort === "oldest";
  const dir = asc ? ("asc" as const) : ("desc" as const);
  return {
    orderBy: [{ createdAt: dir }, { id: dir }],
    cursorCond: asc ? cursorWhereAsc : cursorWhere,
  };
}

/**
 * Liste özeti — `newData`'dan SABİT anahtar alt kümesi. Ham yük listeye girmez;
 * anahtar listesi Aktivite cümle kurallarının ihtiyacıdır (panel
 * `lib/activity-summary.ts`). `notes` 120 karaktere kesilir.
 */
export const SUMMARY_KEYS = [
  "event", "kind", "barcode", "sackNo", "templateName", "language", "peripheralName",
  "delivered", "simulated", "weightKg", "source", "status", "reason", "moved", "rollCount",
] as const;

/** İkinci PK okumasının projeksiyonu (FROM'u çağıran işlev yazar). */
export const SUMMARY_SELECT = Prisma.sql`"id"::text AS id,
  jsonb_build_object(${Prisma.join(
    SUMMARY_KEYS.map((k) => Prisma.sql`${k}::text, "newData"->${k}::text`),
  )}) AS ozet,
  ("newData" ? 'notes') AS "hasNotes",
  left("newData"->>'notes', 120) AS notes,
  (jsonb_typeof("oldData") = 'object' AND "oldData" ? 'notes') AS "hasOldNotes",
  left("oldData"->>'notes', 120) AS "oldNotes",
  "changes"`;

export interface SummaryRow {
  id: string;
  ozet: Record<string, unknown> | null;
  hasNotes: boolean | null;
  notes: string | null;
  hasOldNotes: boolean | null;
  oldNotes: string | null;
  changes: unknown;
}

function buildSummary(r: SummaryRow | undefined): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!r) return out;
  for (const [k, v] of Object.entries(r.ozet ?? {})) if (v !== null && v !== undefined) out[k] = v;
  // `notes: null` anlamlıdır ("not silindi") → anahtar varsa değer null da olsa taşınır.
  if (r.hasNotes) out.notes = r.notes;
  // Eski not YALNIZ kayıtta varsa (2026-12-03 sonrası) — uydurulmaz.
  if (r.hasOldNotes) out.oldNotes = r.oldNotes;
  return out;
}

interface ListRowBase {
  id: string;
  tableName: string;
  recordId: string;
  deviceId: string | null;
}

async function loadDeviceNames(ids: Array<string | null | undefined>): Promise<Map<string, string>> {
  const uniq = [...new Set(ids.filter((v): v is string => !!v))];
  if (uniq.length === 0) return new Map();
  const rows = await prisma.device.findMany({
    where: { deviceId: { in: uniq } },
    select: { deviceId: true, name: true },
  });
  return new Map(rows.map((d) => [d.deviceId, d.name]));
}

/** Sayfa zenginleştirme — kayıt etiketi, cihaz adı, özet, etiketli changes. */
export async function enrichRows<T extends ListRowBase>(page: T[], extras: SummaryRow[]) {
  const extraById = new Map(extras.map((e) => [e.id, e]));
  const recordLabels = await resolveRecordLabels(page);
  const changeLabels = await resolveChangeValues(extras.map((e) => e.changes as never));
  const devices = await loadDeviceNames(page.map((r) => r.deviceId));
  return page.map((r) => {
    const ex = extraById.get(r.id);
    return {
      ...r,
      recordLabel: recordLabels.get(recordKey(r.tableName, r.recordId)) ?? null,
      deviceName: r.deviceId ? (devices.get(r.deviceId) ?? null) : null,
      ozet: buildSummary(ex),
      changes: attachLabels(ex?.changes ?? null, changeLabels),
    };
  });
}

/** Yanıt kökündeki `arama` — iç alan (`tableNames`) dışarı çıkmaz. */
export function searchResponse(q: string | undefined, arama: readonly AuditSearchMatch[] | null) {
  if (!arama || !q) return {};
  return {
    arama: {
      q: q.trim(),
      eslesen: arama.map((m) => ({ tableName: m.tableName, recordId: m.recordId, label: m.label })),
    },
  };
}

/** Detay: kayıt etiketi + cihaz adı + üst seviye kimliklerin adları. */
export async function detailExtras(record: {
  tableName: string; recordId: string; deviceId: string | null; oldData: unknown; newData: unknown;
}) {
  const recordLabels = await resolveRecordLabels([record]);
  const devices = await loadDeviceNames([record.deviceId]);
  const refLabels = await resolveRefLabels([record.oldData, record.newData]);
  return {
    recordLabel: recordLabels.get(recordKey(record.tableName, record.recordId)) ?? null,
    deviceName: record.deviceId ? (devices.get(record.deviceId) ?? null) : null,
    refLabels,
  };
}
