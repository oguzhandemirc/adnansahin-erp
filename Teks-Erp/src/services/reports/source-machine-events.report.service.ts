// =============================================================================
// KAYNAK MAKİNE — SON HAREKETLER (Operasyon "Makine Hataları" yan paneli, 2026-11-29)
// =============================================================================
// Bir tezgâhın (ya da "Belirtilmemiş" — beyansız ham toplar) seçili dönemdeki hareketleri, en yeni önce,
// cursor'lu: (1) `KK1` — kohortun ham topları (KK1 girişi, `createdAt`) ve işaretlenen aktif sorunları;
// (2) `HATA` — kohortun soyunda bulunup BU satıra atfedilen `RollError`lar (`detectedAt`).
//
// TEK KAYNAK: evren ve atıf `source-machine-quality.report.service`ten gelir — `cohortWhere` (aynı
// kohort: KK1 ham kaynakları, dönem, iptal top hariç) ve `attributionCtes` + `ATTR_KIND_SQL` (aynı soy/kök
// kuralı). Yani yan paneldeki hata satırları, ana tablodaki "Sonradan bulunan hata" sayısının ta kendisidir;
// fason birleştirmesiyle "Makinesi bilinmiyor"a düşen hata burada da görünmez.
//
// Sorgu iki adımlı: ① `$queryRaw` yalnız (tür, kimlik, an) döndürür — sıralama + cursor DB'de; ② sayfanın
// ≤ limit kaydı `select` ile doldurulur (barkod, metre, sorun adları, istasyon, kullanıcı). N+1 yok.
// Cursor = son kaydın `(an, kimlik)` çifti; an PG metniyle taşınır (mikrosaniye JS Date'e sığmaz →
// aynı milisaniyedeki iki kayıt atlanır/tekrarlanırdı).
// Salt okur; audit yok.
// =============================================================================

import { Prisma } from "@prisma/client";
import prisma from "../../lib/prisma";
import { AppError } from "../../utils/app-error";
import type { DateRange } from "./_shared";
import {
  ATTR_KIND_SQL,
  ATTR_MACHINE_SQL,
  UNSPECIFIED_SCOPE,
  attributionCtes,
  cohortWhere,
  defectTypeSql,
} from "./source-machine-quality.report.service";

export type SourceMachineEventType = "KK1" | "HATA";

export interface SourceMachineEvent {
  tur: SourceMachineEventType;
  /** `KK1` → top kimliği · `HATA` → `RollError` kimliği. */
  id: string;
  /** ISO an — `KK1`: topun KK1 giriş anı · `HATA`: tespit anı. */
  at: string;
  rollId: string;
  barkod: string | null;
  /** `KK1`: giriş metresi (`initialQty`) · `HATA`: hatanın metre noktası (`startMeter`). */
  metre: number;
  /** `KK1`: işaretlenmiş AKTİF sorunların adları · `HATA`: tek eleman, hata türü. */
  sorunlar: string[];
  /** `HATA`: tespit edildiği iş emri adımının istasyonu; `KK1`de `null`. */
  istasyon: string | null;
  /** `KK1`: giren kullanıcı · `HATA`: tespit eden kullanıcı. */
  kullanici: string | null;
}

export interface SourceMachineEventsPage {
  items: SourceMachineEvent[];
  /** Sonraki sayfa için opak imleç; son sayfada `null`. */
  nextCursor: string | null;
}

export interface SourceMachineEventsQuery {
  range: DateRange;
  /** Makine kimliği (uuid) ya da `"UNSPECIFIED"`. Tanınmayan kimlik 404 değil boş sayfadır. */
  machine: string;
  limit: number;
  cursor?: string;
  /** Yalnız bir tür; verilmezse ikisi birleşik zaman çizgisinde. */
  tur?: SourceMachineEventType;
  /** `KK1` girişlerinden yalnız aktif sorunu olanlar. */
  sorunlu?: boolean;
  /** Ana tablonun tür süzgeci — KK1 girişi o türden sorunu olan top, hata o türden hata. */
  defectTypeIds?: readonly string[];
}

interface CursorKey { at: string; id: string }
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** PG `timestamptz::text` biçimi (oturum UTC): `2026-11-29 07:15:02.123456+00`. */
const PG_TS_RE = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d{1,6})?[+-]\d{2}(:\d{2})?$/;

export function encodeEventCursor(k: CursorKey): string {
  return Buffer.from(JSON.stringify([k.at, k.id]), "utf8").toString("base64url");
}

/** Bozuk imleç sessizce baştan başlamaz: 400 (istemci hatası görünür olsun). */
export function decodeEventCursor(raw: string): CursorKey {
  try {
    const v: unknown = JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
    if (Array.isArray(v) && v.length === 2 && typeof v[0] === "string" && typeof v[1] === "string"
      && UUID_RE.test(v[1]) && PG_TS_RE.test(v[0])) {
      return { at: v[0], id: v[1] };
    }
  } catch {
    // aşağıda 400
  }
  throw AppError.badRequest("Geçersiz sayfa imleci", { code: "INVALID_CURSOR" });
}

interface EventKeyRow { tur: SourceMachineEventType; id: string; at: Date; at_text: string }

/** Olay anahtarlarının SQL'i — bekçi aynı metni `EXPLAIN ANALYZE` ile ölçer (kopya yok). */
export function sourceMachineEventsSql(q: SourceMachineEventsQuery): Prisma.Sql {
  const unspecified = q.machine === UNSPECIFIED_SCOPE;
  const scope = unspecified ? UNSPECIFIED_SCOPE : [q.machine];
  const wantKk1 = q.tur !== "HATA";
  const wantErr = q.tur !== "KK1";
  const types = q.defectTypeIds;
  const onlyMarked = q.sorunlu === true || (types?.length ?? 0) > 0;
  const kk1Branch = Prisma.sql`
    SELECT 'KK1'::text AS tur, r.id AS id, r."createdAt" AS at FROM rolls r
    WHERE ${cohortWhere(q.range, scope)}
    ${onlyMarked ? Prisma.sql`AND EXISTS (SELECT 1 FROM roll_source_defects s WHERE s."rollId" = r.id AND s."revokedAt" IS NULL ${defectTypeSql(Prisma.sql`s."defectTypeId"`, types)})` : Prisma.empty}`;
  const errBranch = Prisma.sql`
    SELECT 'HATA'::text AS tur, x.error_id AS id, x.detected_at AS at
    FROM errs x JOIN attr a ON a.err_roll = x.roll_id
    WHERE ${ATTR_KIND_SQL} = ${unspecified ? "UNSPECIFIED" : "MACHINE"}
    ${unspecified ? Prisma.empty : Prisma.sql`AND ${ATTR_MACHINE_SQL} = ${q.machine}`}`;
  const head = wantErr ? Prisma.sql`WITH RECURSIVE ${attributionCtes(q.range, scope, types)},` : Prisma.sql`WITH`;
  const body = wantKk1 && wantErr ? Prisma.sql`${kk1Branch} UNION ALL ${errBranch}` : wantKk1 ? kk1Branch : errBranch;
  const c = q.cursor ? decodeEventCursor(q.cursor) : null;
  return Prisma.sql`
    ${head} ev AS (${body})
    SELECT tur, id::text AS id, at, at::text AS at_text FROM ev
    ${c ? Prisma.sql`WHERE (at, id) < (${c.at}::timestamptz, ${c.id}::uuid)` : Prisma.empty}
    ORDER BY at DESC, id DESC
    LIMIT ${q.limit + 1}`;
}

async function hydrateKk1(ids: string[]) {
  if (!ids.length) return new Map<string, Omit<SourceMachineEvent, "tur" | "at">>();
  const rows = await prisma.roll.findMany({
    where: { id: { in: ids } },
    select: {
      id: true, barcode: true, initialQty: true,
      createdBy: { select: { fullName: true } },
      sourceDefects: { where: { revokedAt: null }, select: { defectName: true, defectType: { select: { name: true } } }, orderBy: { createdAt: "asc" } },
    },
  });
  return new Map(rows.map((r) => [r.id, {
    id: r.id, rollId: r.id, barkod: r.barcode, metre: Number(r.initialQty),
    sorunlar: r.sourceDefects.map((s) => s.defectType?.name ?? s.defectName),
    istasyon: null, kullanici: r.createdBy?.fullName ?? null,
  }]));
}

async function hydrateErrors(ids: string[]) {
  if (!ids.length) return new Map<string, Omit<SourceMachineEvent, "tur" | "at">>();
  const rows = await prisma.rollError.findMany({
    where: { id: { in: ids } },
    select: {
      id: true, rollId: true, startMeter: true, errorType: true,
      defectType: { select: { name: true } },
      roll: { select: { barcode: true } },
      detectedAtStep: { select: { station: { select: { name: true } } } },
      detectedBy: { select: { fullName: true } },
    },
  });
  return new Map(rows.map((e) => [e.id, {
    id: e.id, rollId: e.rollId, barkod: e.roll.barcode, metre: Number(e.startMeter),
    sorunlar: [e.defectType?.name ?? e.errorType ?? "Tipi belirtilmemiş"],
    istasyon: e.detectedAtStep?.station.name ?? null, kullanici: e.detectedBy?.fullName ?? null,
  }]));
}

/** Bir satırın (makine ya da "Belirtilmemiş") son hareketleri — en yeni önce, cursor'lu. */
export async function getSourceMachineEvents(q: SourceMachineEventsQuery): Promise<SourceMachineEventsPage> {
  const keys = await prisma.$queryRaw<EventKeyRow[]>(sourceMachineEventsSql(q));
  const page = keys.slice(0, q.limit);
  const kk1 = await hydrateKk1(page.filter((k) => k.tur === "KK1").map((k) => k.id));
  const errs = await hydrateErrors(page.filter((k) => k.tur === "HATA").map((k) => k.id));
  const items: SourceMachineEvent[] = [];
  for (const k of page) {
    const d = (k.tur === "KK1" ? kk1 : errs).get(k.id);
    if (d) items.push({ tur: k.tur, at: k.at.toISOString(), ...d });
  }
  const last = page[page.length - 1];
  return { items, nextCursor: keys.length > q.limit && last ? encodeEventCursor({ at: last.at_text, id: last.id }) : null };
}
