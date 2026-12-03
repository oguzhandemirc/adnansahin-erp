// =============================================================================
// TeksERP - SystemLog Read Service
// =============================================================================
// SystemLog en hızlı büyüyen tablodur. Bu servisin tüm sorgu yolları:
//   - mevcut @@index([createdAt]) üzerinden çalışır (ORDER BY createdAt DESC|ASC)
//   - hiç COUNT(*) almaz (cursor pagination → hasMore boolean)
//   - liste view'da ham Json payload (oldData/newData) DÖNDÜRMEZ
//   - limit hard cap 100
// Detay (oldData/newData) sadece findById ile çekilir.
//
// AKTİVİTE OKUNURLUĞU (2026-12-03, kullanıcı onayı): liste satırı denetçiye tek
// cümle kurulabilsin diye `recordLabel` · `deviceName` · `ozet` · `changes`
// taşır. `ozet` + `changes` sayfanın kimlikleriyle İKİNCİ BİR PK okumasıdır
// (sabit anahtar alt kümesi, `jsonb_build_object`) — Adnan verisinde 50 satır
// için 8,9 ms soğuk / 0,25 ms sıcak. Beyan: scripts/lib/audit-okuma-beyan.ts.
// Süzgeç + zenginleştirme: helpers/system-log-list.helper.ts (sıcak ↔ arşiv ortak).
// =============================================================================

import prisma from "../lib/prisma";
import { resolveChangeValues, attachLabels, searchAuditRecords } from "./helpers/audit-value-resolver";
import { Prisma } from "@prisma/client";
import { decodeCursor, buildNextCursor } from "../utils/cursor";
import { ACTOR_SELECT } from "./helpers/system-account.helper";
import {
  buildSystemLogWhere,
  clampLimit,
  sortPlan,
  enrichRows,
  searchResponse,
  detailExtras,
  SUMMARY_SELECT,
  type SummaryRow,
  type SystemLogListParams,
} from "./helpers/system-log-list.helper";

export type { SystemLogListParams, SystemLogSort } from "./helpers/system-log-list.helper";

const LIST_SELECT = {
  id: true,
  category: true,
  action: true,
  tableName: true,
  recordId: true,
  ipAddress: true,
  createdAt: true,
  // İşlem gruplaması genel listede DE gerekli: detay ekranı satırdan okuyup
  // "aynı işlemdekiler" sorgusunu kurar. Küçük skaler — perf kuralı 13'ün
  // (devasa JSON'ları listede çekme) kapsamına girmez.
  requestId: true,
  // Cihaz adı çözümü için (küçük skaler).
  deviceId: true,
  // AKTÖR SEÇİMİ TEK KAYNAKTAN (`ACTOR_SELECT`) — `isSystemAccount` alanını da
  // taşır; arayüz "en yetkili hesap" rozetini ondan çizer.
  user: { select: ACTOR_SELECT },
} as const;

const EMPTY_PAGE = (limit: number) => ({ nextCursor: null, hasMore: false, limit });

export class SystemLogService {
  static async list(params: SystemLogListParams) {
    const limit = clampLimit(params.limit);
    const arama = params.q ? await searchAuditRecords(params.q) : null;
    const where = buildSystemLogWhere(params, arama);
    if (!where) return { success: true, data: [], pagination: EMPTY_PAGE(limit), ...searchResponse(params.q, arama) };

    const { orderBy, cursorCond } = sortPlan(params.sort);
    const cursor = decodeCursor(params.cursor);
    const finalWhere: Prisma.SystemLogWhereInput = cursor ? { AND: [where, cursorCond(cursor)] } : where;

    const items = await prisma.systemLog.findMany({
      where: finalWhere,
      orderBy,
      take: limit + 1,
      select: LIST_SELECT,
    });

    const hasMore = items.length > limit;
    const page = hasMore ? items.slice(0, limit) : items;
    const last = page[page.length - 1];
    const nextCursor = hasMore && last ? buildNextCursor(last) : null;

    // İKİNCİ OKUMA (PK, sayfa kadar satır): özet + alan-bazlı değişiklik.
    const ids = page.map((r) => r.id);
    const extras = ids.length
      ? await prisma.$queryRaw<SummaryRow[]>(
          Prisma.sql`SELECT ${SUMMARY_SELECT} FROM "system_logs" WHERE "id" = ANY(${ids}::uuid[])`,
        )
      : [];

    return {
      success: true,
      data: await enrichRows(page, extras),
      pagination: { nextCursor, hasMore, limit },
      ...searchResponse(params.q, arama),
    };
  }

  static async findById(id: string) {
    const record = await prisma.systemLog.findUnique({
      where: { id },
      include: { user: { select: ACTOR_SELECT } },
    });
    if (!record) return { success: false, data: null, message: "Kayıt bulunamadı" };
    const labels = await resolveChangeValues([record.changes as never]);
    const extra = await detailExtras(record);
    return {
      success: true,
      data: { ...record, ...extra, changes: attachLabels(record.changes, labels) },
    };
  }

  // ---------------------------------------------------------------------------
  // Arşiv okuma — `system_log_archives` tablosunu sorgular.
  // Arşiv UI denetim/lookback amaçlı; yüksek hacim beklenmez ama yine de
  // cursor pagination + JSON-suz liste + filter desteğiyle güvende.
  // SystemLogArchive'da user FK olmadığı için user join'i ayrı: userId ile
  // tekrar lookup yapıyoruz, küçük N (sayfa boyutu) olduğu için sorun değil.
  // Süzgeç ve zenginleştirme sıcak listeyle AYNI kaynaktan (parite).
  // ---------------------------------------------------------------------------

  static async listArchive(params: SystemLogListParams) {
    const limit = clampLimit(params.limit);
    const arama = params.q ? await searchAuditRecords(params.q) : null;
    const where = buildSystemLogWhere(params, arama);
    if (!where) return { success: true, data: [], pagination: EMPTY_PAGE(limit), ...searchResponse(params.q, arama) };

    const { orderBy, cursorCond } = sortPlan(params.sort);
    const cursor = decodeCursor(params.cursor);
    const finalWhere: Prisma.SystemLogArchiveWhereInput = cursor ? { AND: [where, cursorCond(cursor)] } : where;

    const items = await prisma.systemLogArchive.findMany({
      where: finalWhere,
      orderBy,
      take: limit + 1,
      select: {
        id: true,
        category: true,
        action: true,
        tableName: true,
        recordId: true,
        ipAddress: true,
        userId: true,
        createdAt: true,
        // Arşiv paritesi BİLİNÇLİ: `deviceId`/`changes` bir kez unutulmuştu ve
        // özellik 6 ay sonra sessizce ölecekti. Gruplama arşivde de çalışır.
        requestId: true,
        deviceId: true,
      },
    });

    const hasMore = items.length > limit;
    const data = hasMore ? items.slice(0, limit) : items;

    const userIds = [
      ...new Set(data.map((d) => d.userId).filter((id): id is string => !!id)),
    ];
    const users = userIds.length
      ? await prisma.user.findMany({
          where: { id: { in: userIds } },
          select: ACTOR_SELECT,
        })
      : [];
    const userMap = new Map(users.map((u) => [u.id, u]));

    // İKİNCİ OKUMA (PK) — sıcak listeyle aynı projeksiyon.
    const ids = data.map((d) => d.id);
    const extras = ids.length
      ? await prisma.$queryRaw<SummaryRow[]>(
          Prisma.sql`SELECT ${SUMMARY_SELECT} FROM "system_log_archives" WHERE "id" = ANY(${ids}::uuid[])`,
        )
      : [];

    // ⚠️ Arşiv satırı DA KALIR (karar #8 — tam iz). 2026-09-04'ten beri kimlik
    // de maskelenmez: aktör gerçek adıyla görünür.
    const base = data.map((d) => ({
        id: d.id,
        category: d.category,
        action: d.action,
        tableName: d.tableName,
        recordId: d.recordId,
        ipAddress: d.ipAddress,
        requestId: d.requestId,
        deviceId: d.deviceId,
        createdAt: d.createdAt,
        user: d.userId ? (userMap.get(d.userId) ?? null) : null,
    }));

    const last = data[data.length - 1];
    const nextCursor = hasMore && last ? buildNextCursor(last) : null;

    return {
      success: true,
      data: await enrichRows(base, extras),
      pagination: { nextCursor, hasMore, limit },
      ...searchResponse(params.q, arama),
    };
  }

  static async findArchiveById(id: string) {
    const record = await prisma.systemLogArchive.findUnique({ where: { id } });
    if (!record) return { success: false, data: null, message: "Kayıt bulunamadı" };
    const user = record.userId
      ? await prisma.user.findUnique({
          where: { id: record.userId },
          select: ACTOR_SELECT,
        })
      : null;
    const labels = await resolveChangeValues([record.changes as never]);
    const extra = await detailExtras(record);
    return {
      success: true,
      data: { ...record, user, ...extra, changes: attachLabels(record.changes, labels) },
    };
  }

  /**
   * Aktivite süzgecinin "Cihaz" seçenekleri — kayıtlı cihazlar (`devices`),
   * audit tablosu OKUNMAZ (deviceId index'siz; DISTINCT tam tarama olurdu).
   */
  static async listDevices() {
    return prisma.device.findMany({
      select: { deviceId: true, name: true, kind: true, isActive: true },
      orderBy: [{ name: "asc" }],
    });
  }


  /**
   * Activity Page filter dropdown'ı — yalnız DOMAIN kategorisinde log'u olan
   * kullanıcılar. AUTH/SYSTEM event kullanıcıları Sistem Kayıtları sayfasında
   * kullanılır ve orada hardcoded değil, dinamik liste gerektirmez.
   */
  static async listActiveUsers() {
    return dropdownCache.get("users", async () => {
      // HAM SQL, ÇÜNKÜ PRISMA `distinct`'İ SQL'E İNDİRMİYOR (2026-09-05 perf turu).
      // Yakalanan SQL'de ne DISTINCT ne LIMIT vardı: 14.067 satır Node'a çekilip
      // bellekte tekilleştiriliyordu, ardından 61 id ile İKİNCİ bir sorgu atıyordu.
      // Ölçüm — ÖNCE: 2 sorgu, 8,75 ms / 2.470 buffer (Seq Scan + 14.067 satırlık
      // quicksort) + 1,66 ms, telde 14.128 satır. SONRA: 1 sorgu, 7,10 ms /
      // 2.472 buffer (HashAggregate SQL'de), telde 61 satır.
      // ⚠️ Bu DROPDOWN'dır (olay listesi DEĞİL) → satıcı hesabı burada SÜZÜLÜR.
      // ⚠️ Sıralama BİLİNÇLİ OLARAK YOK: Prisma yolu da sıra garantisi vermiyordu
      // (ORDER BY system_logs.id = rastgele UUID); ORDER BY eklemek görünen sonucu
      // değiştirirdi, bu tur davranışa dokunmuyor.
      return prisma.$queryRaw<Array<{ id: string; username: string; fullName: string }>>`
        SELECT u."id", u."username", u."fullName"
        FROM (
          SELECT DISTINCT sl."userId" AS uid
          FROM "system_logs" sl
          WHERE sl."category" = 'DOMAIN'::"SystemLogCategory" AND sl."userId" IS NOT NULL
          LIMIT 200
        ) d
        JOIN "users" u ON u."id" = d.uid
      `;
    });
  }

  /** Activity Page filter dropdown'ı — sadece DOMAIN tableName'leri. */
  static async listActiveTables() {
    return dropdownCache.get("tables", async () => {
      // Aynı gerekçe (yukarı bak): `distinct` SQL'e inmiyordu → 49.879 satır
      // Node'a çekiliyordu. Ölçüm — ÖNCE 13,20 ms / 2.467 buffer, telde 49.879
      // satır; SONRA 8,30 ms / 2.467 buffer (HashAggregate), telde 78 satır.
      const rows = await prisma.$queryRaw<Array<{ tableName: string }>>`
        SELECT DISTINCT sl."tableName"
        FROM "system_logs" sl
        WHERE sl."category" = 'DOMAIN'::"SystemLogCategory"
        LIMIT 200
      `;
      return rows.map((r) => r.tableName);
    });
  }
}

// =============================================================================
// Dropdown cache — distinct sorguları milyon satırda pahalı; 5 dk TTL ile
// neredeyse-statik listeleri (tableName'ler, log'u olan user'lar) bellekte
// tutuyoruz. Yeni bir audit log yazıldığında cache invalidate edilmiyor —
// sonraki TTL'de doğal yenilenir. Listeler nadiren değişir, gecikme önemsiz.
// =============================================================================

const CACHE_TTL_MS = 5 * 60_000;

class DropdownCache {
  private store = new Map<string, { value: unknown; expiresAt: number }>();

  async get<T>(key: string, loader: () => Promise<T>): Promise<T> {
    const now = Date.now();
    const hit = this.store.get(key);
    if (hit && hit.expiresAt > now) return hit.value as T;
    const value = await loader();
    this.store.set(key, { value, expiresAt: now + CACHE_TTL_MS });
    return value;
  }
}

const dropdownCache = new DropdownCache();
